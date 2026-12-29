from broker.finnhub.api.fh_client import get_token, http_json


def authenticate_broker(code=None):
    tok = get_token()
    if not tok:
        return None, "Please configure your Finnhub API Token in Broker Configuration"
    try:
        j = http_json("/stock/symbol", {"exchange": "US", "token": tok})
        if not isinstance(j, list) or not j:
            return None, "Finnhub symbol metadata request returned no instruments for this token"
        return tok, None
    except Exception as exc:
        return None, str(exc)
