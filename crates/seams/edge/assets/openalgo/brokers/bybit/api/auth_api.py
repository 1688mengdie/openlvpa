from broker._shared.http_feed import http_get


def authenticate_broker(code=None):
    try:
        payload = http_get("https://api.bybit.com/v5/market/time").json()
        ts = (payload.get("result") or {}).get("timeNano") or (payload.get("result") or {}).get("timeSecond")
        if payload.get("retCode") != 0 or not ts:
            return None, f"Bybit time handshake failed: {payload.get('retMsg') or payload}"
    # Public-data placeholder for upstream non-null auth column; not an exchange credential and never used for API auth.
        return "public-no-auth", None
    except Exception as exc:
        return None, str(exc)
