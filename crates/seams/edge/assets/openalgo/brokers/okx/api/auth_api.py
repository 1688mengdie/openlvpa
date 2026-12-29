from broker.cnhistory.api.http_feed import http_get


def authenticate_broker(code=None):
    try:
        payload = http_get("https://www.okx.com/api/v5/public/time").json()
        rows = payload.get("data") or []
        if str(payload.get("code")) != "0" or not rows or not rows[0].get("ts"):
            return None, f"OKX public time handshake failed: {payload.get('msg') or payload}"
        return f"okx-{rows[0]['ts']}", None
    except Exception as exc:
        return None, str(exc)
