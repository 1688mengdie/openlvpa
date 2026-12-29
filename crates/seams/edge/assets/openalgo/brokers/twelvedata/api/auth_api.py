from broker.twelvedata.api.td_client import get_token, http_json


def authenticate_broker(code=None):
    tok = get_token()
    if not tok:
        return None, "Please configure your Twelve Data API Key in Broker Configuration"
    try:
        j = http_json("/time_series", {"symbol": "AAPL", "interval": "1day", "outputsize": 5, "apikey": tok})
        if j.get("status") != "ok" or not j.get("values"):
            return None, j.get("message") or "Twelve Data verification returned no bars"
        return tok, None
    except Exception as exc:
        return None, str(exc)
