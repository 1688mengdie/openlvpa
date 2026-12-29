from types import SimpleNamespace

_MESSAGE = "cnquotes is a public market-data broker without counter trading; order operations are not supported"


def _unsupported_order(data, auth):
    return SimpleNamespace(status=400), {"status": "error", "message": _MESSAGE}, None


def _unsupported_pair(*args):
    return {"status": "error", "message": _MESSAGE}, 400


def place_order_api(data, auth):
    return _unsupported_order(data, auth)


def place_smartorder_api(data, auth):
    return _unsupported_order(data, auth)


cancel_order = _unsupported_pair
modify_order = _unsupported_pair


def cancel_all_orders_api(order_data, auth_token):
    orders = (order_data or {}).get("orders", []) if isinstance(order_data, dict) else []
    return [], [{"orderid": o.get("orderid"), "message": _MESSAGE} for o in orders]


def close_all_positions(api_key, auth_token):
    return {"status": "error", "message": _MESSAGE}, 400


def _unsupported_book(auth_token):
    return {"status": "error", "message": _MESSAGE}


get_order_book = _unsupported_book
get_positions = _unsupported_book
get_trade_book = _unsupported_book


def get_holdings(auth_token):
    return {"status": "error", "message": _MESSAGE}
