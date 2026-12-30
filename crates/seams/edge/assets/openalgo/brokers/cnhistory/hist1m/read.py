import re
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

from . import store

COLUMNS = ["timestamp", "open", "high", "low", "close", "volume", "oi"]
BUCKET_MS = {
    "1m": 60_000, "2m": 120_000, "3m": 180_000, "5m": 300_000, "10m": 600_000,
    "15m": 900_000, "20m": 1_200_000, "30m": 1_800_000, "1h": 3_600_000,
    "2h": 7_200_000, "3h": 10_800_000, "4h": 14_400_000, "6h": 21_600_000,
    "12h": 43_200_000, "1d": 86_400_000,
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


def query_bars(db_file, symbol, exchange, start_ms=None, end_ms=None, interval="1m", limit=None, include_unclosed=False):
    p = Path(db_file)
    if not p.is_file():
        return [], exchange or ""
    conn = sqlite3.connect(f"file:{p.as_posix()}?mode=ro", uri=True, timeout=10)
    conn.execute("PRAGMA busy_timeout=30000")
    sym = str(symbol).strip().upper()
    ex = str(exchange).strip().upper() if exchange else None
    is_crypto_db = p.name.startswith("crypto") or ex in ("CRYPTO", "BINANCE")
    if ex == "FUTURES" or is_crypto_db:
        ex = None
    lim = max(1, int(limit)) if limit is not None else None
    period_ms = BUCKET_MS.get(interval, 60_000)
    factor = period_ms // 60_000 if interval != "1m" else 1
    sql_lim = (lim * factor + factor) if lim is not None else None
    eff_end_ms = min(int(end_ms), int(time.time() * 1000)) if end_ms is not None else int(time.time() * 1000)
    sql_end_ms = eff_end_ms if include_unclosed else (
        (eff_end_ms - period_ms + 1) if interval == "1m" else (eff_end_ms - 1)
    )
    try:
        def run(ex_val):
            clauses, params = ["symbol=?"], [sym]
            if ex_val:
                clauses.append("exchange=?")
                params.append(ex_val)
            if start_ms is not None:
                clauses.append("ts>=?")
                params.append(int(start_ms))
            clauses.append("ts<=?")
            params.append(int(sql_end_ms))
            if sql_lim is not None:
                params.append(sql_lim)
            return conn.execute(_select_sql(" AND ".join(clauses), sql_lim), params).fetchall()

        rows = run(ex)
        if is_crypto_db and rows:
            dedup = {}
            for r in rows:
                prev = dedup.get(r[0])
                if prev is None or (prev[7] is None and r[7] is not None):
                    dedup[r[0]] = r
            rows = [dedup[k] for k in sorted(dedup, reverse=lim is not None)]
        if lim is not None:
            rows.reverse()
    except sqlite3.Error:
        return [], exchange or ""
    finally:
        conn.close()
    ex_used = rows[0][8] if rows else (exchange or "")
    is_crypto = p.name.startswith("crypto") or str(ex_used).upper() == "BINANCE" or str(exchange or "").upper() in ("CRYPTO", "BINANCE")
    bars = aggregate([r[:8] for r in rows], interval, 0 if is_crypto else SH_OFFSET_MS)
    if not include_unclosed and interval != "1m":
        bars = [b for b in bars if int(b[0]) + period_ms <= eff_end_ms]
    if lim is not None:
        bars = bars[-lim:]
    return bars, ex_used


def get_local_1m_bars(symbol, exchange, start_ms=None, end_ms=None, interval="1m", limit=None, include_unclosed=False):
    out_cols = COLUMNS + ["delta", "delta_source"]
    if interval not in BUCKET_MS:
        return pd.DataFrame(columns=out_cols)
    root = store.default_dir()
    if limit is None and start_ms is None:
        limit = 500
    for kind in ("crypto", "cn_futures"):
        bars, _ = query_bars(root / f"{kind}_1m.db", symbol, exchange, start_ms, end_ms, interval, limit, include_unclosed)
        if bars:
            return pd.DataFrame(
                [
                    (
                        int(b[0] // 1000), float(b[1]), float(b[2]), float(b[3]), float(b[4]), max(0.0, float(b[5] or 0)),
                        float(b[7]) if b[7] is not None else None,
                        2.0 * float(b[6]) - float(b[5] or 0) if b[6] is not None else None,
                        "taker_buy_volume" if b[6] is not None else None,
                    )
                    for b in bars
                ],
                columns=out_cols,
            )
    return pd.DataFrame(columns=out_cols)


def _wm_bucket_start_ms(ts_ms, interval):
    dt = datetime.fromtimestamp(ts_ms / 1000, timezone.utc)
    d = (dt - timedelta(days=dt.weekday())).date() if interval == "W" else dt.date().replace(day=1)
    return int(datetime(d.year, d.month, d.day, tzinfo=timezone.utc).timestamp() * 1000)


def get_local_crypto_bars(symbol, start_ms, end_ms, interval):
    out_cols = COLUMNS + ["delta", "delta_source"]
    root = store.default_dir() / "crypto_1m.db"
    if interval in BUCKET_MS:
        bars, _ = query_bars(root, symbol, "CRYPTO", start_ms, end_ms, interval, None, False)
    elif interval in ("W", "M"):
        base_bars, _ = query_bars(root, symbol, "CRYPTO", start_ms, end_ms, "1m", None, False)
        buckets = {}
        for ts, o, h, l, c, v, tb, oi in base_bars:
            b = _wm_bucket_start_ms(ts, interval)
            cur = buckets.get(b)
            if cur is None:
                buckets[b] = [b, o, h, l, c, v or 0, tb, oi]
            else:
                cur[2] = max(cur[2], h)
                cur[3] = min(cur[3], l)
                cur[4] = c
                cur[5] += v or 0
                if tb is not None:
                    cur[6] = (cur[6] or 0.0) + tb
                if oi is not None:
                    cur[7] = oi
        bars = [buckets[k] for k in sorted(buckets) if start_ms <= k <= end_ms]
    else:
        bars = []
    return pd.DataFrame(
        [
            (
                int(b[0] // 1000), float(b[1]), float(b[2]), float(b[3]), float(b[4]), max(0.0, float(b[5] or 0)),
                float(b[7]) if b[7] is not None else None,
                2.0 * float(b[6]) - float(b[5] or 0) if b[6] is not None else None,
                "taker_buy_volume" if b[6] is not None else None,
            )
            for b in bars
        ],
        columns=out_cols,
    )


def query_agg_trades(symbol, start_ms=None, end_ms=None, root=None, limit=None):
    cols = COLUMNS + ["trade_id", "price", "qty", "is_buyer_maker", "side"]
    base = Path(root) if root is not None else store.default_dir()
    conn = store.open_db(base, "crypto", readonly=True)
    if conn is None:
        return pd.DataFrame(columns=cols)
    try:
        clauses = ["symbol=?"]
        args = [str(symbol).strip().upper()]
        if start_ms is not None:
            clauses.append("ts>=?")
            args.append(int(start_ms))
        if end_ms is not None:
            clauses.append("ts<=?")
            args.append(int(end_ms))
        sql = "SELECT trade_id, ts, price, qty, is_buyer_maker FROM agg_trades WHERE " + " AND ".join(clauses) + " ORDER BY trade_id ASC"
        if limit is not None:
            sql += " LIMIT ?"
            args.append(int(limit))
        rows = conn.execute(sql, args).fetchall()
    finally:
        conn.close()
    if not rows:
        return pd.DataFrame(columns=cols)
    out = pd.DataFrame(
        [
            (int(ts_ms) // 1000, float(price), float(price), float(price), float(price), float(qty),
             None, int(trade_id), float(price), float(qty), int(is_maker), "sell" if int(is_maker) else "buy")
            for trade_id, ts_ms, price, qty, is_maker in rows
        ],
        columns=cols,
    )
    out["oi"] = pd.Series([None] * len(out), index=out.index, dtype=object)
    return out
