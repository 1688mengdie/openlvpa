from broker.yfinance.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

YfinanceWebSocketAdapter = make_ws_adapter("yfinance", fetch_quote)
