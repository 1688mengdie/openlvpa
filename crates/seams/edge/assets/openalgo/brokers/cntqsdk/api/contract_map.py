import math
import re

TQ_EXCHANGES = ("SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE")
INTERVAL_SECONDS = {
    "1m": 60, "2m": 120, "3m": 180, "5m": 300, "10m": 600,
    "15m": 900, "20m": 1200, "30m": 1800, "1h": 3600, "2h": 7200,
    "D": 86400, "W": 604800,
}


def to_tq_symbol(symbol, exchange):
    ex = str(exchange or "").strip().upper()
    raw = str(symbol or "").strip()
    if "." in raw:
        head, tail = raw.split(".", 1)
        if head.upper() in TQ_EXCHANGES:
            ex, raw = head.upper(), tail
    if ex not in TQ_EXCHANGES:
        raise ValueError(f"Unsupported TqSdk futures exchange: {exchange}")
    if ex == "CZCE":
        m = re.fullmatch(r"([A-Za-z]+)(\d{3,4})", raw)
        if not m:
            raise ValueError(f"Invalid CZCE futures symbol: {symbol}")
        prod, digits = m.group(1).upper(), m.group(2)
        if len(digits) == 4:
            digits = digits[1:]
        return f"CZCE.{prod}{digits}"
    m = re.fullmatch(r"([A-Za-z]+)(\d+)", raw)
    if not m:
        raise ValueError(f"Invalid futures symbol: {symbol}")
    code = m.group(1).upper() + m.group(2) if ex == "CFFEX" else m.group(1).lower() + m.group(2)
    return f"{ex}.{code}"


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
        return 0.0 if math.isnan(f) or math.isinf(f) else f
    except (TypeError, ValueError):
        return 0.0
