import json
import os

from broker.cngm.api import gm_session


def _credentials():
    api_key = (os.getenv("BROKER_API_KEY") or "").strip()
    api_secret = (os.getenv("BROKER_API_SECRET") or "").strip()
    account_id = None if api_secret in ("", "market-only") else api_secret
    return api_key, account_id


def parse_auth_token(auth_token):
    text = str(auth_token or "").strip()
    if text.startswith("{"):
        data = json.loads(text)
        acct = str(data.get("account_id") or "").strip()
        return str(data.get("token") or "").strip(), (None if acct in ("", "market-only") else acct)
    return text, _credentials()[1] if text else None


def authenticate_broker(code=None, *args, **kwargs):
    token, account_id = _credentials()
    if not token:
        return None, "Please enter GM Token as api_key in Broker Configuration for CN GM (Goldminer)"
    try:
        instruments = gm_session.call(
            "get_instruments", {"exchanges": "SHSE,SZSE", "df": False},
            token=token, account_id=account_id, timeout=30,
        ) or []
        if not instruments:
            return None, "GM get_instruments returned no contract metadata for this token"
        if account_id:
            gm_session.call("get_cash", {"account_id": account_id}, token=token, account_id=account_id, timeout=30)
        return json.dumps({"token": token, "account_id": account_id or ""}), None
    except Exception as exc:
        return None, getattr(exc, "message", None) or str(exc)


def disconnect_broker(auth_token=None):
    return True