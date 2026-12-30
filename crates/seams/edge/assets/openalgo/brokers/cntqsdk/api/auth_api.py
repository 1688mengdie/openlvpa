import os

from broker.cntqsdk.api.tq_session import close_session, open_session


def _credentials():
    return (os.getenv("BROKER_API_KEY") or "").strip(), (os.getenv("BROKER_API_SECRET") or "").strip()


def authenticate_broker(code=None):
    api_key, api_secret = _credentials()
    if not api_key or not api_secret:
        return None, "Please configure TqAuth credentials in Broker Configuration for CN TqSdk (api_key = Tq username, api_secret = Tq password)"
    try:
        token = open_session(api_key, api_secret, timeout=20)
        return token, None
    except Exception as exc:
        return None, f"TqSdk authentication failed: {exc}"


def disconnect_broker(auth_token=None):
    if auth_token:
        close_session(auth_token)
    return True