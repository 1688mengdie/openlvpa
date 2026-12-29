import re
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

from . import oi_db, store

COLUMNS = ["timestamp", "open", "high", "low", "close", "volume", "oi"]
BUCKET_MS = {
    "1m": 60_000, "2m": 120_000, "3m": 180_000, "5m": 300_000, "10m": 600_000,
    "15m": 900_000, "20m": 1_200_000, "30m": 1_800_000, "1h": 3_600_000,
    "2h": 7_200_000, "3h": 10_800_000, "4h": 14_400_000, "1d": 86_400_000,
}
SH_OFFSET_MS = 8 * 3_600_000
SH_TZ = timezone(timedelta(hours=8))


def parse_ts_ms(value, is_end=False):
    if value is None:
        return None
    if isinstance(value, (int, float)):
        v = float(value)
        return int(v if abs(v) >= 1e11 else v * 1000)
    s = str(value).strip()
    if not s:
        return None
    if re.fullmatch(r"-?\d+(\.\d+)?", s):
        v = float(s)
        return int(v if abs(v) >= 1e11 else v * 1000)
    s2 = s.replace("T", " ").strip()
    has_tz = len(s) >= 19 and (s.endswith("Z") or "+" in s[10:] or "-" in s[10:])
    core = re.sub(r"(Z|[+-]\d{2}:?\d{2})$", "", s2).strip() if has_tz else s2
    n = 19 if len(core) >= 19 else 16 if len(core) >= 16 else 10
    if has_tz:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(SH_TZ).replace(tzinfo=None)
    else:
        fmt = {19: "%Y-%m-%d %H:%M:%S", 16: "%Y-%m-%d %H:%M", 10: "%Y-%m-%d"}[n]
        dt = datetime.strptime(core[:n], fmt)
    dt = dt.replace(tzinfo=SH_TZ)
    ms = int(dt.timestamp() * 1000)
    if is_end:
        ms += {19: 1_000, 16: 60_000, 10: 86_400_000}[n] - 1
    return ms


def aggregate(rows, interval, day_offset_ms=SH_OFFSET_MS):
    step = BUCKET_MS.get(interval)
    if not step or step == 60_000:
        return rows
    buckets = {}
    for ts, o, h, l, c, v, tb, oi in rows:
        b = (ts + day_offset_ms) // step * step - day_offset_ms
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


COLS = "ts, open, high, low, close, volume, taker_buy_volume, open_interest, exchange"


def _select_sql(where, limit=None):
    return f"SELECT {COLS} FROM bars WHERE {where} ORDER BY ts {'DESC' if limit is not None else 'ASC'}" + (" LIMIT ?" if limit is not None else "")


def query_bars(db_file, symbol, exchange, start_ms=None, end_ms=None, interval="1m", limit=None, return_meta=False, include_unclosed=False):
    p = Path(db_file)
    if not p.is_file():
        return ([], exchange or "", None) if return_meta else ([], exchange or "")
    conn = sqlite3.connect(f"file:{p.as_posix()}?mode=ro", uri=True, timeout=10)
    conn.execute("PRAGMA busy_timeout=30000")
    sym = str(symbol).strip().upper()
    ex = str(exchange).strip().upper() if exchange else None
    if ex in ("CRYPTO", "FUTURES"):
        ex = None
    lim = max(1, int(limit)) if limit is not None else None
    period_ms = BUCKET_MS.get(interval, 60_000)
    factor = period_ms // 60_000 if interval != "1m" else 1
    sql_lim = (lim * factor + factor) if lim is not None else None
    eff_end_ms = end_ms
    if not include_unclosed:
        eff_end_ms = min(int(end_ms), int(time.time() * 1000)) if end_ms is not None else int(time.time() * 1000)
    sql_end_ms = (eff_end_ms - period_ms + 1) if (not include_unclosed and interval == "1m") else ((eff_end_ms - 1) if not include_unclosed else eff_end_ms)
    try:
        def run(ex_val):
            clauses, params = ["symbol=?", "exchange=?"], [sym, ex_val]
            if start_ms is not None:
                clauses.append("ts>=?")
                params.append(int(start_ms))
            if sql_end_ms is not None:
                clauses.append("ts<=?")
                params.append(int(sql_end_ms))
            if sql_lim is not None:
                params.append(sql_lim)
            return conn.execute(_select_sql(" AND ".join(clauses), sql_lim), params).fetchall()

        rows = run(ex) if ex else []
        if not rows:
            row = conn.execute("SELECT exchange FROM bars WHERE symbol=? LIMIT 1", (sym,)).fetchone()
            ex = row[0] if row else None
            rows = run(ex) if ex else []
        if lim is not None:
            rows.reverse()
    except sqlite3.Error:
        return ([], exchange or "", None) if return_meta else ([], exchange or "")
    finally:
        conn.close()
    ex_used = rows[0][8] if rows else (exchange or "")
    is_crypto = p.name.startswith("crypto") or str(ex_used).upper() == "BINANCE" or str(exchange or "").upper() in ("CRYPTO", "BINANCE")
    base_rows = [r[:8] for r in rows]
    oi_source = None
    if is_crypto and base_rows:
        base_rows, oi_source = oi_db.fill_bars_with_source(
            sym, base_rows, root=p.parent, win_start_ms=start_ms, win_end_ms=eff_end_ms,
        )
    bars = aggregate(base_rows, interval, 0 if is_crypto else SH_OFFSET_MS)
    if not include_unclosed and interval != "1m":
        bars = [b for b in bars if int(b[0]) + period_ms <= eff_end_ms]
    if lim is not None:
        bars = bars[-lim:]
    if return_meta:
        return bars, ex_used, (oi_source if is_crypto else None)
    return bars, ex_used


def get_local_1m_bars(symbol, exchange, start_ms=None, end_ms=None, interval="1m", limit=None, include_unclosed=False):
    if interval not in BUCKET_MS:
        return pd.DataFrame(columns=COLUMNS + ["oi_source"])
    root = store.default_dir()
    if limit is None and start_ms is None:
        limit = 500
    for kind in ("crypto", "cn_futures"):
        bars, _ex, oi_source = query_bars(root / f"{kind}_1m.db", symbol, exchange, start_ms, end_ms, interval, limit, return_meta=True, include_unclosed=include_unclosed)
        if bars:
            oi_vals = [float(b[7]) if b[7] is not None and float(b[7]) > 0 else None for b in bars]
            src_vals = [oi_source if v is not None else None for v in oi_vals]
            return pd.DataFrame({
                "timestamp": [int(b[0] // 1000) for b in bars],
                "open": [float(b[1]) for b in bars],
                "high": [float(b[2]) for b in bars],
                "low": [float(b[3]) for b in bars],
                "close": [float(b[4]) for b in bars],
                "volume": [max(0.0, float(b[5] or 0)) for b in bars],
                "oi": pd.Series(oi_vals, dtype=object),
                "oi_source": pd.Series(src_vals, dtype=object),
            })
    return pd.DataFrame(columns=COLUMNS + ["oi_source"])
