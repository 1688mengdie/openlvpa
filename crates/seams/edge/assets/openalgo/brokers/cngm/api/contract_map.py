import math
import re

GM_EXCHANGES = ("SH", "SZ", "SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX")
FUT_EXCHANGES = ("SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX")
GM_PREFIX = {"SH": "SHSE", "SZ": "SZSE"}
OA_PREFIX = {"SHSE": "SH", "SZSE": "SZ"}
INTERVAL_MAP = {
    "1m": "60s", "2m": "120s", "3m": "180s", "5m": "300s", "10m": "600s",
    "15m": "900s", "30m": "1800s", "1h": "3600s", "2h": "7200s", "D": "1d",
}


def to_gm_symbol(symbol, exchange):
    ex = str(exchange or "").strip().upper()
    raw = str(symbol or "").strip()
    if "." in raw:
        head, tail = raw.split(".", 1)
        if head.upper() in GM_PREFIX.values() or head.upper() in GM_EXCHANGES:
            raw = tail
            ex = OA_PREFIX.get(head.upper(), head.upper())
    if ex not in GM_EXCHANGES:
        raise ValueError(f"Unsupported GM exchange: {exchange}")
    if ex in ("SH", "SZ"):
        if not re.fullmatch(r"\d{6}", raw):
            raise ValueError(f"Invalid A-share symbol: {symbol}")
        return f"{GM_PREFIX[ex]}.{raw}"
    cont = re.fullmatch(r"([A-Za-z]+)(0)", raw)
    if cont:
        return f"{ex}.{cont.group(1).upper()}0"
    m = re.fullmatch(r"([A-Za-z]+)(\d{3,6})", raw)
    if not m:
        raise ValueError(f"Invalid futures symbol: {symbol}")
    prod, digits = m.group(1).upper(), m.group(2)
    if ex == "CZCE":
        if len(digits) >= 4:
            digits = digits[-3:]
        return f"CZCE.{prod}{digits}"
    if len(digits) == 6:
        digits = digits[2:]
    elif len(digits) < 4:
        raise ValueError(f"Invalid futures contract month: {symbol}")
    code = prod + digits if ex == "CFFEX" else prod.lower() + digits
    return f"{ex}.{code}"


def from_gm_symbol(gm_symbol):
    text = str(gm_symbol or "").strip()
    if "." not in text:
        raise ValueError(f"Invalid GM symbol: {gm_symbol}")
    head, code = text.split(".", 1)
    return code, OA_PREFIX.get(head.upper(), head.upper())


def clean_float(value):
    try:
        f = float(value)
        return None if math.isnan(f) or math.isinf(f) else f
    except (TypeError, ValueError):
        return None


def position_summary(positions, gm_symbol):
    summary = {"long": 0, "short": 0, "long_today": 0, "short_today": 0}
    for p in positions or []:
        if str(p.get("symbol", "")) != gm_symbol:
            continue
        side = int(p.get("side", 0) or 0)
        vol = int(p.get("volume", 0) or 0)
        today = int(p.get("volume_today", 0) or 0)
        avail = int(p.get("available", vol) or 0)
        if side == 1:
            summary["long"] += avail
            summary["long_today"] += int(p.get("available_today", today) or 0)
        elif side == 2:
            summary["short"] += avail
            summary["short_today"] += int(p.get("available_today", today) or 0)
    return summary


def resolve_order_spec(data, positions=None):
    exchange = str(data.get("exchange", "")).strip().upper()
    gm_symbol = to_gm_symbol(data.get("symbol", ""), exchange)
    direction = str(data.get("action", "BUY")).strip().upper()
    if direction not in ("BUY", "SELL"):
        raise ValueError(f"Invalid order action: {direction}")
    quantity = int(float(data.get("quantity", 0) or 0))
    if quantity <= 0:
        raise ValueError("Order quantity must be positive")
    explicit = str(data.get("offset", "") or "").strip().upper()
    effects = {"OPEN": 1, "CLOSE": 2, "CLOSETODAY": 3}
    if explicit in effects:
        effect = effects[explicit]
    elif exchange not in FUT_EXCHANGES:
        effect = 1
    else:
        pos = position_summary(positions, gm_symbol)
        side_key = "long" if direction == "SELL" else "short"
        today_key = "long_today" if direction == "SELL" else "short_today"
        if pos[side_key] >= quantity and pos[side_key] > 0:
            effect = 3 if (exchange in ("SHFE", "INE") and pos[today_key] >= quantity) else 2
        else:
            effect = 1
    pricetype = str(data.get("pricetype", "MARKET")).strip().upper()
    price = float(data.get("price", 0) or 0)
    order_type = 1 if pricetype in ("LIMIT", "SL") else 2
    if order_type == 1 and price <= 0:
        raise ValueError("Limit order requires a positive price")
    return {
        "symbol": gm_symbol,
        "volume": quantity,
        "side": 1 if direction == "BUY" else 2,
        "order_type": order_type,
        "position_effect": effect,
        "price": price if order_type == 1 else 0.0,
    }
