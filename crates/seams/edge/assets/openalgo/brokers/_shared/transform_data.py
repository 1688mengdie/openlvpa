def transform_data(data, token=None):
    return dict(data or {})


def transform_modify_order_data(data, token=None):
    return dict(data or {})


def map_order_type(pricetype):
    return str(pricetype or "MARKET").upper()


def map_variety(pricetype):
    return "NORMAL"
