def map_order_data(order_data):
    return order_data.get("data", []) if isinstance(order_data, dict) else []


def calculate_order_statistics(order_data):
    rows = order_data or []
    return {
        "total_buy_orders": sum(1 for o in rows if str(o.get("action", "")).upper() == "BUY"),
        "total_sell_orders": sum(1 for o in rows if str(o.get("action", "")).upper() == "SELL"),
        "total_completed_orders": sum(1 for o in rows if str(o.get("status", "")).lower() in ("complete", "completed")),
        "total_open_orders": sum(1 for o in rows if str(o.get("status", "")).lower() == "open"),
        "total_rejected_orders": sum(1 for o in rows if str(o.get("status", "")).lower() == "rejected"),
    }


def transform_order_data(orders):
    return list(orders or [])


def map_position_data(position_data):
    return position_data.get("data", []) if isinstance(position_data, dict) else []


def transform_positions_data(positions_data):
    return list(positions_data or [])


def map_portfolio_data(portfolio_data):
    return portfolio_data.get("data", []) if isinstance(portfolio_data, dict) else []


def calculate_portfolio_statistics(holdings_data):
    rows = holdings_data or []
    return {
        "total_investment_value": sum(float(h.get("investment_value", 0) or 0) for h in rows),
        "total_current_value": sum(float(h.get("current_value", 0) or 0) for h in rows),
        "total_pnl": sum(float(h.get("pnl", 0) or 0) for h in rows),
        "total_holdings": len(rows),
    }


def transform_holdings_data(holdings_data):
    return list(holdings_data or [])


def map_trade_data(trade_data):
    return trade_data.get("data", []) if isinstance(trade_data, dict) else []


def transform_tradebook_data(tradebook_data):
    return list(tradebook_data or [])
