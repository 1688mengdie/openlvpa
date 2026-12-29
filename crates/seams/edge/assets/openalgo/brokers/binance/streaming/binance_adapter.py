from broker.binance.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

BinanceWebSocketAdapter = make_ws_adapter("binance", fetch_quote)
