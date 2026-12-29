import sqlite3
from pathlib import Path

from . import read, store

TQ_EXCHANGES = ("SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX")
SH_OFFSET_MS = 8 * 3_600_000


def _contract_map():
    from broker.cntqsdk.api.contract_map import from_tq_symbol, to_tq_symbol
    return to_tq_symbol, from_tq_symbol


def resolve_contract(symbol, exchange=None):
    to_tq_symbol, from_tq_symbol = _contract_map()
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
    if price >= ask1 > 0:
        return dv, 0.0
    if price <= bid1 > 0:
        return 0.0, dv
    if prev_price is not None:
        if price > prev_price:
            return dv, 0.0
        if price < prev_price:
            return 0.0, dv
    return dv / 2.0, dv / 2.0


def read_buckets(symbol, exchange, start_ms=None, end_ms=None, interval="1m", root=None):
    try:
        _, canon_sym, canon_ex = resolve_contract(symbol, exchange)
    except Exception:
        canon_sym, canon_ex = str(symbol).strip().upper(), str(exchange or "").strip().upper()
    base = Path(root) if root is not None else store.default_dir()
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
    step = read.BUCKET_MS.get(interval, 60_000)
    out = {}
    first_bucket = ((int(start_ms) + SH_OFFSET_MS) // step * step - SH_OFFSET_MS) if start_ms is not None else None
    for ts, b, s in rows:
        bt = (int(ts) + SH_OFFSET_MS) // step * step - SH_OFFSET_MS
        if first_bucket is not None and bt < first_bucket:
            continue
        cur = out.get(bt)
        out[bt] = (b + cur[0], s + cur[1]) if cur else (float(b), float(s))
    return out
