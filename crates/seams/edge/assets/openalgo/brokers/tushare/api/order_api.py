from broker.tushare.api.http_feed import make_order_api

globals().update(make_order_api("tushare", "Tushare Pro"))
