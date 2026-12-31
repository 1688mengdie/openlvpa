from broker._shared.http_feed import http_get


def authenticate_broker(code=None):
    try:
        server_time = http_get("https://api.binance.com/api/v3/time").json().get("serverTime")
        if not server_time:
            return None, "Binance /api/v3/time returned no serverTime"
    # Public-data placeholder for upstream non-null auth column; not an exchange credential and never used for API auth.
        return "public-no-auth", None
    except Exception as exc:
        return None, str(exc)
