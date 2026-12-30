from broker.binance.api.data import BrokerData, fetch_quote
from broker.binance.api.http_feed import make_ws_adapter

BinanceWebSocketAdapter = make_ws_adapter("binance", fetch_quote, lambda s, e: BrokerData().get_depth(s, e))
