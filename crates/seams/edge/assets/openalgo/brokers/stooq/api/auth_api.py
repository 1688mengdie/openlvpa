import time
import uuid

from broker.cnhistory.api.http_feed import http_get


def authenticate_broker(code=None):
    try:
        r = http_get("https://stooq.com/q/l/", {"s": "^spx", "i": "d"})
        if "Close" not in r.text:
            return None, "Stooq public feed handshake returned unexpected payload"
        return f"stooq-{int(time.time())}-{uuid.uuid4().hex[:12]}", None
    except Exception as exc:
        return None, str(exc)
