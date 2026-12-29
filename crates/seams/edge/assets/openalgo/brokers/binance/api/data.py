import pandas as pd
from broker.cnhistory.api.http_feed import (
    COLUMNS, depth_from_quote, http_get, make_quote, multiquotes,
)

TIMEFRAME_MAP = {"1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1h", "2h": "2h", "4h": "4h", "D": "1d", "W": "1w"}
timeframe_map = TIMEFRAME_MAP
BASE = "https://api.binance.com"


def _ms(d, end=False):
    from datetime import datetime
    dt = datetime.strptime(str(d)[:10], "%Y-%m-%d")
    return int(dt.timestamp() * 1000) + (86399999 if end else 0)


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    iv = TIMEFRAME_MAP.get(interval)
    if not iv:
        raise ValueError(f"Unsupported binance interval: {interval}")
    sym = str(symbol).upper()
    start_ms, end_ms = _ms(start_date), _ms(end_date, True)
    out = []
    cursor = start_ms
    for _ in range(12):
        rows = http_get(f"{BASE}/api/v3/klines", {"symbol": sym, "interval": iv, "startTime": cursor, "endTime": end_ms, "limit": 1000}).json()
        if not isinstance(rows, list):
            raise ValueError(f"Binance klines error: {rows}")
        if not rows:
            break
        for r in rows:
            out.append((int(r[0]) // 1000, float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5]), 0.0))
        cursor = int(rows[-1][0]) + 1
        if len(rows) < 1000 or cursor > end_ms:
            break
    return pd.DataFrame(out, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    r = http_get(f"{BASE}/api/v3/ticker/24hr", {"symbol": str(symbol).upper()}).json()
    if "lastPrice" not in r:
        raise ValueError(f"Binance ticker error: {r}")
    return make_quote(r.get("lastPrice"), r.get("openPrice"), r.get("highPrice"), r.get("lowPrice"),
                      r.get("openPrice"), r.get("volume"), 0, r.get("bidPrice"), r.get("askPrice"), r.get("bidQty"), r.get("askQty"))


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        from broker.cnhistory.api.http_feed import cached_history
        return cached_history("binance", symbol, exchange, interval, start_date, end_date,
                              lambda s, e: fetch_bars(symbol, exchange, interval, s, e))

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        q = fetch_quote(symbol, exchange)
        r = http_get(f"{BASE}/api/v3/depth", {"symbol": str(symbol).upper(), "limit": 5}).json()
        bids = [{"price": float(b[0]), "quantity": float(b[1])} for b in (r.get("bids") or [])]
        asks = [{"price": float(a[0]), "quantity": float(a[1])} for a in (r.get("asks") or [])]
        return depth_from_quote(q, bids, asks)
