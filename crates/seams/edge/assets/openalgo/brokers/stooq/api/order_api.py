from broker.stooq.api.http_feed import make_order_api

globals().update(make_order_api("stooq", "Stooq Daily"))
