from broker.okx.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

OkxWebSocketAdapter = make_ws_adapter("okx", fetch_quote)
