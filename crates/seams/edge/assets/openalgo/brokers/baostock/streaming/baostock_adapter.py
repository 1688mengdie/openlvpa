from broker.baostock.api.data import fetch_quote
from broker.cnhistory.api.http_feed import make_ws_adapter

BaostockWebSocketAdapter = make_ws_adapter("baostock", fetch_quote)
