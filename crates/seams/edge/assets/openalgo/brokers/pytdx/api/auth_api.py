import uuid

from broker.pytdx.api.tdx_client import call, server_address


def authenticate_broker(code=None):
    try:
        count = int(call(lambda api: api.get_security_count(1), code) or 0)
        addr = server_address()
        if count <= 0 or not addr:
            return None, "TongDaXin market-data handshake returned no security count"
        return f"pytdx-{addr[0]}:{addr[1]}-{uuid.uuid4().hex}", None
    except Exception as exc:
        return None, str(exc)
