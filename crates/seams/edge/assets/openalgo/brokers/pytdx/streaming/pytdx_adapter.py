from broker.pytdx.api.data import BrokerData, fetch_quote
from broker.pytdx.api.http_feed import make_ws_adapter

PytdxWebSocketAdapter = make_ws_adapter("pytdx", fetch_quote, lambda s, e: BrokerData().get_depth(s, e))
