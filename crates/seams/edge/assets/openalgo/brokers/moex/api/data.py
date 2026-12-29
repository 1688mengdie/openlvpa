from broker.moex.api.http_feed import cached_history, depth_from_quote, make_quote, multiquotes
from broker.moex.api.mx_client import TIMEFRAME_MAP, block_rows, board_json, candles_df

timeframe_map = TIMEFRAME_MAP


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    return cached_history("moex", symbol, exchange, interval, start_date, end_date,
                          lambda s, e: candles_df(symbol, interval, s, e))


def fetch_quote(symbol, exchange):
    sym = str(symbol).upper()
    j = board_json(f"/securities/{sym}.json", {"iss.only": "marketdata,securities"}, symbol=sym)
    rows = block_rows(j, "marketdata")
    if not rows:
        raise ValueError(f"MOEX returned no marketdata for {symbol}")
    r = rows[0]
    sec = (block_rows(j, "securities") or [{}])[0]
    ltp = float(r.get("LAST") or sec.get("PREVPRICE") or 0)
    prev_close = float(sec.get("PREVPRICE") or r.get("LCLOSE") or ltp)
    return make_quote(ltp, r.get("OPEN") or ltp, r.get("HIGH") or ltp, r.get("LOW") or ltp, prev_close,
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
        j = board_json(f"/securities/{str(symbol).upper()}/orderbook.json", {"iss.only": "orderbook", "depth": 5}, symbol=symbol)
        rows = block_rows(j, "orderbook")
        bids = sorted((r for r in rows if str(r.get("BUYSELL")) == "B"), key=lambda r: float(r.get("PRICE") or 0), reverse=True)
        asks = sorted((r for r in rows if str(r.get("BUYSELL")) == "S"), key=lambda r: float(r.get("PRICE") or 0))
        b_list = [{"price": float(r["PRICE"]), "quantity": float(r.get("QUANTITY") or 0)} for r in bids[:5] if r.get("PRICE")]
        a_list = [{"price": float(r["PRICE"]), "quantity": float(r.get("QUANTITY") or 0)} for r in asks[:5] if r.get("PRICE")]
        return depth_from_quote(q, b_list, a_list)
