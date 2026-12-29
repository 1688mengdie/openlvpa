import pandas as pd
from broker.cnhistory.api.http_feed import (
    COLUMNS, depth_from_quote, http_get, make_quote, multiquotes,
)

TIMEFRAME_MAP = {"1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1H", "2h": "2H", "4h": "4H", "D": "1D", "W": "1W"}
timeframe_map = TIMEFRAME_MAP
BASE = "https://www.okx.com"


def inst_id(symbol):
    s = str(symbol).strip().upper().replace("-", "")
    for q in ("USDT", "USDC", "USD"):
        if s.endswith(q) and s != q:
            return s[:-len(q)] + "-" + q
    return s


def _ms_date(d, end=False):
    from datetime import datetime
    dt = datetime.strptime(str(d)[:10], "%Y-%m-%d")
    return int(dt.timestamp() * 1000) + (86399999 if end else 0)


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    bar = TIMEFRAME_MAP.get(interval)
    if not bar:
        raise ValueError(f"Unsupported okx interval: {interval}")
    iid = inst_id(symbol)
    s_ms, e_ms = _ms_date(start_date), _ms_date(end_date, True)
    out = []
    after = e_ms
    for _ in range(8):
        rows = []
        for path in ("/api/v5/market/candles", "/api/v5/market/history-candles"):
            payload = http_get(f"{BASE}{path}", {"instId": iid, "bar": bar, "limit": 300, "after": after}).json()
            if payload.get("code") != "0":
                raise ValueError(f"OKX error {payload.get('code')}: {payload.get('msg')}")
            rows = payload.get("data") or []
            if rows:
                break
        if not rows:
            break
        for r in rows:
            t = int(r[0])
            if s_ms <= t <= e_ms:
                out.append((t // 1000, float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5]), 0.0))
        oldest = min(int(r[0]) for r in rows)
        if oldest <= s_ms or len(rows) < 2:
            break
        after = oldest - 1
    return pd.DataFrame(out, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    payload = http_get(f"{BASE}/api/v5/market/ticker", {"instId": inst_id(symbol)}).json()
    rows = payload.get("data") or []
    if payload.get("code") != "0" or not rows:
        raise ValueError(f"OKX ticker error: {payload.get('msg') or symbol}")
    r = rows[0]
    return make_quote(r.get("last"), r.get("open24h"), r.get("high24h"), r.get("low24h"),
                      r.get("open24h"), r.get("vol24h"), 0, r.get("bidPx"), r.get("askPx"), r.get("bidSz"), r.get("askSz"))


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        from broker.cnhistory.api.http_feed import cached_history
        return cached_history("okx", symbol, exchange, interval, start_date, end_date,
                              lambda s, e: fetch_bars(symbol, exchange, interval, s, e))

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        q = fetch_quote(symbol, exchange)
        payload = http_get(f"{BASE}/api/v5/market/books", {"instId": inst_id(symbol), "sz": 5}).json()
        rows = (payload.get("data") or [{}])[0]
        bids = [{"price": float(b[0]), "quantity": float(b[1])} for b in (rows.get("bids") or [])]
        asks = [{"price": float(a[0]), "quantity": float(a[1])} for a in (rows.get("asks") or [])]
        return depth_from_quote(q, bids, asks)
