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
    nav = cash.get("nav", cash.get("balance", avail))
    margin = cash.get("used_bail", cash.get("frozen", 0))
    return {
        "availablecash": str(round(clean_float(avail), 2)),
        "collateral": "0",
        "m2mcash": str(round(clean_float(margin), 2)),
        "netcash": str(round(clean_float(nav), 2)),
    }
