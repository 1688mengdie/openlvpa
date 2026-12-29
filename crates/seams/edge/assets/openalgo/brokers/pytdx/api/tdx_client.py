import json
import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

DEPS_DIR = Path(__file__).resolve().parents[3] / "tdxdeps"
if DEPS_DIR.is_dir() and str(DEPS_DIR) not in sys.path:
    sys.path.insert(0, str(DEPS_DIR))

CACHE_FILE = Path(__file__).resolve().parents[3] / "db" / "pytdx_server.json"
_LOCK = threading.RLock()
_CLIENT = None
_ADDR = None


def _candidates():
    from pytdx.config.hosts import hq_hosts
    extra = [("115.238.56.198", 7709), ("115.238.90.165", 7709), ("180.153.18.170", 7709)]
    items = extra + [(h[1], int(h[2])) for h in hq_hosts if len(h) >= 3]
    seen, out = set(), []
    for c in items:
        if c not in seen:
            seen.add(c)
            out.append(c)
    return out


def _probe(addr):
    from pytdx.hq import TdxHq_API
    api = TdxHq_API()
    try:
        api.connect(addr[0], addr[1], time_out=1.5)
        if api.get_security_count(1):
            return addr
    except Exception:
        pass
    finally:
        try:
            api.disconnect()
        except Exception:
            pass
    return None


def _connect_addr(addr):
    from pytdx.hq import TdxHq_API
    api = TdxHq_API()
    api.connect(addr[0], addr[1], time_out=2.5)
    return api


def _configured_addr(value=None):
    raw = str(value if value is not None else (os.getenv("BROKER_API_KEY") or "")).strip()
    if ":" not in raw:
        return None
    host, _, port = raw.rpartition(":")
    host = host.strip()
    if not host or not port.strip().isdigit():
        return None
    port = int(port.strip())
    return (host, port) if 1 <= port <= 65535 else None


def _pick_server(preferred=None):
    fixed = _configured_addr(preferred) or _configured_addr()
    if fixed:
        if _probe(fixed):
            return fixed, _connect_addr(fixed)
        raise RuntimeError(f"TongDaXin server {fixed[0]}:{fixed[1]} is unreachable")
    cached = None
    try:
        d = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        cached = (str(d["ip"]), int(d["port"]))
    except Exception:
        pass
    if cached and _probe(cached):
        return cached, _connect_addr(cached)
    cands = [c for c in _candidates()[:80] if c != cached]
    pool = ThreadPoolExecutor(max_workers=24)
    futures = {pool.submit(_probe, c): c for c in cands}
    try:
        for fut in as_completed(futures, timeout=8):
            try:
                found = fut.result()
            except Exception:
                found = None
            if found:
                for f in futures:
                    f.cancel()
                CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
                CACHE_FILE.write_text(json.dumps({"ip": found[0], "port": found[1]}), encoding="utf-8")
                pool.shutdown(wait=False, cancel_futures=True)
                return found, _connect_addr(found)
    except TimeoutError:
        pass
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
    raise RuntimeError("No reachable TongDaXin public market-data server from hq_hosts (tested 80 candidates)")


def _get_client(preferred=None):
    global _CLIENT, _ADDR
    fixed = _configured_addr(preferred) or _configured_addr()
    if fixed and fixed != _ADDR and _CLIENT is not None:
        try:
            _CLIENT.disconnect()
        except Exception:
            pass
        _CLIENT, _ADDR = None, None
    if _CLIENT is None or _ADDR is None:
        _ADDR, _CLIENT = _pick_server(preferred)
    return _CLIENT


def server_address():
    return _ADDR


def call(fn, code=None):
    global _CLIENT, _ADDR
    with _LOCK:
        for attempt in range(2):
            try:
                api = _get_client(code)
                return fn(api)
            except Exception:
                try:
                    if _CLIENT is not None:
                        _CLIENT.disconnect()
                except Exception:
                    pass
                _CLIENT, _ADDR = None, None
                if attempt == 1:
                    raise
