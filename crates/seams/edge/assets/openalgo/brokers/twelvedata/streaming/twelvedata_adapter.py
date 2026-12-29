from broker.twelvedata.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

TwelvedataWebSocketAdapter = make_ws_adapter("twelvedata", fetch_quote)
