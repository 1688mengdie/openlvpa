import uuid

from broker.baostock.api.bs_session import ensure_login


def authenticate_broker(code=None):
    try:
        ensure_login()
        return f"baostock-{uuid.uuid4().hex}", None
    except Exception as exc:
        return None, str(exc)
