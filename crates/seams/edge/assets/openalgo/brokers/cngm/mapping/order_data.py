"""Order, position, holdings and trade data transformations for cngm."""


def _rows(payload):
    if isinstance(payload, dict):
        if payload.get("status") == "error":
            return []
        payload = payload.get("data", [])
    return [r for r in (payload or []) if isinstance(r, dict)]


def map_order_data(order_data):
    return _rows(order_data)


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
    return _rows(position_data)


def transform_positions_data(positions_data):
    return list(positions_data or [])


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


def calculate_portfolio_statistics(holdings_data):
    rows = holdings_data or []
    inv = sum(float(h.get("quantity", 0) or 0) * float(h.get("average_price", 0) or 0) for h in rows)
    cur = sum(float(h.get("quantity", 0) or 0) * (float(h.get("ltp", 0) or 0) or float(h.get("average_price", 0) or 0)) for h in rows)
    pnl = sum(float(h.get("pnl", 0) or 0) for h in rows)
    pct = (pnl / inv * 100.0) if inv > 0 else 0.0
    return {
        "totalholdingvalue": float(round(cur, 2)),
        "totalinvvalue": float(round(inv, 2)),
        "totalprofitandloss": float(round(pnl, 2)),
        "totalpnlpercentage": float(round(pct, 2)),
    }


def transform_holdings_data(holdings_data):
    out = []
    for h in holdings_data or []:
        qty = abs(int(float(h.get("quantity", 0) or 0)))
        avg = float(h.get("average_price", 0) or 0)
        ltp = float(h.get("ltp", 0) or 0) or avg
        pnl = float(h.get("pnl", 0) or 0)
        pct = float(h.get("pnlpercent", 0) or 0)
        out.append({
            "symbol": str(h.get("symbol") or ""),
            "exchange": str(h.get("exchange") or ""),
            "quantity": qty,
            "product": str(h.get("product") or "CNC"),
            "average_price": round(avg, 2),
            "ltp": round(ltp, 2),
            "pnl": round(pnl, 2),
            "pnlpercent": round(pct, 2),
            "value": float(round(qty * ltp, 2)),
        })
    return out


def map_trade_data(trade_data):
    return trade_data.get("data", []) if isinstance(trade_data, dict) else []


def transform_tradebook_data(tradebook_data):
    return list(tradebook_data or [])
