from broker.cnhistory.api.http_feed import make_order_api

globals().update(make_order_api("baostock", "BaoStock A-Shares"))
