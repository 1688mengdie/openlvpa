import pandas as pd
from datetime import datetime, timezone
from broker._shared.http_feed import align_oi, cached_history, merge_oi, persist_oi
from broker._shared.http_feed import COLUMNS, depth_from_quote, http_get, make_quote, multiquotes

TIMEFRAME_MAP = {"1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1H", "2h": "2H", "4h": "4H", "D": "1D", "W": "1W"}
timeframe_map = TIMEFRAME_MAP
BASE = "https://www.okx.com"


def inst_id(symbol):
    s = str(symbol).strip().upper().replace("-", "")
    if s.endswith("SWAP"):
        s = s[:-4]
    if s.endswith("USDFUT"):
        return s[:-6] + "-USDT-SWAP"
    if s.endswith("FUT"):
        s = s[:-3]
    for q in ("USDT", "USDC"):
        if s.endswith(q) and s != q:
            return s[:-len(q)] + "-" + q + "-SWAP"
    raise ValueError(f"Unsupported OKX linear swap symbol: {symbol}")


def _ms_date(d, end=False):
    from datetime import datetime
    dt = datetime.strptime(str(d)[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000) + (86399999 if end else 0)


OI_PERIODS = {"5m": "5m", "15m": "15m", "30m": "30m", "1h": "1H", "2h": "2H", "4h": "4H", "D": "1D"}


def fetch_oi_map(symbol, start_ms, end_ms, interval="5m"):
    period = OI_PERIODS.get("5m" if interval == "1m" else interval)
    if not period:
        return {}
    iid = inst_id(symbol)
    out = {}
    cursor_end = int(end_ms)
    for _ in range(10_000):
        payload = http_get(f"{BASE}/api/v5/rubik/stat/contracts/open-interest-history", {
            "instId": iid, "period": period, "after": cursor_end,
        }).json()
        if payload.get("code") != "0":
            raise ValueError(f"OKX open-interest-history error: {payload.get('msg')}")
        rows = payload.get("data") or []
        if not rows:
            break
        for r in rows:
            t = int(r[0])
            if int(start_ms) <= t <= int(end_ms) and len(r) > 2 and r[2] is not None:
                out[t // 1000] = float(r[2])
        oldest = min(int(r[0]) for r in rows)
        if oldest <= int(start_ms):
            break
        if oldest >= cursor_end:
            raise RuntimeError("OKX OI cursor did not advance")
        cursor_end = oldest - 1
    else:
        raise RuntimeError(f"OKX OI page limit exceeded for {iid}")
    return out


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    bar = TIMEFRAME_MAP.get(interval)
    if not bar:
        raise ValueError(f"Unsupported okx interval: {interval}")
    iid = inst_id(symbol)
    s_ms, e_ms = _ms_date(start_date), _ms_date(end_date, True)
    out = []
    after = e_ms + 1
    for _ in range(10_000):
        payload = http_get(f"{BASE}/api/v5/market/history-candles", {
            "instId": iid, "bar": bar, "limit": 300, "after": after,
        }).json()
        if payload.get("code") != "0":
            raise ValueError(f"OKX error {payload.get('code')}: {payload.get('msg')}")
        rows = payload.get("data") or []
        if not rows:
            break
        for r in rows:
            t = int(r[0])
            if s_ms <= t <= e_ms and (len(r) < 9 or str(r[8]) == "1"):
                out.append((t // 1000, float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5]), None))
        oldest = min(int(r[0]) for r in rows)
        if oldest <= s_ms:
            break
        if oldest - 1 >= after:
            raise RuntimeError("OKX candles cursor did not advance")
        after = oldest - 1
    else:
        raise RuntimeError(f"OKX candles page limit exceeded for {iid}")
    return pd.DataFrame(out, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    payload = http_get(f"{BASE}/api/v5/market/ticker", {"instId": inst_id(symbol)}).json()
    rows = payload.get("data") or []
    if payload.get("code") != "0" or not rows:
        raise ValueError(f"OKX ticker error: {payload.get('msg') or symbol}")
    r = rows[0]
    try:
        oi_payload = http_get(f"{BASE}/api/v5/public/open-interest", {"instType": "SWAP", "instId": inst_id(symbol)}).json()
        oi_rows = oi_payload.get("data") or []
        oi_val = float(oi_rows[0]["oiCcy"]) if oi_payload.get("code") == "0" and oi_rows and oi_rows[0].get("oiCcy") is not None else None
    except Exception:
        oi_val = None
    q = make_quote(r.get("last"), r.get("open24h"), r.get("high24h"), r.get("low24h"),
                   r.get("open24h"), r.get("vol24h"), None, r.get("bidPx"), r.get("askPx"))
    q["oi"] = oi_val
    return q


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        df = cached_history("okx_swap", symbol, exchange, interval, start_date, end_date,
                            lambda s, e: fetch_bars(symbol, exchange, interval, s, e))
        if df is None or df.empty:
            raise ValueError(f"No okx history data for {exchange}:{symbol}")
        oi_map = fetch_oi_map(symbol, _ms_date(start_date), _ms_date(end_date, True), interval)
        if interval == "1m":
            oi_map = align_oi(oi_map, df["timestamp"])
        merged = merge_oi(df, oi_map)
        persist_oi("okx_swap", symbol, exchange, interval, merged)
        return merged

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
