import math

from broker._shared.symbol_map import (
    INTERVAL_SECONDS,
    TQ_EXCHANGES,
    from_tq_symbol,
    to_tq_symbol,
)

def position_summary(pos):
    if pos is None:
        return {"long": 0, "short": 0, "long_today": 0, "short_today": 0}
    return {
        "long": int(getattr(pos, "pos_long", 0) or 0),
        "short": int(getattr(pos, "pos_short", 0) or 0),
        "long_today": int(getattr(pos, "pos_long_today", 0) or 0),
        "short_today": int(getattr(pos, "pos_short_today", 0) or 0),
    }

def resolve_order_spec(data, position=None):
    exchange = str(data.get("exchange", "")).strip().upper()
    symbol = str(data.get("symbol", "")).strip()
    direction = str(data.get("action", "BUY")).strip().upper()
    if direction not in ("BUY", "SELL"):
        raise ValueError(f"Invalid order action: {direction}")
    quantity = int(float(data.get("quantity", 0)))
    if quantity <= 0:
        raise ValueError("Order quantity must be positive")
    explicit = str(data.get("offset", "") or "").strip().upper()
    pos = position or {}
    long_qty = int(pos.get("long", 0) or 0)
    short_qty = int(pos.get("short", 0) or 0)
    long_today = int(pos.get("long_today", 0) or 0)
    short_today = int(pos.get("short_today", 0) or 0)
    if explicit in ("OPEN", "CLOSE", "CLOSETODAY"):
        offset = explicit
    else:
        closable = long_qty if direction == "SELL" else short_qty
        closable_today = long_today if direction == "SELL" else short_today
        if closable >= quantity and closable > 0:
            offset = "CLOSETODAY" if (exchange in ("SHFE", "INE") and closable_today >= quantity) else "CLOSE"
        else:
            offset = "OPEN"
    pricetype = str(data.get("pricetype", "MARKET")).strip().upper()
    price = float(data.get("price", 0) or 0)
    limit_price = price if pricetype in ("LIMIT", "SL") and price > 0 else None
    if pricetype in ("LIMIT", "SL") and limit_price is None:
        raise ValueError("Limit order requires a positive price")
    if exchange == "CFFEX" and limit_price is None:
        limit_price = "BEST"
    return {
        "symbol": to_tq_symbol(symbol, exchange),
        "direction": direction,
        "offset": offset,
        "volume": quantity,
        "limit_price": limit_price,
    }

def clean_float(value):
    try:
        f = float(value)
        return None if math.isnan(f) or math.isinf(f) else f
    except (TypeError, ValueError):
        return None
