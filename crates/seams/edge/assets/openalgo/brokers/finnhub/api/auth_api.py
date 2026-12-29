from broker.finnhub.api.fh_client import get_token, http_json


def authenticate_broker(code=None):
    tok = get_token()
    if not tok:
        return None, "Please configure your Finnhub API Token in Broker Configuration"
    try:
        j = http_json("/quote", {"symbol": "AAPL", "token": tok})
        if float(j.get("c") or 0) <= 0:
            return None, "Finnhub quote verification returned no price for AAPL"
        return tok, None
    except Exception as exc:
        return None, str(exc)
