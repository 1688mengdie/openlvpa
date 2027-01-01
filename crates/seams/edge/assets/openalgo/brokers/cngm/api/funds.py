from broker.cngm.api import gm_session
from broker.cngm.api.auth_api import parse_auth_token
from broker.cngm.api.contract_map import clean_float


def get_margin_data(auth_token):
    token, account_id = parse_auth_token(auth_token)
    if not token:
        raise RuntimeError("No GM token; please log in to CN GM")
    if not account_id:
        raise RuntimeError("No GM Account ID configured; pure market-data session has no funds account")
    cash = gm_session.call("get_cash", {"account_id": account_id}, token=token, account_id=account_id, timeout=30) or {}
    if not isinstance(cash, dict) or not cash:
        raise RuntimeError("GM returned empty account cash data")
    avail = cash.get("available", cash.get("balance", cash.get("nav")))
    if avail is None:
        raise RuntimeError(f"GM cash response has no available/balance field: {sorted(cash.keys())}")
    used_margin = cash.get("used_bail", cash.get("margin", cash.get("frozen", 0)))
    collateral = cash.get("collateral")
    unrealized = cash.get("fpnl", cash.get("unrealized_pnl"))
    realized = cash.get("realized_pnl", cash.get("close_profit"))
    if unrealized is None or realized is None:
        positions = gm_session.call("get_position", {"account_id": account_id}, token=token, account_id=account_id, timeout=30) or []
        if unrealized is None:
            unrealized = sum(clean_float(p.get("fpnl")) for p in positions if isinstance(p, dict))
        if realized is None:
            realized = sum(clean_float(p.get("realized_pnl")) for p in positions if isinstance(p, dict))
    return {
        "availablecash": f"{clean_float(avail):.2f}",
        "collateral": f"{clean_float(collateral):.2f}",
        "m2munrealized": f"{clean_float(unrealized):.2f}",
        "m2mrealized": f"{clean_float(realized):.2f}",
        "utiliseddebits": f"{clean_float(used_margin):.2f}",
    }
