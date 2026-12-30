from broker.twelvedata.api.td_client import get_token, http_json


def authenticate_broker(code=None):
    tok = get_token()
    if not tok:
        return None, "Please configure your Twelve Data API Key in Broker Configuration"
    try:
        j = http_json("/stocks", {"mic_code": "XNYS", "apikey": tok})
        if not j.get("data"):
            return None, "Twelve Data /stocks metadata request returned no instruments for this key"
        return tok, None
    except Exception as exc:
        return None, str(exc)
