import csv
import io
from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd
from broker.cnhistory.api.http_feed import (
    COLUMNS, cached_history, depth_from_quote, http_get, make_quote, multiquotes,
)

TIMEFRAME_MAP = {"D": "d"}
timeframe_map = TIMEFRAME_MAP
UTC = ZoneInfo("UTC")


def stooq_ticker(symbol):
    s = str(symbol).strip().lower()
    if not s.endswith(".us"):
        s += ".us"
    return s


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    if interval != "D":
        raise ValueError(f"Stooq supports only daily interval D, got {interval}")
    params = {"s": stooq_ticker(symbol), "i": "d"}
    if str(start_date)[:10].replace("-", "").isdigit():
        params["d1"] = str(start_date)[:10].replace("-", "")
        params["d2"] = str(end_date)[:10].replace("-", "")
    text = http_get("https://stooq.com/q/d/l/", params=params).text
    stripped = text.lstrip()
    if not stripped.startswith("Date,"):
        raise ValueError(f"Stooq non-CSV response for {symbol}: {stripped[:80]!r}")
    rows = []
    for r in csv.DictReader(io.StringIO(text)):
        try:
            c = float(r["Close"])
            ts = int(datetime.strptime(r["Date"], "%Y-%m-%d").replace(tzinfo=UTC).timestamp())
            rows.append((ts, float(r["Open"]), float(r["High"]), float(r["Low"]), c, float(r.get("Volume") or 0), 0.0))
        except (KeyError, TypeError, ValueError):
            continue
    return pd.DataFrame(rows, columns=COLUMNS)


def fetch_quote(symbol, exchange):
    from datetime import timedelta
    end = datetime.now(UTC).date()
    df = cached_history("stooq", symbol, exchange.upper(), "D", (end - timedelta(days=30)).isoformat(), end.isoformat(),
                        lambda s, e: fetch_bars(symbol, exchange, "D", s, e))
    if df.empty:
        raise ValueError(f"Stooq returned no bars for {symbol}")
    last = df.iloc[-1]
    prev_close = float(df.iloc[-2]["close"]) if len(df) >= 2 else float(last["close"])
    return make_quote(last["close"], last["open"], last["high"], last["low"], prev_close, last["volume"])


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        if interval != "D":
            raise ValueError(f"Stooq supports only daily interval D, got {interval}")
        return cached_history("stooq", symbol, exchange, interval, start_date, end_date,
                              lambda s, e: fetch_bars(symbol, exchange, interval, s, e))

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        return depth_from_quote(fetch_quote(symbol, exchange), [], [])
