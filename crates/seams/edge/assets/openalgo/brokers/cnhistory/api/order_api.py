from broker._shared.http_feed import make_order_api

_API = make_order_api("cnhistory", "CNHistory")

place_order_api = _API["place_order_api"]
place_smartorder_api = _API["place_smartorder_api"]
cancel_order = _API["cancel_order"]
modify_order = _API["modify_order"]
cancel_all_orders_api = _API["cancel_all_orders_api"]
close_all_positions = _API["close_all_positions"]
get_order_book = _API["get_order_book"]
get_positions = _API["get_positions"]
get_trade_book = _API["get_trade_book"]
get_holdings = _API["get_holdings"]
