from broker.bybit.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

BybitWebSocketAdapter = make_ws_adapter("bybit", fetch_quote)
