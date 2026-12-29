from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd
from broker.cnhistory.api.http_feed import COLUMNS, cached_history, depth_from_quote, make_quote, multiquotes
from broker.finnhub.api.fh_client import get_token, http_json

TIMEFRAME_MAP = {"D": "D", "5m": "5", "15m": "15", "30m": "30", "1h": "60"}
timeframe_map = TIMEFRAME_MAP
TZ_SH = ZoneInfo("Asia/Shanghai")


def _sym(s):
    return str(s).strip().upper().removesuffix(".US")


def _epoch(val, end=False):
    dt = datetime.strptime(str(val)[:10], "%Y-%m-%d")
    if end:
        dt = dt.replace(hour=23, minute=59, second=59)
    return int(dt.replace(tzinfo=TZ_SH).timestamp())


def fetch_bars(symbol, exchange, interval, start_date, end_date, auth_token=None):
    res = TIMEFRAME_MAP.get(interval)
    if not res:
        raise ValueError(f"Unsupported finnhub interval: {interval}")
    tok = get_token(auth_token)
    if not tok:
        raise ValueError("Finnhub API token is required")

    def load():
        j = http_json("/stock/candle", {"symbol": _sym(symbol), "resolution": res,
                                        "from": _epoch(start_date), "to": _epoch(end_date, True), "token": tok})
        if j.get("s") != "ok" or not j.get("t"):
            return pd.DataFrame(columns=COLUMNS)
        return pd.DataFrame([(int(t), float(o), float(h), float(l), float(c), float(v or 0), 0.0)
                             for t, o, h, l, c, v in zip(j["t"], j["o"], j["h"], j["l"], j["c"], j["v"])], columns=COLUMNS)

    return cached_history("finnhub", symbol, exchange, interval, start_date, end_date, lambda s, e: load())


def fetch_quote(symbol, exchange, auth_token=None):
    tok = get_token(auth_token)
    if not tok:
        raise ValueError("Finnhub API token is required")
    j = http_json("/quote", {"symbol": _sym(symbol), "token": tok})
    return make_quote(j.get("c"), j.get("o"), j.get("h"), j.get("l"), j.get("pc"))


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        return fetch_bars(symbol, exchange, interval, start_date, end_date, self.auth_token)

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange, self.auth_token)

    def get_multiquotes(self, symbols):
        return multiquotes(lambda s, e: fetch_quote(s, e, self.auth_token), symbols)

    def get_depth(self, symbol, exchange):
        return depth_from_quote(fetch_quote(symbol, exchange, self.auth_token), [], [])
