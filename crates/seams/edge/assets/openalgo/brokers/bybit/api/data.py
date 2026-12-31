import pandas as pd
from datetime import datetime, timezone
from broker._shared.http_feed import align_oi, cached_history, merge_oi, persist_oi
from broker._shared.http_feed import COLUMNS, depth_from_quote, http_get, make_quote, multiquotes
from broker._shared.contract_store import native_perp_symbol

TIMEFRAME_MAP = {"1m": "1", "5m": "5", "15m": "15", "30m": "30", "1h": "60", "2h": "120", "4h": "240", "D": "D", "W": "W"}
timeframe_map = TIMEFRAME_MAP
BASE = "https://api.bybit.com"


def _ms(d, end=False):
    from datetime import datetime
    dt = datetime.strptime(str(d)[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000) + (86399999 if end else 0)


OI_PERIODS = {"5m": "5min", "15m": "15min", "30m": "30min", "1h": "1h", "2h": "2h", "4h": "4h", "D": "1d"}


def fetch_oi_map(symbol, start_ms, end_ms, interval="5m"):
    oi_iv = OI_PERIODS.get("5m" if interval == "1m" else interval)
    if not oi_iv:
        return {}
    sym = native_perp_symbol(symbol)
    out = {}
    end_cursor = int(end_ms)
    for _ in range(10_000):
        payload = http_get(f"{BASE}/v5/market/open-interest", {
            "category": "linear", "symbol": sym, "intervalTime": oi_iv,
            "startTime": int(start_ms), "endTime": end_cursor, "limit": 200,
        }).json()
        if payload.get("retCode") != 0:
            raise ValueError(f"Bybit open-interest error: {payload.get('retMsg')}")
        items = (payload.get("result") or {}).get("list") or []
        if not items:
            break
        for x in items:
            t = int(x["timestamp"])
            if int(start_ms) <= t <= int(end_ms) and x.get("openInterest") not in (None, ""):
                out[t // 1000] = float(x["openInterest"])
        min_ts = min(int(x["timestamp"]) for x in items)
        if min_ts <= int(start_ms) or len(items) < 200:
            break
        if min_ts - 1 >= end_cursor:
            raise RuntimeError("Bybit OI cursor did not advance")
        end_cursor = min_ts - 1
    else:
        raise RuntimeError(f"Bybit OI page limit exceeded for {sym}")
    return out


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    iv = TIMEFRAME_MAP.get(interval)
    if not iv:
        raise ValueError(f"Unsupported bybit interval: {interval}")
    out = []
    s_ms = _ms(start_date)
    end_cursor = _ms(end_date, True)
    for _ in range(10_000):
        payload = http_get(f"{BASE}/v5/market/kline", {
            "category": "linear", "symbol": native_perp_symbol(symbol), "interval": iv,
            "start": s_ms, "end": end_cursor, "limit": 1000,
        }).json()
        if payload.get("retCode") != 0:
            raise ValueError(f"Bybit kline error {payload.get('retCode')}: {payload.get('retMsg')}")
        rows = (payload.get("result") or {}).get("list") or []
        if not rows:
            break
        for r in rows:
            t = int(r[0])
            if s_ms <= t <= end_cursor:
                out.append((t // 1000, float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5]), None))
        earliest = min(int(r[0]) for r in rows)
        if earliest <= s_ms or len(rows) < 1000:
            break
        if earliest - 1 >= end_cursor:
            raise RuntimeError("Bybit kline cursor did not advance")
        end_cursor = earliest - 1
    else:
        raise RuntimeError(f"Bybit kline page limit exceeded for {symbol}")
    return pd.DataFrame(out, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    payload = http_get(f"{BASE}/v5/market/tickers", {"category": "linear", "symbol": native_perp_symbol(symbol)}).json()
    rows = (payload.get("result") or {}).get("list") or []
    if payload.get("retCode") != 0 or not rows:
        raise ValueError(f"Bybit ticker error: {payload.get('retMsg') or symbol}")
    r = rows[0]
    q = make_quote(r.get("lastPrice"), r.get("prevPrice24h"), r.get("highPrice24h"), r.get("lowPrice24h"),
                   r.get("prevPrice24h"), r.get("volume24h"), None, r.get("bid1Price"), r.get("ask1Price"))
    oi_v = r.get("openInterest")
    q["oi"] = float(oi_v) if oi_v not in (None, "") else None
    return q


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        df = cached_history("bybit_linear", symbol, exchange, interval, start_date, end_date,
                            lambda s, e: fetch_bars(symbol, exchange, interval, s, e))
        if df is None or df.empty:
            raise ValueError(f"No bybit history data for {exchange}:{symbol}")
        oi_map = fetch_oi_map(symbol, _ms(start_date), _ms(end_date, True), interval)
        if interval == "1m":
            oi_map = align_oi(oi_map, df["timestamp"])
        merged = merge_oi(df, oi_map)
        persist_oi("bybit_linear", symbol, exchange, interval, merged)
        return merged

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        q = fetch_quote(symbol, exchange)
        payload = http_get(f"{BASE}/v5/market/orderbook", {"category": "linear", "symbol": native_perp_symbol(symbol), "limit": 5}).json()
        res = payload.get("result") or {}
        bids = [{"price": float(b[0]), "quantity": float(b[1])} for b in (res.get("b") or [])]
        asks = [{"price": float(a[0]), "quantity": float(a[1])} for a in (res.get("a") or [])]
        return depth_from_quote(q, bids, asks)
