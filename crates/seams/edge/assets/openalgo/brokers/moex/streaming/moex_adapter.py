from broker.moex.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

MoexWebSocketAdapter = make_ws_adapter("moex", fetch_quote)
