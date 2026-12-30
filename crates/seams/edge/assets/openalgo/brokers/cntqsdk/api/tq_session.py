import logging
import math
import os
import sys
import threading
import time
import uuid
from pathlib import Path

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
_WATCHED = set()
logger = logging.getLogger(__name__)


class Session:
    def __init__(self, api, mode):
        self.api = api
        self.mode = mode
        self.lock = threading.RLock()
        self.last_used = time.time()
        self.daemon_started = False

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


def watch(symbol, exchange):
    _WATCHED.add((str(symbol or "").strip(), str(exchange or "").strip().upper()))


def active_token():
    with _LOCK:
        return max(_SESSIONS, key=lambda k: _SESSIONS[k].last_used) if _SESSIONS else None


def _sample_loop(sess, token):
    from broker._shared import delta_est
    from broker._shared.symbol_map import to_tq_symbol as _to_tq

    def _tick():
        sess.api.wait_update(deadline=time.time() + 1.0)
        snaps = []
        for s, e in list(_WATCHED):
            if not s or not e:
                continue
            try:
                q = sess.api.get_quote(_to_tq(s, e))
            except Exception:
                continue
            snaps.append((s, e, {
                "ltp": getattr(q, "last_price", None),
                "bid": getattr(q, "bid_price1", None),
                "ask": getattr(q, "ask_price1", None),
                "volume": getattr(q, "volume", None),
            }))
        return snaps

    while True:
        with _LOCK:
            if _SESSIONS.get(token) is not sess:
                return
        try:
            snaps = sess.call(_tick)
            delta_est.record_tq_quotes(snaps)
        except Exception as exc:
            logger.warning("tqsdk quote sample loop error: %s", exc)
            time.sleep(2)


def _start_sampler(sess, token):
    if getattr(sess, "daemon_started", False):
        return
    sess.daemon_started = True
    threading.Thread(target=_sample_loop, args=(sess, token), daemon=True, name=f"tq-sample-{token[-6:]}").start()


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
            sess = Session(api, mode)
            _SESSIONS[token] = sess
            _start_sampler(sess, token)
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
