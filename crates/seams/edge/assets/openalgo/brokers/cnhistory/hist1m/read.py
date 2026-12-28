import sqlite3
from pathlib import Path

import pandas as pd

from . import store

COLUMNS = ["timestamp", "open", "high", "low", "close", "volume", "oi"]
BUCKET_MS = {
    "1m": 60_000, "2m": 120_000, "3m": 180_000, "5m": 300_000, "10m": 600_000,
    "15m": 900_000, "20m": 1_200_000, "30m": 1_800_000, "1h": 3_600_000,
    "2h": 7_200_000, "3h": 10_800_000, "4h": 14_400_000, "1d": 86_400_000,
}
SH_OFFSET_MS = 8 * 3_600_000


def aggregate(rows, interval):
    step = BUCKET_MS.get(interval)
    if not step or step == 60_000:
        return rows
    buckets = {}
    for ts, o, h, l, c, v, tb, oi in rows:
        b = (ts + SH_OFFSET_MS) // step * step - SH_OFFSET_MS
        cur = buckets.get(b)
        if cur is None:
            buckets[b] = [b, o, h, l, c, v, tb, oi]
        else:
            cur[2] = max(cur[2], h)
            cur[3] = min(cur[3], l)
            cur[4] = c
            cur[5] += v
            if tb is not None:
                cur[6] = (cur[6] or 0.0) + tb
            cur[7] = oi if oi is not None else cur[7]
    return [tuple(buckets[k]) for k in sorted(buckets)]


def query_bars(db_file, symbol, exchange, start_ms, end_ms, interval="1m"):
    p = Path(db_file)
    if not p.is_file():
        return [], exchange or ""
    conn = sqlite3.connect(f"file:{p.as_posix()}?mode=ro", uri=True, timeout=10)
    conn.execute("PRAGMA busy_timeout=30000")
    try:
        sym = str(symbol).strip().upper()
        clauses = ["UPPER(symbol)=?", "ts>=?", "ts<=?"]
        params = [sym, int(start_ms), int(end_ms)]
        if exchange and exchange.upper() not in ("CRYPTO", "FUTURES"):
            clauses.append("UPPER(exchange)=?")
            params.append(exchange.upper())
        sql = (
            "SELECT ts, open, high, low, close, volume, taker_buy_volume, open_interest, exchange "
            f"FROM bars WHERE {' AND '.join(clauses)} ORDER BY ts ASC"
        )
        rows = conn.execute(sql, params).fetchall()
        if not rows and exchange and exchange.upper() not in ("CRYPTO", "FUTURES"):
            sql2 = (
                "SELECT ts, open, high, low, close, volume, taker_buy_volume, open_interest, exchange "
                "FROM bars WHERE UPPER(symbol)=? AND ts>=? AND ts<=? ORDER BY ts ASC"
            )
            rows = conn.execute(sql2, [sym, int(start_ms), int(end_ms)]).fetchall()
    except sqlite3.Error:
        return [], exchange or ""
    finally:
        conn.close()
    ex_used = rows[0][8] if rows else (exchange or "")
    bars = aggregate([r[:8] for r in rows], interval)
    return bars, ex_used


def get_local_1m_bars(symbol, exchange, start_ms, end_ms, interval):
    if interval not in BUCKET_MS:
        return pd.DataFrame(columns=COLUMNS)
    root = store.default_dir()
    for kind in ("crypto", "cn_futures"):
        res = query_bars(root / f"{kind}_1m.db", symbol, exchange, start_ms, end_ms, interval)
        if res and res[0]:
            bars, _ = res
            return pd.DataFrame(
                [(int(b[0] // 1000), float(b[1]), float(b[2]), float(b[3]), float(b[4]), max(0.0, float(b[5] or 0)), float(b[7] or 0)) for b in bars],
                columns=COLUMNS,
            )
    return pd.DataFrame(columns=COLUMNS)
