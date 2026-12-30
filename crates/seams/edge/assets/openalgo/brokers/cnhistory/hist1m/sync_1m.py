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
FAPI_BASES = ("https://fapi.binance.com", "https://www.binance.com")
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


def _fapi_get(path, params=None, timeout=10):
    last_exc = None
    for base in FAPI_BASES:
        try:
            r = download._session().get(f"{base}{path}", params=params, timeout=timeout)
            r.raise_for_status()
            return r.json()
        except Exception as exc:
            last_exc = exc
    raise RuntimeError(f"Binance official UM endpoint unavailable: {path}") from last_exc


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
                out.append((symbol, "CRYPTO", ts, float(row[1]), float(row[2]), float(row[3]), float(row[4]), float(row[5]), float(row[9]), None))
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
                (sym, "CRYPTO", int(k[0]), float(k[1]), float(k[2]), float(k[3]), float(k[4]), float(k[5]), float(k[9]), None)
                for k in raw
                if int(k[6]) < now_ms
            ]
    except Exception as exc:
        logger.warning("fapi klines %s REST unavailable, trying official UM archive: %s", sym, exc)

    max_ms = min(now_ms, int(start_ms) + int(limit) * 60_000)
    by_ts = {}
    cur = int(start_ms)
    for _ in range(24):
        if cur >= max_ms:
            break
        ym = datetime.fromtimestamp(cur / 1000, timezone.utc).strftime("%Y-%m")
        month_start = int(datetime.strptime(ym + "-01", "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() * 1000)
        next_ym_dt = datetime.fromtimestamp(month_start / 1000, timezone.utc)
        y, m0 = (next_ym_dt.year + 1, 1) if next_ym_dt.month == 12 else (next_ym_dt.year, next_ym_dt.month + 1)
        next_month_start = int(datetime(y, m0, 1, tzinfo=timezone.utc).timestamp() * 1000)
        got_month = False
        for mbase in ARCHIVE_UM_MIRRORS:
            url = f"{mbase}/monthly/klines/{sym}/1m/{sym}-1m-{ym}.zip"
            r = download._session().get(url, timeout=30)
            if r.status_code == 404:
                continue
            r.raise_for_status()
            for b in _zip_rows(r.content, sym, max(int(start_ms), cur), now_ms):
                by_ts[b[2]] = b
            got_month = True
            break
        if not got_month and next_month_start > now_ms:
            ds = datetime.fromtimestamp(cur / 1000, timezone.utc).strftime("%Y-%m-%d")
            for mbase in ARCHIVE_UM_MIRRORS:
                r = download._session().get(f"{mbase}/daily/klines/{sym}/1m/{sym}-1m-{ds}.zip", timeout=20)
                if r.status_code == 200:
                    for b in _zip_rows(r.content, sym, max(int(start_ms), cur), now_ms):
                        by_ts[b[2]] = b
                    break
        cur = next_month_start
    return [by_ts[k] for k in sorted(by_ts)][:int(limit)]


def _apply_oi(conn, symbol, pairs):
    with conn:
        for ts_ms, oi_val in pairs:
            ts = int(ts_ms) // 60_000 * 60_000
            conn.execute(
                "UPDATE bars SET open_interest=? WHERE symbol=? AND exchange='CRYPTO' AND ts=? AND open_interest IS NULL",
                (float(oi_val), symbol, ts),
            )


def _sync_oi(conn, symbol):
    now_ms = int(time.time() * 1000)
    cursor = store.meta_get(conn, f"oi_cursor:{symbol}")
    start_ms = int(cursor) if cursor else now_ms - 86_400_000
    for _ in range(4):
        try:
            data = _fapi_get("/futures/data/openInterestHist", {
                "symbol": symbol, "period": "5m", "startTime": start_ms, "limit": 500,
            })
        except Exception as exc:
            logger.warning("openInterestHist %s unavailable: %s", symbol, exc)
            break
        if not isinstance(data, list) or not data:
            break
        pairs = [
            (int(x["timestamp"]), float(x["sumOpenInterest"]))
            for x in data
            if x.get("sumOpenInterest") is not None
        ]
        if pairs:
            _apply_oi(conn, symbol, pairs)
            next_start = int(data[-1]["timestamp"]) + 1
            store.meta_set(conn, f"oi_cursor:{symbol}", next_start)
            if next_start >= now_ms - 300_000 or len(data) < 500:
                break
            start_ms = next_start
        else:
            break
    try:
        snap = _fapi_get("/fapi/v1/openInterest", {"symbol": symbol})
        last_closed = (now_ms // 60_000 - 1) * 60_000
        if snap and snap.get("openInterest") is not None:
            _apply_oi(conn, symbol, [(last_closed, float(snap["openInterest"]))])
    except Exception as exc:
        logger.warning("openInterest snapshot %s unavailable: %s", symbol, exc)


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
            trades = _fapi_get("/fapi/v1/aggTrades", params)
            if not isinstance(trades, list) or not trades:
                break
            rows = [
                (sym, int(t["a"]), int(t["T"]), float(t["p"]), float(t["q"]), 1 if t.get("m") else 0)
                for t in trades
            ]
            with conn:
                conn.executemany("INSERT OR IGNORE INTO agg_trades VALUES (?,?,?,?,?,?)", rows)
            total += len(rows)
            from_id = int(trades[-1]["a"]) + 1
            if start_ms is None:
                store.meta_set(conn, f"agg_cursor:{sym}", from_id)
            if len(trades) < 1000 or (end_ms is not None and int(trades[-1]["T"]) >= int(end_ms)):
                break
        return total
    finally:
        if own:
            conn.close()


def archive_agg_trades_range(symbol, start_ms, end_ms, root=None, conn=None):
    own = conn is None
    base = Path(root) if root is not None else store.default_dir()
    if own:
        conn = store.open_db(base, "crypto")
    sym = str(symbol).strip().upper()
    s_ms, e_ms = int(start_ms), int(end_ms)
    now_ms = int(time.time() * 1000)
    cutoff_ms = now_ms - 6 * 86_400_000
    key = f"agg_range_cursor:{sym}:{s_ms}:{e_ms}"

    def day_of(ms):
        return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%d")

    def day_ms(ds):
        return int(datetime.strptime(ds, "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() * 1000)

    total = 0
    try:
        saved = store.meta_get(conn, key)
        st = json.loads(saved) if saved else {"next_day": day_of(s_ms), "from_id": None}
        next_day = st["next_day"]
        last_arch_day = day_of(min(e_ms, cutoff_ms) - 1) if min(e_ms, cutoff_ms) > s_ms else None
        while last_arch_day and next_day is not None and next_day <= last_arch_day:
            if not disk_ok(base):
                raise RuntimeError(f"Insufficient disk space archiving aggTrades for {sym}")
            raw = None
            for base_url in ARCHIVE_UM_MIRRORS:
                url = f"{base_url}/daily/aggTrades/{sym}/{sym}-aggTrades-{next_day}.zip"
                r = download._session().get(url, timeout=60)
                if r.status_code == 200:
                    raw = r.content
                    break
                if r.status_code != 404:
                    r.raise_for_status()
            if raw is None:
                raise RuntimeError(f"Official aggTrades archive unavailable for {sym} {next_day}")
            rows = []
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                names = [n for n in zf.namelist() if n.endswith(".csv")]
                if not names:
                    raise RuntimeError(f"Empty aggTrades archive for {sym} {next_day}")
                with zf.open(names[0]) as fh:
                    for row in csv.reader(io.TextIOWrapper(fh, encoding="utf-8")):
                        if len(row) < 7 or not row[0].strip().isdigit():
                            continue
                        ts = int(row[5])
                        if ts > 10 ** 14:
                            ts //= 1000
                        elif ts < 10 ** 11:
                            ts *= 1000
                        if s_ms <= ts <= e_ms:
                            is_maker = 1 if str(row[6]).strip().lower() in ("1", "true") else 0
                            rows.append((sym, int(row[0]), ts, float(row[1]), float(row[2]), is_maker))
            nxt_day = day_of(day_ms(next_day) + 86_400_000)
            after_day = nxt_day if nxt_day <= last_arch_day else None
            with conn:
                conn.executemany("INSERT OR IGNORE INTO agg_trades VALUES (?,?,?,?,?,?)", rows)
                conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?,?)",
                             (key, json.dumps({"next_day": after_day, "from_id": None})))
            total += len(rows)
            next_day = after_day

        rest_start = max(s_ms, cutoff_ms)
        from_id = st.get("from_id") if e_ms >= cutoff_ms else None
        while e_ms >= cutoff_ms:
            if not disk_ok(base):
                raise RuntimeError(f"Insufficient disk space archiving aggTrades for {sym}")
            params = {"symbol": sym, "limit": 1000}
            if from_id is not None:
                params["fromId"] = from_id
            else:
                params["startTime"] = rest_start
            trades = _fapi_get("/fapi/v1/aggTrades", params)
            if not isinstance(trades, list) or not trades:
                break
            last_t = int(trades[-1]["T"])
            from_id = int(trades[-1]["a"]) + 1
            rows = [(sym, int(t["a"]), int(t["T"]), float(t["p"]), float(t["q"]), 1 if t.get("m") else 0)
                    for t in trades if s_ms <= int(t["T"]) <= e_ms]
            with conn:
                if rows:
                    conn.executemany("INSERT OR IGNORE INTO agg_trades VALUES (?,?,?,?,?,?)", rows)
                conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?,?)",
                             (key, json.dumps({"next_day": None, "from_id": from_id})))
            total += len(rows)
            if last_t >= e_ms or int(trades[0]["T"]) > e_ms or (len(trades) < 1000 and last_t >= now_ms - 5_000):
                break
            time.sleep(0.05)
        with conn:
            conn.execute("DELETE FROM meta WHERE key=?", (key,))
        return total
    finally:
        if own:
            conn.close()


def sync_crypto_once(root):
    conn = store.open_db(root, "crypto")
    try:
        existing = [r[0] for r in conn.execute("SELECT DISTINCT symbol FROM bars").fetchall()]
        syms = list(dict.fromkeys(list(CORE_SYMBOLS) + existing))
        now_ms = int(time.time() * 1000)
        for sym in syms:
            if not disk_ok(root):
                return
            row = conn.execute("SELECT MAX(ts) FROM bars WHERE symbol=? AND exchange='CRYPTO'", (sym,)).fetchone()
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
            _sync_oi(conn, sym)
            if not cursor_set(conn, sym):
                store.meta_set(conn, f"agg_cursor:{sym}", _latest_agg_id(sym) or "")
            archive_agg_trades(sym, root=root, conn=conn, max_pages=2)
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
        cur = s_ms
        for _ in range(500):
            if cur >= e_ms or not disk_ok(base):
                if cur >= e_ms:
                    break
                raise RuntimeError(f"Insufficient disk space during backfill for {sym}")
            rows = [r for r in fetch_klines(sym, cur, 1500) if s_ms <= int(r[2]) and int(r[2]) + 60_000 <= now_ms]
            if not rows:
                break
            store.insert_bars(conn, rows)
            nxt = int(rows[-1][2]) + 60_000
            if nxt <= cur:
                break
            cur = nxt
            time.sleep(0.05)
        oi_cur = s_ms // 300_000 * 300_000
        for _ in range(200):
            if oi_cur > e_ms:
                break
            data = _fapi_get("/futures/data/openInterestHist", {
                "symbol": sym, "period": "5m", "startTime": oi_cur, "limit": 500,
            })
            if not isinstance(data, list) or not data:
                break
            pairs = [
                (int(x["timestamp"]), float(x["sumOpenInterest"]))
                for x in data
                if x.get("sumOpenInterest") is not None
            ]
            if pairs:
                _apply_oi(conn, sym, pairs)
            nxt_oi = int(data[-1]["timestamp"]) + 300_000
            if nxt_oi <= oi_cur or len(data) < 500:
                break
            oi_cur = nxt_oi
            time.sleep(0.05)
        try:
            snap = _fapi_get("/fapi/v1/openInterest", {"symbol": sym})
            last_closed = (now_ms // 60_000 - 1) * 60_000
            if s_ms <= last_closed <= e_ms and snap and snap.get("openInterest") is not None:
                _apply_oi(conn, sym, [(last_closed, float(snap["openInterest"]))])
        except Exception as exc:
            logger.warning("openInterest snapshot for %s failed: %s", sym, exc)
        row = conn.execute(
            "SELECT COUNT(*) FROM bars WHERE symbol=? AND exchange='CRYPTO' AND ts>=? AND ts<=?",
            (sym, s_ms, e_ms),
        ).fetchone()
        return int(row[0] or 0) if row else 0
    finally:
        conn.close()
