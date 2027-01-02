import time

import pandas as pd
from broker._shared.http_feed import _ts, cached_history, merge_oi, persist_oi
from broker._shared.http_feed import COLUMNS, depth_from_quote, http_get, make_quote, multiquotes
from broker._shared.contract_store import native_perp_symbol

TIMEFRAME_MAP = {"1m": "1", "5m": "5", "15m": "15", "30m": "30", "1h": "60", "2h": "120", "4h": "240", "D": "D", "W": "W"}
timeframe_map = TIMEFRAME_MAP
BASE = "https://api.bybit.com"


OI_PERIODS = {"1m": "5min", "3m": "5min", "5m": "5min", "15m": "15min", "30m": "30min", "1h": "1h", "2h": "2h", "4h": "4h", "D": "1d", "W": "1d"}
OI_PERIOD_SEC = {"5min": 300, "15min": 900, "30min": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "1d": 86400}
_BAR_MS = {"1m": 60_000, "3m": 180_000, "5m": 300_000, "15m": 900_000, "30m": 1_800_000, "1h": 3_600_000, "2h": 7_200_000, "4h": 14_400_000, "D": 86_400_000, "W": 604_800_000}


def fetch_oi_map(symbol, start_ms, end_ms, interval="5m"):
    oi_iv = OI_PERIODS.get(interval)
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
    s_ms = _ts(start_date) * 1000
    end_cursor = _ts(end_date, True) * 1000 + 999
    now_ms = int(time.time() * 1000)
    bar_ms = _BAR_MS.get(interval, 60_000)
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
            if s_ms <= t <= end_cursor and t + bar_ms <= now_ms:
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
        oi_map = fetch_oi_map(symbol, _ts(start_date) * 1000 - 3_600_000, _ts(end_date, True) * 1000 + 999, interval)
        oi_iv = OI_PERIODS.get(interval)
        merged = merge_oi(df, oi_map, tolerance=OI_PERIOD_SEC.get(oi_iv, 300))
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
