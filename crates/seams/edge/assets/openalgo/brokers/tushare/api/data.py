from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pandas as pd
from broker.cnhistory.api.http_feed import COLUMNS, cached_history, depth_from_quote, make_quote, multiquotes
from broker.tushare.api.ts_client import call, get_token, parse_ts, ts_code

TIMEFRAME_MAP = {"D": "daily", "5m": "5min", "15m": "15min", "30m": "30min", "1h": "60min"}
timeframe_map = TIMEFRAME_MAP
TZ_SH = ZoneInfo("Asia/Shanghai")


def fetch_bars(symbol, exchange, interval, start_date, end_date, auth_token=None):
    api_name = TIMEFRAME_MAP.get(interval)
    if not api_name:
        raise ValueError(f"Unsupported tushare interval: {interval}")
    params = {"ts_code": ts_code(symbol, exchange)}
    fields = "trade_date,open,high,low,close,vol"
    if api_name == "daily":
        params["start_date"] = str(start_date)[:10].replace("-", "")
        params["end_date"] = str(end_date)[:10].replace("-", "")
    else:
        fields = "trade_time,open,high,low,close,vol"
        params.update({"start_date": f"{str(start_date)[:10]} 09:30:00", "end_date": f"{str(end_date)[:10]} 15:00:00", "freq": api_name})
        api_name = "stk_mins"

    def load():
        items = call(api_name, params, fields, auth_token=auth_token)
        rows = [(parse_ts(it.get("trade_date") or it.get("trade_time")), float(it["open"]), float(it["high"]), float(it["low"]), float(it["close"]), float(it.get("vol") or 0), 0.0) for it in items]
        return pd.DataFrame(rows, columns=COLUMNS)

    return cached_history("tushare", symbol, exchange, interval, start_date, end_date, lambda s, e: load())


def fetch_quote(symbol, exchange, auth_token=None):
    end = datetime.now(TZ_SH).date()
    df = cached_history("tushare", symbol, exchange, "D", (end - timedelta(days=20)).isoformat(), end.isoformat(),
                        lambda s, e: fetch_bars(symbol, exchange, "D", s, e, auth_token))
    if df.empty:
        raise ValueError(f"Tushare returned no daily bars for {symbol}")
    last = df.iloc[-1]
    prev = float(df.iloc[-2]["close"]) if len(df) >= 2 else float(last["close"])
    return make_quote(last["close"], last["open"], last["high"], last["low"], prev, last["volume"])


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
