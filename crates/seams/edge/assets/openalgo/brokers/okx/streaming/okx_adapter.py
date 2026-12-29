from broker.okx.api.data import BrokerData, fetch_quote
from broker.okx.api.http_feed import make_ws_adapter

OkxWebSocketAdapter = make_ws_adapter("okx", fetch_quote, lambda s, e: BrokerData().get_depth(s, e))
