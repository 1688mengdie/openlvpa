from broker._shared.http_feed import make_order_api

globals().update(make_order_api("okx", "OKX Crypto"))
