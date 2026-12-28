import math
import os
import sys
import threading
import time
import uuid
from pathlib import Path

from utils.constants import VALID_EXCHANGES

for ex in ("SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE"):
    if ex not in VALID_EXCHANGES:
        VALID_EXCHANGES.append(ex)

TQDEPS = Path(__file__).resolve().parents[3] / "tqdeps"
if TQDEPS.is_dir() and str(TQDEPS) not in sys.path:
    sys.path.append(str(TQDEPS))

_IMPORT_ERROR = None
try:
    from tqsdk import TqAccount, TqApi, TqAuth, TqKq
except Exception as exc:
    TqAccount = TqApi = TqAuth = TqKq = None
    _IMPORT_ERROR = exc

_LOCK = threading.RLock()
_SESSIONS = {}


class Session:
    def __init__(self, api, mode):
        self.api = api
        self.mode = mode
        self.lock = threading.RLock()
        self.last_used = time.time()

    def call(self, fn, *args, **kwargs):
        with self.lock:
            self.last_used = time.time()
            return fn(*args, **kwargs)

    def pump(self, seconds=0.2):
        deadline = time.time() + seconds
        with self.lock:
            self.last_used = time.time()
            while time.time() < deadline:
                self.api.wait_update(deadline=min(deadline, time.time() + 0.1))


def import_tqsdk():
    if _IMPORT_ERROR is not None:
        raise RuntimeError(f"TqSdk is not available: {_IMPORT_ERROR}")
    return TqAccount, TqApi, TqAuth, TqKq


def get_session(auth_token):
    if not auth_token:
        return None
    with _LOCK:
        return _SESSIONS.get(auth_token)


def require_session(auth_token):
    session = get_session(auth_token)
    if session is None:
        raise ValueError("TqSdk session is not authenticated; log in to CN TqSdk first")
    return session


def open_session(username, password, timeout=20):
    TqAccountCls, TqApiCls, TqAuthCls, TqKqCls = import_tqsdk()
    broker_id = os.environ.get("TQ_BROKER_ID", "").strip()
    account_id = os.environ.get("TQ_ACCOUNT_ID", "").strip()
    account_password = os.environ.get("TQ_ACCOUNT_PASSWORD", "").strip()
    if broker_id and account_id and account_password:
        account = TqAccountCls(broker_id, account_id, account_password)
        mode = f"TqAccount live ({broker_id}/{account_id})"
    else:
        account = TqKqCls()
        mode = "TqKq simulation"
    api = None
    try:
        api = TqApiCls(account=account, auth=TqAuthCls(username, password), disable_print=True)
        deadline = time.time() + timeout
        with _LOCK:
            while time.time() < deadline:
                api.wait_update(deadline=min(deadline, time.time() + 0.5))
                acc = api.get_account()
                if not math.isnan(float(acc.balance)):
                    break
            else:
                raise TimeoutError("TqSdk connection or account data timed out (check TqAuth credentials and network)")
            token = f"tqsdk-{uuid.uuid4().hex}"
            _SESSIONS[token] = Session(api, mode)
            return token
    except Exception:
        if api is not None:
            try:
                api.close()
            except Exception:
                pass
        raise


def close_session(auth_token):
    with _LOCK:
        session = _SESSIONS.pop(auth_token, None)
    if session is not None:
        with session.lock:
            session.api.close()
