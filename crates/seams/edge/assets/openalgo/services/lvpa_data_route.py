import json


def _gm_auth_token():
    from broker.cngm.api.auth_api import _credentials
    token, account_id = _credentials()
    if not token:
        return None
    return json.dumps({"token": token, "account_id": account_id or ""})


def resolve_data_route(broker, symbol, exchange, auth_token):
    ex = str(exchange or "").upper()
    if ex in ("SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX"):
        try:
            from broker.cntqsdk.api import tq_session
            tk = tq_session.active_token()
        except Exception:
            tk = None
        if tk:
            return "cntqsdk", tk
        try:
            gm_token = _gm_auth_token()
        except Exception:
            gm_token = None
        if gm_token:
            return "cngm", gm_token
        return "cnhistory", auth_token or "cnhistory"
    if ex in ("SH", "SZ", "BJ") and broker not in ("cngm", "cntqsdk", "cnhistory", "cnquotes"):
        return "cnhistory", auth_token or "cnhistory"
    if ex in ("CRYPTO", "BINANCE"):
        if broker in ("binance", "okx", "bybit"):
            return broker, auth_token
        return "cnhistory", auth_token or "cnhistory"
    return broker, auth_token
