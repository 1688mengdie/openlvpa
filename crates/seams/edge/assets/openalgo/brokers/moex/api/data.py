from broker.cnhistory.api.http_feed import cached_history, depth_from_quote, make_quote, multiquotes
from broker.moex.api.mx_client import block_rows, candles_df, http_json

TIMEFRAME_MAP = {"1m": 1, "5m": 10, "10m": 10, "15m": 10, "30m": 60, "1h": 60, "D": 24}
timeframe_map = TIMEFRAME_MAP


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    return cached_history("moex", symbol, exchange, interval, start_date, end_date,
                          lambda s, e: candles_df(symbol, interval, s, e))


def fetch_quote(symbol, exchange):
    j = http_json(f"/securities/{str(symbol).upper()}.json", {"iss.only": "marketdata"})
    rows = block_rows(j, "marketdata")
    if not rows:
        raise ValueError(f"MOEX returned no marketdata for {symbol}")
    r = rows[0]
    ltp = float(r.get("LAST") or 0)
    return make_quote(ltp, r.get("OPEN") or ltp, r.get("HIGH") or ltp, r.get("LOW") or ltp, ltp,
                      r.get("VOLTODAY") or 0, bid=r.get("BID") or 0, ask=r.get("OFFER") or 0)


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        return fetch_bars(symbol, exchange, interval, start_date, end_date)

    def get_quotes(self, symbol, exchange):
        return fetch_quote(symbol, exchange)

    def get_multiquotes(self, symbols):
        return multiquotes(fetch_quote, symbols)

    def get_depth(self, symbol, exchange):
        q = fetch_quote(symbol, exchange)
        return depth_from_quote(q, [{"price": q["bid"], "quantity": q["bid_qty"], "orders": 0}],
                                [{"price": q["ask"], "quantity": q["ask_qty"], "orders": 0}])
