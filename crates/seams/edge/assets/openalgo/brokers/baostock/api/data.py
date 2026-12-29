from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd
from broker.cnhistory.api.http_feed import (
    COLUMNS, cached_history, depth_from_quote, make_quote, multiquotes,
)
from broker.baostock.api.bs_session import query

TIMEFRAME_MAP = {"5m": "5", "15m": "15", "30m": "30", "1h": "60", "D": "d"}
timeframe_map = TIMEFRAME_MAP
TZ_SH = ZoneInfo("Asia/Shanghai")


def bs_code(symbol, exchange):
    s = str(symbol).strip().lower()
    if "." in s and len(s) >= 8:
        return s
    return f"{'sh' if exchange.upper() == 'SH' else 'sz'}.{s}"


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    freq = TIMEFRAME_MAP.get(interval)
    if not freq:
        raise ValueError(f"Unsupported baostock interval: {interval}")
    import baostock as bs
    fields = "date,open,high,low,close,volume" if freq == "d" else "date,time,open,high,low,close,volume"
    raw = query(bs.query_history_k_data_plus, code=bs_code(symbol, exchange), fields=fields,
                start_date=str(start_date)[:10], end_date=str(end_date)[:10], frequency=freq, adjustflag="3")
    rows = []
    for r in raw:
        try:
            ts_str = r[0] if freq == "d" else r[1][:14]
            fmt = "%Y-%m-%d" if freq == "d" else "%Y%m%d%H%M%S"
            ts = int(datetime.strptime(ts_str, fmt).replace(tzinfo=TZ_SH).timestamp())
            if freq == "d":
                o, h, l, c, v = float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5] or 0)
            else:
                o, h, l, c, v = float(r[2]), float(r[3]), float(r[4]), float(r[5]), float(r[6] or 0)
            rows.append((ts, o, h, l, c, v, 0.0))
        except (ValueError, IndexError):
            continue
    return pd.DataFrame(rows, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    from datetime import timedelta
    end = datetime.now(TZ_SH).date()
    df = cached_history("baostock", symbol, exchange.upper(), "D", (end - timedelta(days=20)).isoformat(), end.isoformat(),
                        lambda s, e: fetch_bars(symbol, exchange, "D", s, e))
    if df.empty:
        raise ValueError(f"BaoStock returned no daily bars for {symbol}")
    last = df.iloc[-1]
    prev_close = float(df.iloc[-2]["close"]) if len(df) >= 2 else float(last["close"])
    return make_quote(last["close"], last["open"], last["high"], last["low"], prev_close, last["volume"])


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        return cached_history("baostock", symbol, exchange, interval, start_date, end_date,
                              lambda s, e: fetch_bars(symbol, exchange, interval, s, e))

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        return depth_from_quote(fetch_quote(symbol, exchange), [], [])
