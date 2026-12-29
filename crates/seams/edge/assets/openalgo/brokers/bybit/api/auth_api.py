from broker.cnhistory.api.http_feed import http_get


def authenticate_broker(code=None):
    try:
        payload = http_get("https://api.bybit.com/v5/market/time").json()
        ts = (payload.get("result") or {}).get("timeNano") or (payload.get("result") or {}).get("timeSecond")
        if payload.get("retCode") != 0 or not ts:
            return None, f"Bybit time handshake failed: {payload.get('retMsg') or payload}"
        return f"bybit-{ts}", None
    except Exception as exc:
        return None, str(exc)
