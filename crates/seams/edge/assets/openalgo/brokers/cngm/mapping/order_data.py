from broker._shared.order_data import calculate_order_statistics, calculate_portfolio_statistics, map_trade_data, transform_holdings_data, transform_order_data, transform_positions_data, transform_tradebook_data

def _rows(payload):
    if isinstance(payload, dict):
        if payload.get("status") == "error":
            return []
        payload = payload.get("data", [])
    return [r for r in (payload or []) if isinstance(r, dict)]

def map_order_data(order_data):
    return _rows(order_data)

def map_position_data(position_data):
    return _rows(position_data)

def map_portfolio_data(portfolio_data):
    if isinstance(portfolio_data, dict):
        if portfolio_data.get("status") == "error":
            return []
        portfolio_data = _rows(portfolio_data)
    rows = []
    for item in portfolio_data or []:
        if not isinstance(item, dict):
            continue
        row = dict(item)
        qty = abs(int(float(row.get("quantity", row.get("qty", 0)) or 0)))
        avg = float(row.get("average_price", 0) or 0)
        ltp = float(row.get("ltp", 0) or 0) or avg
        row["quantity"] = qty
        row["average_price"] = float(avg)
        row["ltp"] = float(ltp)
        row["pnl"] = float(row.get("pnl") or 0) if row.get("pnl") is not None else round((ltp - avg) * qty, 2)
        row["pnlpercent"] = float(row.get("pnlpercent") or 0) if row.get("pnlpercent") is not None else (round((ltp - avg) / avg * 100.0, 2) if avg > 0 else 0.0)
        row["value"] = float(round(qty * ltp, 2))
        rows.append(row)
    return rows
