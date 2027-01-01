from broker.cngm.api import gm_session
from broker.cngm.api.auth_api import parse_auth_token


def _num(value):
    try:
        f = float(value)
        return None if f != f or f in (float("inf"), float("-inf")) else f
    except (TypeError, ValueError):
        return None


def _fmt(value):
    return None if value is None else f"{value:.2f}"


def _sum_field(positions, key):
    vals = [_num(p.get(key)) for p in positions if isinstance(p, dict)]
    vals = [v for v in vals if v is not None]
    return sum(vals) if vals else None


def get_margin_data(auth_token):
    token, account_id = parse_auth_token(auth_token)
    if not token:
        raise RuntimeError("No GM token; please log in to CN GM")
    if not account_id:
        raise RuntimeError("No GM Account ID configured; pure market-data session has no funds account")
    cash = gm_session.call("get_cash", {"account_id": account_id}, token=token, account_id=account_id, timeout=30) or {}
    if not isinstance(cash, dict) or not cash:
        raise RuntimeError("GM returned empty account cash data")
    avail = _num(cash.get("available"))
    if avail is None:
        avail = _num(cash.get("balance", cash.get("nav")))
    if avail is None:
        raise RuntimeError(f"GM cash response has no available/balance field: {sorted(cash.keys())}")
    used_margin = None
    for key in ("used_bail", "margin", "frozen"):
        used_margin = _num(cash.get(key))
        if used_margin is not None:
            break
    collateral = _num(cash.get("collateral"))
    unrealized = _num(cash.get("fpnl", cash.get("unrealized_pnl")))
    realized = _num(cash.get("realized_pnl", cash.get("close_profit")))
    if collateral is None or unrealized is None or realized is None:
        positions = gm_session.call("get_position", {"account_id": account_id}, token=token, account_id=account_id, timeout=30) or []
        if unrealized is None:
            unrealized = _sum_field(positions, "fpnl")
        if realized is None:
            realized = _sum_field(positions, "realized_pnl")
    return {
        "availablecash": _fmt(avail),
        "collateral": _fmt(collateral),
        "m2munrealized": _fmt(unrealized),
        "m2mrealized": _fmt(realized),
        "utiliseddebits": _fmt(used_margin),
    }
