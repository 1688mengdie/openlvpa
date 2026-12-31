from broker.cnhistory.api.cn_common import fetch_snapshots


def authenticate_broker(code=None):
    try:
        snap = fetch_snapshots([("000001", "SH")]).get(("000001", "SH"))
        if not snap or snap.get("ltp", 0) <= 0:
            return None, "cnhistory public market-data handshake returned no index quote"
            # Public-data placeholder for upstream non-null auth column; not an exchange credential and never used for API auth.
        return "public-no-auth", None
    except Exception as exc:
        return None, str(exc)
