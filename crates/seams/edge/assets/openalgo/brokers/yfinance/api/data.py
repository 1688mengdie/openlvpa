from broker.cnhistory.api.http_feed import (
    COLUMNS, TIMEFRAME_MAP as _BASE, depth_from_quote, http_get, make_quote, multiquotes,
)
from datetime import datetime
import pandas as pd

TIMEFRAME_MAP = {"1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1h", "D": "1d"}
timeframe_map = TIMEFRAME_MAP

US_LIST = [
    "AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "GOOG", "META", "AVGO", "ORCL",
    "AMD", "NFLX", "CRM", "ADBE", "INTC", "QCOM", "CSCO", "TXN", "IBM", "UBER",
    "SHOP", "BA", "JPM", "BAC", "GS", "MS", "V", "MA", "PYPL", "DIS",
    "KO", "PEP", "WMT", "COST", "MCD", "NKE", "SBUX", "HD", "LOW", "PG",
    "JNJ", "UNH", "PFE", "MRK", "ABBV", "LLY", "TMO", "XOM", "CVX", "CAT",
    "SPY", "QQQ", "DIA", "IWM", "ARKK", "SMH", "XLK", "XLF", "GLD", "SLV",
]
HK_LIST = [
    "00700", "09988", "00388", "00941", "01810", "03690", "09618", "01024", "02015", "09888",
    "09999", "02331", "01211", "02269", "06186", "00883", "01398", "03988", "00939", "02318",
    "00005", "00011", "00016", "00027", "01928",
]


def yf_ticker(symbol, exchange):
    s = str(symbol).strip().upper()
    if s.endswith(".HK"):
        s = s[:-3]
    if exchange.upper() == "HK":
        digits = s.lstrip("0") or "0"
        return f"{digits.zfill(4)}.HK"
    return s


def _chart(ticker, params):
    last_exc = None
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        try:
            data = http_get(f"https://{host}/v8/finance/chart/{ticker}", params=params).json()
            chart = data.get("chart") or {}
            if chart.get("error"):
                raise ValueError(f"Yahoo chart error: {chart['error']}")
            result = chart.get("result") or []
            if not result:
                raise ValueError(f"Yahoo returned no chart result for {ticker}")
            return result[0]
        except Exception as exc:
            last_exc = exc
    raise last_exc


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    yf_iv = TIMEFRAME_MAP.get(interval)
    if not yf_iv:
        raise ValueError(f"Unsupported yfinance interval: {interval}")
    s_ts = int(datetime.strptime(str(start_date)[:10], "%Y-%m-%d").timestamp())
    e_ts = int(datetime.strptime(str(end_date)[:10], "%Y-%m-%d").timestamp()) + 86399
    res = _chart(yf_ticker(symbol, exchange), {"interval": yf_iv, "period1": s_ts, "period2": e_ts, "includePrePost": "false"})
    ts = res.get("timestamp") or []
    q = ((res.get("indicators") or {}).get("quote") or [{}])[0]
    rows = []
    for i, t in enumerate(ts):
        c = (q.get("close") or [None] * len(ts))[i]
        if c is None:
            continue
        o = (q.get("open") or [])[i] or c
        h = (q.get("high") or [])[i] or c
        l = (q.get("low") or [])[i] or c
        v = (q.get("volume") or [])[i] or 0
        rows.append((int(t), float(o), float(h), float(l), float(c), float(v), 0.0))
    return pd.DataFrame(rows, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    res = _chart(yf_ticker(symbol, exchange), {"interval": "1d", "range": "5d"})
    m = res.get("meta") or {}
    ts = res.get("timestamp") or []
    q = ((res.get("indicators") or {}).get("quote") or [{}])[0]
    prev_close = m.get("chartPreviousClose", m.get("previousClose", 0))
    if len(q.get("close") or []) >= 2:
        prev_close = q["close"][-2] or prev_close
    return make_quote(
        m.get("regularMarketPrice") or (q.get("close") or [0])[-1],
        m.get("regularMarketOpen") or 0, m.get("regularMarketDayHigh") or 0,
        m.get("regularMarketDayLow") or 0, prev_close, m.get("regularMarketVolume") or 0,
        0, m.get("bid") or 0, m.get("ask") or 0, m.get("bidSize") or 0, m.get("askSize") or 0,
    )


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        from broker.cnhistory.api.http_feed import cached_history
        return cached_history("yfinance", symbol, exchange, interval, start_date, end_date,
                              lambda s, e: fetch_bars(symbol, exchange, interval, s, e))

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        return depth_from_quote(fetch_quote(symbol, exchange))
