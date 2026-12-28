from broker.finnhub.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

FinnhubWebSocketAdapter = make_ws_adapter("finnhub", fetch_quote)
