from broker.bybit.api.data import BrokerData, fetch_quote
from broker.bybit.api.http_feed import make_ws_adapter

BybitWebSocketAdapter = make_ws_adapter("bybit", fetch_quote, lambda s, e: BrokerData().get_depth(s, e))
