import json
import os

from broker.cngm.api import gm_session


def _credentials():
    api_key = (os.getenv("BROKER_API_KEY") or "").strip()
    api_secret = (os.getenv("BROKER_API_SECRET") or "").strip()
    if not api_key or not api_secret:
        try:
            from database.broker_keys_db import get_broker_keys
            keys = get_broker_keys("cngm")
            if keys is not None:
                api_key = api_key or str(getattr(keys, "api_key", "") or "").strip()
                api_secret = api_secret or str(getattr(keys, "api_secret", "") or "").strip()
        except Exception:
            pass
    if not api_key:
        api_key = str(gm_session.local_token() or "").strip()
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
        return None, "请输入 GM Token（api_key）或启动并登录本机掘金终端后重试"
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