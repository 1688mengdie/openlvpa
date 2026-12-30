import time

import pandas as pd
from broker._shared.http_feed import cached_history, merge_oi
from broker.binance.api.http_feed import (
    COLUMNS, depth_from_quote, make_quote, multiquotes,
)

TIMEFRAME_MAP = {"1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1h", "2h": "2h", "4h": "4h", "D": "1d", "W": "1w"}
timeframe_map = TIMEFRAME_MAP


def _um_get(path, params=None):
    from broker.cnhistory.hist1m.sync_1m import _fapi_get
    return _fapi_get(path, params)


def _ms(d, end=False):
    from datetime import datetime
    dt = datetime.strptime(str(d)[:10], "%Y-%m-%d")
    return int(dt.timestamp() * 1000) + (86399999 if end else 0)


def fetch_oi_map(symbol, start_ms, end_ms):
    sym = str(symbol).strip().upper()
    out = {}
    cursor = (int(start_ms) // 300_000) * 300_000
    for _ in range(200):
        if cursor > int(end_ms):
            break
        data = _um_get("/futures/data/openInterestHist", {
            "symbol": sym, "period": "5m", "startTime": cursor, "limit": 500,
        })
        if not isinstance(data, list) or not data:
            break
        for x in data:
            t = int(x["timestamp"])
            if int(start_ms) <= t <= int(end_ms) and x.get("sumOpenInterest") is not None:
                out[t // 1000] = float(x["sumOpenInterest"])
        nxt = int(data[-1]["timestamp"]) + 300_000
        if nxt <= cursor or len(data) < 500:
            break
        cursor = nxt
    return out


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    iv = TIMEFRAME_MAP.get(interval)
    if not iv:
        raise ValueError(f"Unsupported binance interval: {interval}")
    sym = str(symbol).upper()
    start_ms, end_ms = _ms(start_date), _ms(end_date, True)
    now_ms = int(time.time() * 1000)
    out = []
    cursor = start_ms
    for _ in range(40):
        rows = _um_get("/fapi/v1/klines", {"symbol": sym, "interval": iv, "startTime": cursor, "endTime": end_ms, "limit": 1500})
        if not isinstance(rows, list):
            raise ValueError(f"Binance klines error: {rows}")
        if not rows:
            break
        for r in rows:
            if int(r[6]) < now_ms:
                out.append((int(r[0]) // 1000, float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5]), None))
        cursor = int(rows[-1][0]) + 1
        if len(rows) < 1500 or cursor > end_ms:
            break
    return pd.DataFrame(out, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    sym = str(symbol).upper()
    r = _um_get("/fapi/v1/ticker/24hr", {"symbol": sym})
    if not isinstance(r, dict) or "lastPrice" not in r:
        raise ValueError(f"Binance UM ticker error: {r}")
    oi_r = _um_get("/fapi/v1/openInterest", {"symbol": sym})
    oi_val = float(oi_r["openInterest"]) if oi_r and oi_r.get("openInterest") is not None else None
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
        return merge_oi(df, fetch_oi_map(symbol, _ms(start_date), _ms(end_date, True)))

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        q = fetch_quote(symbol, exchange)
        r = _um_get("/fapi/v1/depth", {"symbol": str(symbol).upper(), "limit": 5})
        bids = [{"price": float(b[0]), "quantity": float(b[1])} for b in (r.get("bids") or [])]
        asks = [{"price": float(a[0]), "quantity": float(a[1])} for a in (r.get("asks") or [])]
        return depth_from_quote(q, bids, asks)
