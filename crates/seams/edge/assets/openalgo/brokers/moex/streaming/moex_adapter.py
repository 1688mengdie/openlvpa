from broker.moex.api.data import BrokerData, fetch_quote
from broker.moex.api.http_feed import make_ws_adapter

MoexWebSocketAdapter = make_ws_adapter("moex", fetch_quote, lambda s, e: BrokerData().get_depth(s, e))
