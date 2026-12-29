import time

from broker.yfinance.api.data import _chart


def authenticate_broker(code=None):
    try:
        res = _chart("%5EGSPC", {"interval": "1d", "range": "5d"})
        ts = (res.get("meta") or {}).get("regularMarketTime") or int(time.time())
        return f"yfinance-{ts}", None
    except Exception as exc:
        return None, str(exc)
