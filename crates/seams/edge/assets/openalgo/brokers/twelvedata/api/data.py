from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd
from broker.twelvedata.api.http_feed import COLUMNS, cached_history, depth_from_quote, make_quote, multiquotes
from broker.twelvedata.api.td_client import get_token, http_json

TIMEFRAME_MAP = {"D": "1day", "1m": "1min", "5m": "5min", "15m": "15min", "30m": "30min", "1h": "1h"}
timeframe_map = TIMEFRAME_MAP
TZ_US = ZoneInfo("America/New_York")


def _sym(s):
    return str(s).strip().upper().removesuffix(".US")


def _ts(s):
    s = str(s).strip()
    fmt = "%Y-%m-%d" if len(s) <= 10 else "%Y-%m-%d %H:%M:%S"
    return int(datetime.strptime(s[:10] if len(s) <= 10 else s[:19], fmt).replace(tzinfo=TZ_US).timestamp())


def fetch_bars(symbol, exchange, interval, start_date, end_date, auth_token=None):
    iv = TIMEFRAME_MAP.get(interval)
    if not iv:
        raise ValueError(f"Unsupported twelvedata interval: {interval}")
    tok = get_token(auth_token)
    if not tok:
        raise ValueError("Twelve Data API key is required")

    def load():
        j = http_json("/time_series", {"symbol": _sym(symbol), "interval": iv,
                                       "start_date": str(start_date)[:19], "end_date": str(end_date)[:19],
                                       "outputsize": 5000, "apikey": tok})
        rows = [(_ts(v["datetime"]), float(v["open"]), float(v["high"]), float(v["low"]), float(v["close"]), float(v.get("volume") or 0), 0.0)
                for v in (j.get("values") or [])]
        return pd.DataFrame(rows, columns=COLUMNS)

    return cached_history("twelvedata", symbol, exchange, interval, start_date, end_date, lambda s, e: load())


def fetch_quote(symbol, exchange, auth_token=None):
    tok = get_token(auth_token)
    if not tok:
        raise ValueError("Twelve Data API key is required")
    j = http_json("/quote", {"symbol": _sym(symbol), "apikey": tok})
    return make_quote(j.get("price") or j.get("close"), j.get("open"), j.get("high"), j.get("low"),
                      j.get("previous_close"), j.get("volume"))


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
