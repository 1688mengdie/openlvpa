from broker.pytdx.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

PytdxWebSocketAdapter = make_ws_adapter("pytdx", fetch_quote)
