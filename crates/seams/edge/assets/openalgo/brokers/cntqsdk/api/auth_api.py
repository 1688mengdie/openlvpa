import os

from broker.cntqsdk.api.tq_session import close_session, open_session


def _credentials():
    api_key = (os.getenv("BROKER_API_KEY") or "").strip()
    api_secret = (os.getenv("BROKER_API_SECRET") or "").strip()
    if not api_key or not api_secret:
        from database.broker_keys_db import get_broker_keys
        keys = get_broker_keys("cntqsdk")
        if keys is not None:
            api_key = api_key or str(getattr(keys, "api_key", "") or "").strip()
            api_secret = api_secret or str(getattr(keys, "api_secret", "") or "").strip()
    return api_key, api_secret


def authenticate_broker(code=None):
    api_key, api_secret = _credentials()
    if not api_key or not api_secret:
        return None, "Save your TqSdk account (API Key) and password (API Secret) in Broker Configuration for TqSdk first."
    try:
        token = open_session(api_key, api_secret, timeout=20)
        return token, None
    except Exception as exc:
        return None, f"TqSdk authentication failed: {exc}"


def disconnect_broker(auth_token=None):
    if auth_token:
        close_session(auth_token)
    return True