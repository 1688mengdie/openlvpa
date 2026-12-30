from broker.twelvedata.api.http_feed import make_order_api

globals().update(make_order_api("twelvedata", "Twelve Data"))
