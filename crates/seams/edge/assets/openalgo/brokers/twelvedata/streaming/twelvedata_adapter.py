from broker.twelvedata.api.data import fetch_quote
from broker.twelvedata.api.http_feed import make_ws_adapter

TwelvedataWebSocketAdapter = make_ws_adapter("twelvedata", fetch_quote)
