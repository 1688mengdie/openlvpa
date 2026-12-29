import sys
import threading
from pathlib import Path

DEPS_DIR = Path(__file__).resolve().parents[3] / "bsdeps"
if DEPS_DIR.is_dir() and str(DEPS_DIR) not in sys.path:
    sys.path.insert(0, str(DEPS_DIR))

_LOCK = threading.RLock()
_LOGGED_IN = False


def _login():
    global _LOGGED_IN
    import baostock as bs
    lg = bs.login()
    if lg.error_code != "0":
        _LOGGED_IN = False
        raise RuntimeError(f"BaoStock login failed: {lg.error_code} {lg.error_msg}")
    _LOGGED_IN = True


def ensure_login():
    with _LOCK:
        if not _LOGGED_IN:
            _login()
        return True


def query(query_fn, **kwargs):
    global _LOGGED_IN
    with _LOCK:
        import baostock as bs
        if not _LOGGED_IN:
            _login()
        rs = query_fn(**kwargs)
        if rs.error_code != "0":
            try:
                bs.logout()
            except Exception:
                pass
            _login()
            rs = query_fn(**kwargs)
        if rs.error_code != "0":
            raise RuntimeError(f"BaoStock query failed: {rs.error_code} {rs.error_msg}")
        rows = []
        while rs.next():
            rows.append(rs.get_row_data())
        return rows
