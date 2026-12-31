import time
from datetime import datetime, timezone

import pandas as pd
from broker._shared.http_feed import align_oi, cached_history, merge_oi, persist_oi
from broker._shared.http_feed import COLUMNS, depth_from_quote, make_quote, multiquotes
from broker._shared.binance_um import fetch_oi_history, fapi_get as _um_get
from broker._shared.contract_store import native_perp_symbol

TIMEFRAME_MAP = {"1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1h", "2h": "2h", "4h": "4h", "6h": "6h", "12h": "12h", "D": "1d", "W": "1w", "M": "1M"}
timeframe_map = TIMEFRAME_MAP


def _ms(d, end=False):
    from datetime import datetime
    dt = datetime.strptime(str(d)[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000) + (86399999 if end else 0)


def fetch_oi_map(symbol, start_ms, end_ms, interval="5m"):
    period = "5m" if interval == "1m" else ("1d" if interval == "D" else interval)
    return {t // 1000: v for t, v in fetch_oi_history(native_perp_symbol(symbol), start_ms, end_ms, period).items()
            if int(start_ms) <= t <= int(end_ms)}


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    iv = TIMEFRAME_MAP.get(interval)
    if not iv:
        raise ValueError(f"Unsupported binance interval: {interval}")
    sym = native_perp_symbol(symbol)
    start_ms, end_ms = _ms(start_date), _ms(end_date, True)
    now_ms = int(time.time() * 1000)
    out = []
    cursor = start_ms
    for _ in range(10_000):
        rows = _um_get("/fapi/v1/klines", {"symbol": sym, "interval": iv, "startTime": cursor, "endTime": end_ms, "limit": 1500})
        if not isinstance(rows, list):
            raise ValueError(f"Binance klines error: {rows}")
        if not rows:
            break
        for r in rows:
            if int(r[6]) < now_ms and start_ms <= int(r[0]) <= end_ms:
                out.append((int(r[0]) // 1000, float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5]), None))
        nxt = int(rows[-1][0]) + 1
        if nxt <= cursor:
            raise RuntimeError("Binance klines cursor did not advance")
        cursor = nxt
        if cursor > end_ms or len(rows) < 1500:
            break
    if cursor <= end_ms and len(rows) == 1500:
        raise RuntimeError(f"Binance klines page limit exceeded for {sym}")
    return pd.DataFrame(out, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    sym = native_perp_symbol(symbol)
    r = _um_get("/fapi/v1/ticker/24hr", {"symbol": sym})
    if not isinstance(r, dict) or "lastPrice" not in r:
        raise ValueError(f"Binance UM ticker error: {r}")
    try:
        oi_r = _um_get("/fapi/v1/openInterest", {"symbol": sym})
        oi_val = float(oi_r["openInterest"]) if oi_r and oi_r.get("openInterest") is not None else None
    except Exception:
        oi_val = None
    q = make_quote(r.get("lastPrice"), r.get("openPrice"), r.get("highPrice"), r.get("lowPrice"),
                   r.get("openPrice"), r.get("volume"), None, r.get("bidPrice"), r.get("askPrice"))
    q["oi"] = oi_val
    return q


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        df = cached_history("binance_um", symbol, exchange, interval, start_date, end_date,
                            lambda s, e: fetch_bars(symbol, exchange, interval, s, e))
        if df is None or df.empty:
            raise ValueError(f"No binance history data for {exchange}:{symbol}")
        oi_map = fetch_oi_map(symbol, _ms(start_date), _ms(end_date, True), interval)
        if interval == "1m":
            oi_map = align_oi(oi_map, df["timestamp"])
        merged = merge_oi(df, oi_map)
        persist_oi("binance_um", symbol, exchange, interval, merged)
        return merged

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        q = fetch_quote(symbol, exchange)
        r = _um_get("/fapi/v1/depth", {"symbol": native_perp_symbol(symbol), "limit": 5})
        bids = [{"price": float(b[0]), "quantity": float(b[1])} for b in (r.get("bids") or [])]
        asks = [{"price": float(a[0]), "quantity": float(a[1])} for a in (r.get("asks") or [])]
        return depth_from_quote(q, bids, asks)
