def transform_data(data, token=None):
    return dict(data or {}), token


def transform_modify_order_data(data, token=None):
    return dict(data or {}), token


def map_order_type(pricetype):
    return str(pricetype or "MARKET").upper()


def map_product_type(product):
    return str(product or "").upper()


def map_variety(pricetype):
    return "NORMAL"


def reverse_map_product_type(product):
    return str(product or "").upper()
