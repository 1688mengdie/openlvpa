from broker.moex.api.http_feed import make_order_api

globals().update(make_order_api("moex", "MOEX Russia"))
