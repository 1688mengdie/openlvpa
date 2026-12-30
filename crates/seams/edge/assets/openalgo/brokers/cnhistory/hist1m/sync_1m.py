import csv
import io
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
ARCHIVE_UM = "https://data.binance.vision/data/futures/um"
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
    s = download._session()
    try:
        r = s.get(
            f"{FAPI}/fapi/v1/klines",
            params={"symbol": symbol, "interval": "1m", "startTime": int(start_ms), "limit": int(limit)},
            timeout=10,
        )
        r.raise_for_status()
        rows = []
        for k in r.json():
            ts, close_ts = int(k[0]), int(k[6])
            if close_ts < now_ms:
                rows.append((symbol, "CRYPTO", ts, float(k[1]), float(k[2]), float(k[3]), float(k[4]), float(k[5]), float(k[9]), None))
        return rows
    except Exception as exc:
        logger.info("fapi klines %s failed, trying official UM archive: %s", symbol, exc)
    ym = datetime.fromtimestamp(int(start_ms) / 1000, timezone.utc).strftime("%Y-%m")
    r = s.get(f"{ARCHIVE_UM}/monthly/klines/{symbol}/1m/{symbol}-1m-{ym}.zip", timeout=20)
    if r.status_code == 404:
        ds = datetime.fromtimestamp(int(start_ms) / 1000, timezone.utc).strftime("%Y-%m-%d")
        r = s.get(f"{ARCHIVE_UM}/daily/klines/{symbol}/1m/{symbol}-1m-{ds}.zip", timeout=20)
    r.raise_for_status()
    return _zip_rows(r.content, symbol, int(start_ms), now_ms)


def _apply_oi(conn, symbol, pairs):
    with conn:
        for ts_ms, oi_val in pairs:
            ts = int(ts_ms) // 60_000 * 60_000
            conn.execute(
                "UPDATE bars SET open_interest=? WHERE symbol=? AND exchange='CRYPTO' AND ts=? AND open_interest IS NULL",
                (float(oi_val), symbol, ts),
            )


def _sync_oi(conn, symbol):
    s = download._session()
    now_ms = int(time.time() * 1000)
    cursor = store.meta_get(conn, f"oi_cursor:{symbol}")
    start_ms = int(cursor) if cursor else now_ms - 86_400_000
    for _ in range(4):
        try:
            r = s.get(
                f"{FAPI}/futures/data/openInterestHist",
                params={"symbol": symbol, "period": "5m", "startTime": start_ms, "limit": 500},
                timeout=10,
            )
            r.raise_for_status()
            data = r.json()
        except Exception as exc:
            logger.info("openInterestHist %s unavailable: %s", symbol, exc)
            break
        if not isinstance(data, list) or not data:
            break
        _apply_oi(conn, symbol, [(int(x["timestamp"]), float(x["sumOpenInterest"])) for x in data])
        next_start = int(data[-1]["timestamp"]) + 1
        store.meta_set(conn, f"oi_cursor:{symbol}", next_start)
        if next_start >= now_ms - 300_000 or len(data) < 500:
            break
        start_ms = next_start
    try:
        r = s.get(f"{FAPI}/fapi/v1/openInterest", params={"symbol": symbol}, timeout=10)
        r.raise_for_status()
        snap = r.json()
        last_closed = (now_ms // 60_000 - 1) * 60_000
        _apply_oi(conn, symbol, [(last_closed, float(snap["openInterest"]))])
    except Exception as exc:
        logger.info("openInterest snapshot %s unavailable: %s", symbol, exc)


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
        s = download._session()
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
            r = s.get(f"{FAPI}/fapi/v1/aggTrades", params=params, timeout=10)
            r.raise_for_status()
            trades = r.json()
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
            store.meta_set(conn, f"agg_cursor:{sym}", from_id)
            if len(trades) < 1000 or (end_ms is not None and int(trades[-1]["T"]) >= int(end_ms)):
                break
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
        r = download._session().get(f"{FAPI}/fapi/v1/aggTrades", params={"symbol": sym, "limit": 1}, timeout=10)
        r.raise_for_status()
        data = r.json()
        return int(data[-1]["a"]) + 1 if data else None
    except Exception as exc:
        logger.info("initial aggTrades cursor %s failed: %s", sym, exc)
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
