import bisect
import csv
import io
import json
import logging
import os
import shutil
import threading
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from . import download, store

FAPI = "https://fapi.binance.com"
FAPI_BASES = ("https://fapi.binance.com",)
ARCHIVE_UM = "https://data.binance.vision/data/futures/um"
ARCHIVE_UM_MIRRORS = (
    "https://data.binance.vision/data/futures/um",
    "https://s3.ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um",
)
CORE_SYMBOLS = ("BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT")
logger = logging.getLogger(__name__)
_START_LOCK = threading.Lock()
_STARTED = False


def disk_ok(root):
    p = Path(root)
    target = p if p.exists() else p.parent
    try:
        free = shutil.disk_usage(target).free
    except OSError:
        return False
    ok = free >= float(os.environ.get("OPENALGO_MIN_FREE_GB", "20")) * (1 << 30)
    if not ok:
        logger.warning("1m sync paused: free disk %.2f GiB below threshold", free / (1 << 30))
    return ok


from broker._shared.binance_um import fapi_get as _fapi_get


def _zip_rows(content, symbol, start_ms, now_ms):
    out = []
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        names = [n for n in zf.namelist() if n.endswith(".csv")]
        if not names:
            return out
        with zf.open(names[0]) as fh:
            for row in csv.reader(io.TextIOWrapper(fh, encoding="utf-8")):
                if not row or not row[0].strip().isdigit():
                    continue
                ts = int(row[0])
                if ts > 10 ** 14:
                    ts //= 1000
                elif ts < 10 ** 11:
                    ts *= 1000
                if ts < start_ms or ts + 60_000 > now_ms:
                    continue
                out.append((symbol, store.CRYPTO_EXCHANGE, ts, float(row[1]), float(row[2]), float(row[3]), float(row[4]), float(row[5]), float(row[9]), None))
    return out


def fetch_klines(symbol, start_ms, limit=1500):
    now_ms = int(time.time() * 1000)
    sym = str(symbol).strip().upper()
    try:
        raw = _fapi_get("/fapi/v1/klines", {
            "symbol": sym, "interval": "1m", "startTime": int(start_ms), "limit": int(limit),
        }, timeout=10)
        if isinstance(raw, list):
            return [
                (sym, store.CRYPTO_EXCHANGE, int(k[0]), float(k[1]), float(k[2]), float(k[3]), float(k[4]), float(k[5]), float(k[9]) if k[9] is not None else None, None)
                for k in raw
                if int(k[6]) < now_ms
            ]
    except Exception as exc:
        logger.warning("fapi klines %s REST unavailable, trying official UM archive: %s", sym, exc)

    max_ms = min(now_ms, int(start_ms) + int(limit) * 60_000)
    by_ts = {}
    cur = int(start_ms)
    months_left = 1200
    while cur < max_ms and months_left > 0:
        months_left -= 1
        ym = datetime.fromtimestamp(cur / 1000, timezone.utc).strftime("%Y-%m")
        month_start = int(datetime.strptime(ym + "-01", "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() * 1000)
        next_ym_dt = datetime.fromtimestamp(month_start / 1000, timezone.utc)
        y, m0 = (next_ym_dt.year + 1, 1) if next_ym_dt.month == 12 else (next_ym_dt.year, next_ym_dt.month + 1)
        next_month_start = int(datetime(y, m0, 1, tzinfo=timezone.utc).timestamp() * 1000)
        got_month = False
        for mbase in ARCHIVE_UM_MIRRORS:
            url = f"{mbase}/monthly/klines/{sym}/1m/{sym}-1m-{ym}.zip"
            try:
                r = download._session().get(url, timeout=30)
                if r.status_code == 404:
                    continue
                r.raise_for_status()
                for b in _zip_rows(r.content, sym, max(int(start_ms), cur), now_ms):
                    by_ts[b[2]] = b
                got_month = True
                break
            except Exception as exc:
                logger.warning("monthly zip unavailable %s: %s", url, exc)
        if not got_month and next_month_start > now_ms:
            ds = datetime.fromtimestamp(cur / 1000, timezone.utc).strftime("%Y-%m-%d")
            for mbase in ARCHIVE_UM_MIRRORS:
                url = f"{mbase}/daily/klines/{sym}/1m/{sym}-1m-{ds}.zip"
                try:
                    r = download._session().get(url, timeout=20)
                    if r.status_code == 200:
                        for b in _zip_rows(r.content, sym, max(int(start_ms), cur), now_ms):
                            by_ts[b[2]] = b
                        break
                    r.raise_for_status()
                except Exception as exc:
                    logger.warning("daily zip unavailable %s: %s", url, exc)
        cur = next_month_start
    return [by_ts[k] for k in sorted(by_ts)][:int(limit)]


def _apply_oi(conn, symbol, pairs):
    with conn:
        for ts_ms, oi_val in pairs:
            ts = int(ts_ms) // 60_000 * 60_000
            conn.execute(
                "UPDATE bars SET open_interest=? WHERE symbol=? AND exchange=? AND ts=? AND open_interest IS NULL",
                (float(oi_val), symbol, store.CRYPTO_EXCHANGE, ts),
            )


def _archive_metrics_day(symbol, day_ms):
    from broker._shared.binance_um import archive_metrics_day
    return archive_metrics_day(symbol, day_ms)


def fetch_oi_history(symbol, start_ms, end_ms, period="5m"):
    from broker._shared.binance_um import fetch_oi_history as _fetch_oi
    return _fetch_oi(symbol, start_ms, end_ms, period, allow_fallback=False)


def _fill_oi_for_range(conn, symbol, start_ms, end_ms, oi_map):
    if not oi_map:
        return
    keys = sorted(oi_map)
    vals = [oi_map[k] for k in keys]
    rows = conn.execute(
        "SELECT DISTINCT ts FROM bars WHERE symbol=? AND exchange=? AND ts>=? AND ts<=?",
        (symbol, store.CRYPTO_EXCHANGE, int(start_ms), int(end_ms)),
    ).fetchall()
    updates = []
    for (ts,) in rows:
        idx = bisect.bisect_right(keys, ts) - 1
        if idx >= 0 and 0 <= ts - keys[idx] <= 300_000:
            updates.append((vals[idx], symbol, store.CRYPTO_EXCHANGE, ts))
    with conn:
        conn.executemany(
            "UPDATE bars SET open_interest=? WHERE symbol=? AND exchange=? AND ts=?",
            updates,
        )


def _sync_oi(conn, symbol):
    now_ms = int(time.time() * 1000)
    cursor = store.meta_get(conn, f"oi_cursor:{symbol}")
    start_ms = int(cursor) if cursor else now_ms - 86_400_000
    try:
        oi_map = fetch_oi_history(symbol, start_ms, now_ms, "5m")
        _fill_oi_for_range(conn, symbol, start_ms, now_ms, oi_map)
        if oi_map:
            store.meta_set(conn, f"oi_cursor:{symbol}", max(oi_map) + 1)
    except Exception as exc:
        logger.warning("openInterestHist incremental fill failed for %s: %s", symbol, exc)
    try:
        lo_row = conn.execute(
            "SELECT MIN(ts), MAX(ts) FROM bars WHERE symbol=? AND exchange=? AND open_interest IS NULL",
            (symbol, store.CRYPTO_EXCHANGE),
        ).fetchone()
        if lo_row and lo_row[0] is not None:
            oi_map = fetch_oi_history(symbol, int(lo_row[0]), min(int(lo_row[1]) + 60_000, now_ms), "5m")
            _fill_oi_for_range(conn, symbol, int(lo_row[0]), int(lo_row[1]), oi_map)
    except Exception as exc:
        logger.warning("openInterest NULL backfill failed for %s: %s", symbol, exc)
    try:
        snap = _fapi_get("/fapi/v1/openInterest", {"symbol": symbol}, allow_fallback=False)
        cur_bucket = (now_ms // 60_000) * 60_000
        if snap and snap.get("openInterest") is not None and snap.get("data_source") in (None, "binance"):
            _apply_oi(conn, symbol, [(cur_bucket, float(snap["openInterest"]))])
    except Exception as exc:
        logger.warning("openInterest snapshot %s unavailable: %s", symbol, exc)


def _insert_agg_rows(conn, rows):
    if rows:
        with conn:
            conn.executemany("INSERT OR IGNORE INTO agg_trades VALUES (?,?,?,?,?,?)", rows)
    return len(rows)


def _agg_trades_from_archive(conn, base, sym, start_ms, end_ms, max_days=2, advance_cursor=True):
    today_start = (int(time.time() * 1000) // 86_400_000) * 86_400_000
    if start_ms is not None:
        cur_day = (int(start_ms) // 86_400_000) * 86_400_000
    else:
        row = conn.execute(
            "SELECT MAX(ts) FROM agg_trades WHERE symbol=?", (sym,)
        ).fetchone()
        cur_day = (int(row[0]) // 86_400_000) * 86_400_000 if row and row[0] is not None else today_start - max_days * 86_400_000
    end_day = min(int(end_ms), today_start - 1) if end_ms is not None else today_start - 1
    total = 0
    days = 0
    while cur_day < today_start and cur_day <= end_day and days < max_days:
        if not disk_ok(base):
            break
        ds = datetime.fromtimestamp(cur_day / 1000, timezone.utc).strftime("%Y-%m-%d")
        day_s = max(cur_day, int(start_ms)) if start_ms is not None else cur_day
        day_e = min(cur_day + 86_400_000 - 1, end_day)
        parsed = None
        not_found = 0
        for mbase in ARCHIVE_UM_MIRRORS:
            url = f"{mbase}/daily/aggTrades/{sym}/{sym}-aggTrades-{ds}.zip"
            try:
                r = download._session().get(url, timeout=30)
                if r.status_code == 404:
                    not_found += 1
                    continue
                r.raise_for_status()
                rows = []
                with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
                    names = [n for n in zf.namelist() if n.endswith(".csv")]
                    if not names:
                        raise ValueError(f"No CSV in aggTrades archive: {ds}")
                    with zf.open(names[0]) as fh:
                        for row in csv.reader(io.TextIOWrapper(fh, encoding="utf-8")):
                            if len(row) < 7 or not row[0].strip().isdigit():
                                continue
                            ts = int(row[5])
                            if ts > 10 ** 14:
                                ts //= 1000
                            elif ts < 10 ** 11:
                                ts *= 1000
                            if day_s <= ts <= day_e:
                                is_maker = 1 if str(row[6]).strip().lower() in ("1", "true") else 0
                                rows.append((sym, int(row[0]), ts, float(row[1]), float(row[2]), is_maker))
                parsed = rows
                break
            except Exception as exc:
                logger.warning("aggTrades archive fetch/parse failed %s: %s", url, exc)
                continue
        if parsed is None:
            if not_found == len(ARCHIVE_UM_MIRRORS):
                cur_day += 86_400_000
                continue
            break
        if parsed:
            _insert_agg_rows(conn, parsed)
            total += len(parsed)
            if advance_cursor:
                max_seen = max(r[1] for r in parsed) + 1
                old_cur = store.meta_get(conn, f"agg_cursor:{sym}")
                try:
                    next_cur = max(int(old_cur), max_seen)
                except (TypeError, ValueError):
                    next_cur = max_seen
                store.meta_set(conn, f"agg_cursor:{sym}", str(next_cur))
        days += 1
        cur_day += 86_400_000
    return total


def archive_agg_trades(symbol, start_ms=None, end_ms=None, root=None, conn=None, max_pages=2):
    own = conn is None
    base = Path(root) if root is not None else store.default_dir()
    if own:
        conn = store.open_db(base, "crypto")
    sym = str(symbol).strip().upper()
    total = 0
    try:
        cursor = store.meta_get(conn, f"agg_cursor:{sym}")
        from_id = int(cursor) if (start_ms is None and cursor) else None
        for _ in range(max(1, int(max_pages))):
            if not disk_ok(base):
                break
            params = {"symbol": sym, "limit": 1000}
            if from_id is not None:
                params["fromId"] = from_id
            else:
                if start_ms is not None:
                    params["startTime"] = int(start_ms)
                if end_ms is not None:
                    params["endTime"] = int(end_ms)
            try:
                trades = _fapi_get("/fapi/v1/aggTrades", params)
            except Exception as exc:
                logger.warning("aggTrades REST unavailable for %s, trying official UM archive: %s", sym, exc)
                trades = None
            if trades is None:
                total += _agg_trades_from_archive(conn, base, sym, start_ms, end_ms, advance_cursor=start_ms is None)
                break
            if not isinstance(trades, list) or not trades:
                break
            rows = [
                (sym, int(t["a"]), int(t["T"]), float(t["p"]), float(t["q"]), 1 if t.get("m") else 0)
                for t in trades
            ]
            total += _insert_agg_rows(conn, rows)
            from_id = int(trades[-1]["a"]) + 1
            if start_ms is None:
                store.meta_set(conn, f"agg_cursor:{sym}", str(from_id))
            if len(trades) < 1000 or (end_ms is not None and int(trades[-1]["T"]) >= int(end_ms)):
                break
        return total
    finally:
        if own:
            conn.close()


def _agg_trades_rest_segment(conn, key, sym, seg_s, seg_e, from_id, phase, day_ds, base):
    total = 0
    for _ in range(200_000):
        if not disk_ok(base):
            raise RuntimeError(f"Insufficient disk space archiving aggTrades for {sym}")
        params = {"symbol": sym, "limit": 1000}
        if from_id is not None:
            params["fromId"] = from_id
        else:
            params["startTime"] = int(seg_s)
            params["endTime"] = int(seg_e)
        trades = _fapi_get("/fapi/v1/aggTrades", params)
        if not isinstance(trades, list):
            raise RuntimeError("Invalid aggTrades REST response")
        if not trades:
            return total
        last_a, last_t = int(trades[-1]["a"]), int(trades[-1]["T"])
        first_t = int(trades[0]["T"])
        rows = [(sym, int(t["a"]), int(t["T"]), float(t["p"]), float(t["q"]), 1 if t.get("m") else 0)
                for t in trades if seg_s <= int(t["T"]) <= seg_e]
        next_fid = last_a + 1
        finished = last_t > seg_e or first_t > seg_e or (len(trades) < 1000 and last_t >= min(seg_e, int(time.time() * 1000) - 5000))
        with conn:
            _insert_agg_rows(conn, rows)
            conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?,?)",
                         (key, json.dumps({"date": day_ds, "phase": phase, "from_id": None if finished else next_fid})))
        total += len(rows)
        if finished:
            return total
        if next_fid <= int(from_id or 0):
            raise RuntimeError("aggTrades REST cursor did not advance")
        from_id = next_fid
        time.sleep(0.05)
    raise RuntimeError(f"aggTrades REST segment page limit exceeded for {sym}")


def archive_agg_trades_range(symbol, start_ms, end_ms, root=None, conn=None):
    own = conn is None
    base = Path(root) if root is not None else store.default_dir()
    if own:
        conn = store.open_db(base, "crypto")
    sym = str(symbol).strip().upper()
    s_ms, e_ms = int(start_ms), int(end_ms)
    now_ms = int(time.time() * 1000)
    today_utc_start_ms = (now_ms // 86_400_000) * 86_400_000
    key = f"agg_range_cursor:{sym}:{s_ms}:{e_ms}"

    def day_of(ms):
        return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%d")

    total = 0
    try:
        saved = store.meta_get(conn, key)
        st = json.loads(saved) if saved else {}
        cur_day_start = (s_ms // 86_400_000) * 86_400_000
        if st.get("date"):
            saved_day_ms = int(datetime.strptime(st["date"], "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() * 1000)
            cur_day_start = max(cur_day_start, saved_day_ms)
        while cur_day_start < today_utc_start_ms and cur_day_start <= e_ms:
            if not disk_ok(base):
                raise RuntimeError(f"Insufficient disk space archiving aggTrades for {sym}")
            ds = day_of(cur_day_start)
            day_s = max(s_ms, cur_day_start)
            day_e = min(e_ms, cur_day_start + 86_400_000 - 1)
            raw = None
            for base_url in ARCHIVE_UM_MIRRORS:
                url = f"{base_url}/daily/aggTrades/{sym}/{sym}-aggTrades-{ds}.zip"
                try:
                    r = download._session().get(url, timeout=60)
                except Exception as exc:
                    logger.warning("aggTrades archive request failed %s: %s", url, exc)
                    continue
                if r.status_code == 200:
                    raw = r.content
                    break
            next_day_ms = cur_day_start + 86_400_000
            next_ds = day_of(next_day_ms)
            if raw is not None:
                rows = []
                with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                    names = [n for n in zf.namelist() if n.endswith(".csv")]
                    if not names:
                        raise RuntimeError(f"Empty aggTrades archive for {sym} {ds}")
                    with zf.open(names[0]) as fh:
                        for row in csv.reader(io.TextIOWrapper(fh, encoding="utf-8")):
                            if len(row) < 7 or not row[0].strip().isdigit():
                                continue
                            ts = int(row[5])
                            if ts > 10 ** 14:
                                ts //= 1000
                            elif ts < 10 ** 11:
                                ts *= 1000
                            if day_s <= ts <= day_e:
                                is_maker = 1 if str(row[6]).strip().lower() in ("1", "true") else 0
                                rows.append((sym, int(row[0]), ts, float(row[1]), float(row[2]), is_maker))
                with conn:
                    _insert_agg_rows(conn, rows)
                    conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?,?)",
                                 (key, json.dumps({"date": next_ds, "phase": "archive", "from_id": None})))
                total += len(rows)
            else:
                fid = st.get("from_id") if st.get("phase") == "archive" and st.get("date") == ds else None
                total += _agg_trades_rest_segment(conn, key, sym, day_s, day_e, fid, "archive", ds, base)
            cur_day_start = next_day_ms
            st = {"date": next_ds, "phase": "archive", "from_id": None}
            with conn:
                conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?,?)", (key, json.dumps(st)))

        if e_ms >= today_utc_start_ms:
            seg_s = max(s_ms, today_utc_start_ms)
            seg_e = min(e_ms, now_ms)
            today_ds = day_of(today_utc_start_ms)
            fid = st.get("from_id") if st.get("phase") == "today_rest" and st.get("date") == today_ds else None
            total += _agg_trades_rest_segment(conn, key, sym, seg_s, seg_e, fid, "today_rest", today_ds, base)
        with conn:
            conn.execute("DELETE FROM meta WHERE key=?", (key,))
        return total
    finally:
        if own:
            conn.close()


def sync_crypto_once(root):
    conn = store.open_db(root, "crypto")
    try:
        existing = [r[0] for r in conn.execute("SELECT DISTINCT symbol FROM bars WHERE exchange=?", (store.CRYPTO_EXCHANGE,)).fetchall()]
        syms = list(dict.fromkeys(list(CORE_SYMBOLS) + existing))
        now_ms = int(time.time() * 1000)
        for sym in syms:
            if not disk_ok(root):
                return
            try:
                row = conn.execute("SELECT MAX(ts) FROM bars WHERE symbol=? AND exchange=?", (sym, store.CRYPTO_EXCHANGE)).fetchone()
                cur_ms = int(row[0]) + 60_000 if row and row[0] else now_ms - 3 * 86_400_000
                for _ in range(3):
                    if cur_ms >= now_ms - 60_000 or not disk_ok(root):
                        break
                    rows = fetch_klines(sym, cur_ms, 1500)
                    if not rows:
                        break
                    store.insert_bars(conn, rows)
                    nxt = int(rows[-1][2]) + 60_000
                    if nxt <= cur_ms:
                        break
                    cur_ms = nxt
                    time.sleep(0.15)
            except Exception as exc:
                logger.warning("1m klines sync failed for %s: %s", sym, exc)
            try:
                _sync_oi(conn, sym)
            except Exception as exc:
                logger.warning("openInterest sync failed for %s: %s", sym, exc)
            try:
                if not cursor_set(conn, sym):
                    init_cur = _latest_agg_id(sym)
                    if init_cur is not None:
                        store.meta_set(conn, f"agg_cursor:{sym}", str(init_cur))
                archive_agg_trades(sym, root=root, conn=conn, max_pages=2)
            except Exception as exc:
                logger.warning("aggTrades sync failed for %s: %s", sym, exc)
    finally:
        conn.close()


def cursor_set(conn, sym):
    return store.meta_get(conn, f"agg_cursor:{sym}") is not None


def _latest_agg_id(sym):
    try:
        data = _fapi_get("/fapi/v1/aggTrades", {"symbol": sym, "limit": 1})
        return int(data[-1]["a"]) + 1 if data else None
    except Exception as exc:
        logger.warning("initial aggTrades cursor %s failed: %s", sym, exc)
        return None


def sync_futures_once(root):
    if not disk_ok(root):
        return
    conn = store.open_db(root, "cn_futures")
    try:
        syms = [r[0] for r in conn.execute("SELECT DISTINCT symbol FROM bars").fetchall()] or list(download.FUTURES_SYMBOLS)
        now_ms = int(time.time() * 1000)
        for sym in syms:
            if not disk_ok(root):
                return
            try:
                rows = [r for r in download._fetch_sina_fut1m(sym) if int(r[2]) + 60_000 <= now_ms]
            except Exception as exc:
                logger.warning("sina futures 1m failed for %s: %s", sym, exc)
                continue
            if rows:
                store.insert_bars(conn, rows)
    finally:
        conn.close()


def _loop():
    time.sleep(5)
    while True:
        try:
            root = store.default_dir()
            if disk_ok(root):
                sync_crypto_once(root)
                sync_futures_once(root)
        except Exception:
            logger.exception("1m background sync round failed")
        time.sleep(60)


def start_background():
    global _STARTED
    with _START_LOCK:
        if _STARTED:
            return
        _STARTED = True
        threading.Thread(target=_loop, daemon=True, name="openalgo-1m-sync").start()


def backfill_1m_range(symbol, start_ms, end_ms, root=None):
    base = Path(root) if root is not None else store.default_dir()
    if not disk_ok(base):
        raise RuntimeError(f"Insufficient disk space to backfill {symbol} 1m")
    sym = str(symbol).strip().upper()
    s_ms, e_ms = int(start_ms), int(end_ms)
    now_ms = int(time.time() * 1000)
    conn = store.open_db(base, "crypto")
    try:
        limit_end = min(e_ms, now_ms - 60_000)
        ts_rows = conn.execute(
            "SELECT ts FROM bars WHERE symbol=? AND exchange=? AND ts>=? AND ts<=? ORDER BY ts",
            (sym, store.CRYPTO_EXCHANGE, s_ms, limit_end),
        ).fetchall()
        ts_list = [int(r[0]) for r in ts_rows]
        segments = []
        if limit_end >= s_ms:
            if not ts_list:
                segments = [(s_ms, limit_end)]
            else:
                if ts_list[0] > s_ms:
                    segments.append((s_ms, ts_list[0] - 60_000))
                for prev_ts, next_ts in zip(ts_list, ts_list[1:]):
                    if next_ts - prev_ts > 60_000:
                        segments.append((prev_ts + 60_000, next_ts - 60_000))
                if ts_list[-1] < limit_end:
                    segments.append((ts_list[-1] + 60_000, limit_end))
        for seg_s, seg_e in segments:
            cur = seg_s
            for _ in range(10_000):
                if cur > seg_e:
                    break
                if not disk_ok(base):
                    raise RuntimeError(f"Insufficient disk space during backfill for {sym}")
                rows = [r for r in fetch_klines(sym, cur, 1500) if seg_s <= int(r[2]) <= seg_e and int(r[2]) + 60_000 <= now_ms]
                if not rows:
                    break
                store.insert_bars(conn, rows)
                nxt = int(rows[-1][2]) + 60_000
                if nxt <= cur:
                    break
                cur = nxt
                time.sleep(0.05)
        try:
            oi_map = fetch_oi_history(sym, s_ms, e_ms, "5m")
            _fill_oi_for_range(conn, sym, s_ms, min(e_ms, now_ms), oi_map)
            cur_bucket = (now_ms // 60_000) * 60_000
            if s_ms <= cur_bucket <= e_ms:
                snap = _fapi_get("/fapi/v1/openInterest", {"symbol": sym}, allow_fallback=False)
                if snap and snap.get("openInterest") is not None and snap.get("data_source") in (None, "binance"):
                    _apply_oi(conn, sym, [(cur_bucket, float(snap["openInterest"]))])
        except Exception as exc:
            logger.warning("backfill OI fill failed for %s (klines already saved): %s", sym, exc)
        row = conn.execute(
            "SELECT COUNT(DISTINCT ts) FROM bars WHERE symbol=? AND exchange=? AND ts>=? AND ts<=?",
            (sym, store.CRYPTO_EXCHANGE, s_ms, e_ms),
        ).fetchone()
        return int(row[0] or 0) if row else 0
    finally:
        conn.close()
