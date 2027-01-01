import os
import sqlite3
import threading
import time
from pathlib import Path

TQ_EXCHANGES = ("SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX")
BUCKET_MS = {
    "1m": 60_000, "2m": 120_000, "3m": 180_000, "5m": 300_000, "10m": 600_000,
    "15m": 900_000, "20m": 1_200_000, "30m": 1_800_000, "1h": 3_600_000,
    "2h": 7_200_000, "3h": 10_800_000, "4h": 14_400_000, "1d": 86_400_000, "D": 86_400_000,
    "W": 604_800_000, "1w": 604_800_000,
}
SH_OFFSET_MS = 8 * 3_600_000
WEEK_ANCHOR_MS = 4 * 86_400_000 - SH_OFFSET_MS


def _default_root():
    env = os.environ.get("OPENALGO_1M_DIR")
    if env:
        return Path(env)
    db_url = os.environ.get("DATABASE_URL", "")
    if db_url.startswith("sqlite:///"):
        db_file = Path(db_url[len("sqlite:///"):])
        if db_file.name:
            return db_file.parent / "history_1m"
    return Path(__file__).resolve().parents[3] / "data" / "history_1m"


def _bucket_ms(interval):
    if interval not in BUCKET_MS:
        raise ValueError(f"Delta estimation does not support interval: {interval}")
    return BUCKET_MS[interval]


def bucket_start_ms(ts_ms, interval):
    step = _bucket_ms(interval)
    ts = int(ts_ms)
    if interval in ("W", "1w"):
        return (ts - WEEK_ANCHOR_MS) // step * step + WEEK_ANCHOR_MS
    return (ts + SH_OFFSET_MS) // step * step - SH_OFFSET_MS


SCHEMA = (
    "CREATE TABLE IF NOT EXISTS bars("
    "symbol TEXT NOT NULL, exchange TEXT NOT NULL, ts INTEGER NOT NULL, "
    "buy REAL NOT NULL, sell REAL NOT NULL, "
    "PRIMARY KEY(symbol, exchange, ts)) WITHOUT ROWID",
    "CREATE TABLE IF NOT EXISTS snaps("
    "symbol TEXT NOT NULL, exchange TEXT NOT NULL, ts_ms INTEGER NOT NULL, "
    "PRIMARY KEY(symbol, exchange, ts_ms)) WITHOUT ROWID",
)

_STATE_LOCK = threading.Lock()

_LAST_VOL = {}

_LAST_PRICE = {}

def resolve_contract(symbol, exchange=None):
    from broker._shared.symbol_map import from_tq_symbol, to_tq_symbol
    tq_symbol = to_tq_symbol(symbol, exchange)
    canon_sym, canon_ex = from_tq_symbol(tq_symbol)
    return tq_symbol, canon_sym, canon_ex

def is_futures_request(symbol, exchange=None):
    ex = str(exchange or "").strip().upper()
    if ex in TQ_EXCHANGES:
        return True
    if ex in ("CRYPTO", "BINANCE", "OKX", "BYBIT"):
        return False
    try:
        resolve_contract(symbol, exchange)
        return True
    except Exception:
        return False

def classify(dv, price, prev_price, bid1, ask1):
    if ask1 and price >= ask1:
        return dv, 0.0
    if bid1 and price <= bid1:
        return 0.0, dv
    return dv, 0.0

def read_buckets(symbol, exchange, start_ms=None, end_ms=None, interval="1m", root=None):
    try:
        _, canon_sym, canon_ex = resolve_contract(symbol, exchange)
    except Exception:
        canon_sym, canon_ex = str(symbol).strip().upper(), str(exchange or "").strip().upper()
    step = _bucket_ms(interval)
    base = Path(root) if root is not None else _default_root()
    db_file = base / "cn_delta_est.db"
    if not db_file.is_file():
        return {}
    clauses = ["symbol=?", "exchange=?"]
    params = [canon_sym, canon_ex]
    if start_ms is not None:
        clauses.append("ts>=?")
        params.append(int(start_ms))
    if end_ms is not None:
        clauses.append("ts<=?")
        params.append(int(end_ms))
    conn = sqlite3.connect(f"file:{db_file.as_posix()}?mode=ro", uri=True, timeout=5)
    try:
        rows = conn.execute(
            f"SELECT ts, buy, sell FROM bars WHERE {' AND '.join(clauses)}", params
        ).fetchall()
    except sqlite3.Error:
        rows = []
    finally:
        conn.close()
    out = {}
    first_bucket = bucket_start_ms(start_ms, interval) if start_ms is not None else None
    for ts, b, s in rows:
        bt = bucket_start_ms(ts, interval)
        if first_bucket is not None and bt < first_bucket:
            continue
        cur = out.get(bt)
        out[bt] = (b + cur[0], s + cur[1]) if cur else (float(b), float(s))
    return out

def _num(value):
    try:
        f = float(value)
        return f if f == f and f >= 0 else None
    except (TypeError, ValueError):
        return None

def record_quote(symbol, exchange, quote, root=None):
    ltp = _num((quote or {}).get("ltp"))
    bid = _num((quote or {}).get("bid"))
    ask = _num((quote or {}).get("ask"))
    vol = _num((quote or {}).get("volume"))
    if not ltp or not bid or not ask or vol is None or ask < bid:
        return False
    try:
        _, canon_sym, canon_ex = resolve_contract(symbol, exchange)
    except Exception:
        canon_sym, canon_ex = str(symbol).strip().upper(), str(exchange or "").strip().upper()
    key = (canon_sym, canon_ex)
    ts_ms = _num(quote.get("timestamp") if isinstance(quote, dict) else None) or int(time.time() * 1000)
    ts_ms = int(ts_ms)
    step = 60_000
    bucket = (ts_ms + SH_OFFSET_MS) // step * step - SH_OFFSET_MS
    db_file = Path(root) if root is not None else _default_root()
    db_file.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_file / "cn_delta_est.db"), timeout=10)
    try:
        with conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA busy_timeout=5000")
            for stmt in SCHEMA:
                conn.execute(stmt)
        with _STATE_LOCK:
            prev_vol = _LAST_VOL.get(key)
            prev_price = _LAST_PRICE.get(key)
            dv = vol - prev_vol if prev_vol is not None else 0.0
            buy, sell = classify(dv, ltp, prev_price, bid, ask) if dv > 0 else (0.0, 0.0)
            try:
                with conn:
                    cur = conn.execute(
                        "INSERT OR IGNORE INTO snaps(symbol, exchange, ts_ms) VALUES (?,?,?)",
                        (canon_sym, canon_ex, ts_ms),
                    )
                    if cur.rowcount == 0:
                        return False
                    if buy or sell:
                        conn.execute(
                            "INSERT INTO bars(symbol, exchange, ts, buy, sell) VALUES (?,?,?,?,?) "
                            "ON CONFLICT(symbol, exchange, ts) DO UPDATE SET buy = buy + excluded.buy, sell = sell + excluded.sell",
                            (canon_sym, canon_ex, bucket, buy, sell),
                        )
            except sqlite3.Error:
                return False
            _LAST_VOL[key] = vol
            _LAST_PRICE[key] = ltp
    finally:
        conn.close()
    return prev_vol is not None and dv > 0

def record_tq_quotes(snapshots, root=None):
    written = 0
    for symbol, exchange, quote in snapshots or ():
        if record_quote(symbol, exchange, quote, root=root):
            written += 1
    return written
