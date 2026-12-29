import time
import uuid

from broker.cnhistory.api.http_feed import http_get


def authenticate_broker(code=None):
    try:
        r = http_get(
            "https://iss.moex.com/iss/engines/stock/markets/shares/boards/TQBR/securities.json",
            {"iss.only": "securities", "securities.columns": "SECID"},
        )
        j = r.json()
        rows = (j.get("securities") or {}).get("data") or []
        if not rows:
            return None, "MOEX ISS securities handshake returned no instruments"
        return f"moex-{int(time.time())}-{uuid.uuid4().hex[:12]}", None
    except Exception as exc:
        return None, str(exc)
