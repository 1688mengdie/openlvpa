import re

from broker._shared.cn_common import FUT_PRODUCT_EXCHANGE

TQ_EXCHANGES = ("SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE")

INTERVAL_SECONDS = {
    "1m": 60, "2m": 120, "3m": 180, "5m": 300, "10m": 600,
    "15m": 900, "20m": 1200, "30m": 1800, "1h": 3600, "2h": 7200,
    "D": 86400, "W": 604800,
}

CZCE_PRODS = {p for p, e in FUT_PRODUCT_EXCHANGE.items() if e == "CZCE"}
_PROD_EXCHANGE = dict(FUT_PRODUCT_EXCHANGE)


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
