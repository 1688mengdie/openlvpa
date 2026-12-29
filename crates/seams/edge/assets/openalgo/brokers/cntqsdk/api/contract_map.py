import math
import re

TQ_EXCHANGES = ("SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE")
INTERVAL_SECONDS = {
    "1m": 60, "2m": 120, "3m": 180, "5m": 300, "10m": 600,
    "15m": 900, "20m": 1200, "30m": 1800, "1h": 3600, "2h": 7200,
    "D": 86400, "W": 604800,
}


CZCE_PRODS = {
    "AP", "CF", "CJ", "CY", "FG", "JR", "LR", "MA", "OI", "PF", "PK", "PM",
    "RI", "RM", "RS", "SA", "SF", "SM", "SR", "TA", "UR", "WH", "ZC", "PX", "PR", "SH", "PL",
}
_PROD_EXCHANGE = {p: "CZCE" for p in CZCE_PRODS}
for _p in ("CU", "AL", "ZN", "PB", "NI", "SN", "AU", "AG", "RB", "WR", "HC", "SS", "FU", "BU", "RU", "SP", "BR", "AO", "AD", "OP"):
    _PROD_EXCHANGE[_p] = "SHFE"
for _p in ("A", "B", "M", "Y", "P", "C", "CS", "JD", "LH", "RR", "J", "JM", "I", "FB", "BB", "LG", "PP", "L", "V", "EG", "EB", "PG"):
    _PROD_EXCHANGE[_p] = "DCE"
for _p in ("IF", "IH", "IC", "IM", "T", "TF", "TS", "TL"):
    _PROD_EXCHANGE[_p] = "CFFEX"
for _p in ("SC", "LU", "NR", "BC", "EC"):
    _PROD_EXCHANGE[_p] = "INE"
for _p in ("LC", "SI", "PS"):
    _PROD_EXCHANGE[_p] = "GFEX"


def _tq_prod_case(prod, ex):
    up = prod.upper()
    if ex == "CZCE":
        return up
    return up if ex == "CFFEX" else up.lower()


def to_tq_symbol(symbol, exchange=None):
    ex = str(exchange or "").strip().upper()
    raw = str(symbol or "").strip()
    if raw.startswith("KQ.m@"):
        body = raw[5:]
        if "." not in body:
            raise ValueError(f"Invalid TqSdk main symbol: {symbol}")
        mex, prod = body.split(".", 1)
        mex = mex.upper()
        if mex not in TQ_EXCHANGES:
            raise ValueError(f"Unsupported TqSdk futures exchange: {mex}")
        return f"KQ.m@{mex}.{_tq_prod_case(prod, mex)}"
    if "." in raw:
        head, tail = raw.split(".", 1)
        if head.upper() in TQ_EXCHANGES:
            ex, raw = head.upper(), tail
    prod_m = re.fullmatch(r"([A-Za-z]+)0", raw)
    if prod_m and not re.fullmatch(r"[A-Za-z]+\d{3,4}", raw):
        prod_up = prod_m.group(1).upper()
        ex = ex or _PROD_EXCHANGE.get(prod_up, "")
        if ex not in TQ_EXCHANGES:
            raise ValueError(f"Unsupported TqSdk futures exchange: {exchange}")
        return f"KQ.m@{ex}.{_tq_prod_case(prod_up, ex)}"
    if ex not in TQ_EXCHANGES:
        m0 = re.fullmatch(r"([A-Za-z]+)(\d{3,4})", raw)
        ex = _PROD_EXCHANGE.get(m0.group(1).upper(), "") if m0 else ""
    if ex not in TQ_EXCHANGES:
        raise ValueError(f"Unsupported TqSdk futures exchange: {exchange}")
    if ex == "CZCE":
        m = re.fullmatch(r"([A-Za-z]+)(\d{3,4})", raw)
        if not m:
            raise ValueError(f"Invalid CZCE futures symbol: {symbol}")
        prod, digits = m.group(1).upper(), m.group(2)
        if len(digits) == 4:
            digits = digits[-3:]
        return f"CZCE.{prod}{digits}"
    m = re.fullmatch(r"([A-Za-z]+)(\d+)", raw)
    if not m:
        raise ValueError(f"Invalid futures symbol: {symbol}")
    code = m.group(1).upper() + m.group(2) if ex == "CFFEX" else m.group(1).lower() + m.group(2)
    return f"{ex}.{code}"


def from_tq_symbol(tq_symbol):
    text = str(tq_symbol or "").strip()
    if text.startswith("KQ.m@"):
        body = text[5:]
        if "." not in body:
            raise ValueError(f"Invalid TqSdk main symbol: {tq_symbol}")
        ex, prod = body.split(".", 1)
        return f"{prod.upper()}0", ex.upper()
    if "." not in text:
        raise ValueError(f"Invalid TqSdk symbol: {tq_symbol}")
    ex, code = text.split(".", 1)
    ex = ex.upper()
    m = re.fullmatch(r"([A-Za-z]+)(\d+)", code)
    if not m or ex not in TQ_EXCHANGES:
        raise ValueError(f"Invalid TqSdk symbol: {tq_symbol}")
    prod, digits = m.group(1), m.group(2)
    local = (prod.upper() if ex in ("CZCE", "CFFEX") else prod.lower()) + digits
    return local, ex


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
