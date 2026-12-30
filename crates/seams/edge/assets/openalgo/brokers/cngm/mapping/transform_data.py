from broker._shared.transform_data import map_order_type, map_variety, transform_data, transform_modify_order_data

def map_product_type(product):
    return str(product or "MIS").upper()

def reverse_map_product_type(product):
    return str(product or "MIS").upper()
