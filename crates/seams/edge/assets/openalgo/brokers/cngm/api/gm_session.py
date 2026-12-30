import atexit
import json
import os
import queue
import socket
import subprocess
import sys
import threading
from pathlib import Path


class GmSessionError(RuntimeError):
    def __init__(self, message, code=None):
        super().__init__(str(message))
        self.code = code


def _serv_addr():
    addr = (os.getenv("GM_SERV_ADDR") or "").strip() or "127.0.0.1:7001"
    return addr.replace("tcp://", "", 1)


def _is_conn_error(exc):
    if str(getattr(exc, "code", "") or "") == "1001":
        return True
    msg = str(exc).lower()
    return any(k in msg for k in ("bridge process exited", "serv_addr", "connection refused", "10061", "broken pipe", "无法连接到终端服务"))


def _check_serv_addr(addr):
    host, sep, port = addr.rpartition(":")
    if not sep:
        host, port = addr, "7001"
    try:
        with socket.create_connection((host.strip("[]"), int(port)), timeout=2.0):
            return True
    except (OSError, ValueError):
        raise GmSessionError(
            f"未检测到掘金终端服务（{addr}），请先启动掘金量化终端 goldminer3 并确认已登录，再点登录",
            1001,
        ) from None


class _Bridge:
    def __init__(self):
        self._lock = threading.RLock()
        self._proc = None
        self._queue = None
        self._token = None
        self._account_id = None
        self._serv_addr = None

    def _start(self):
        self._stop()
        cwd = str(Path(__file__).resolve().parents[3])
        self._proc = subprocess.Popen(
            [sys.executable, "-u", str(Path(__file__).with_name("gm_bridge.py"))],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            bufsize=1,
            text=True,
            encoding="utf-8",
            cwd=cwd,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        self._queue = queue.Queue()
        threading.Thread(target=self._read_loop, args=(self._proc, self._queue), daemon=True).start()

    @staticmethod
    def _read_loop(proc, q):
        try:
            for line in proc.stdout:
                q.put(line)
        except Exception:
            pass
        q.put(None)

    def _stop(self):
        proc = self._proc
        self._proc = None
        self._queue = None
        self._token = None
        self._account_id = None
        self._serv_addr = None
        if proc is None:
            return
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=2)
                except Exception:
                    proc.kill()
                    proc.wait(timeout=2)
        except Exception:
            pass
        for stream in (proc.stdin, proc.stdout):
            try:
                if stream is not None:
                    stream.close()
            except Exception:
                pass

    def _roundtrip(self, op, args, timeout):
        proc = self._proc
        if proc is None or proc.poll() is not None:
            raise RuntimeError("GM bridge process exited")
        try:
            proc.stdin.write(json.dumps({"op": op, "args": args}, ensure_ascii=False) + "\n")
            proc.stdin.flush()
            line = self._queue.get(timeout=timeout)
        except queue.Empty:
            raise TimeoutError(f"GM bridge timeout on {op}") from None
        if line is None:
            raise RuntimeError("GM bridge process exited")
        resp = json.loads(line)
        if not resp.get("ok"):
            raise GmSessionError(resp.get("error") or "GM call failed", resp.get("code"))
        return resp.get("result")

    def call(self, op, args, token, account_id, timeout):
        with self._lock:
            addr = _serv_addr()
            _check_serv_addr(addr)
            for attempt in (0, 1):
                try:
                    if self._proc is None or self._proc.poll() is not None:
                        self._start()
                    elif token != self._token or account_id != self._account_id or addr != self._serv_addr:
                        self._stop()
                        self._start()
                    if token != self._token or account_id != self._account_id or addr != self._serv_addr:
                        self._roundtrip(
                            "set_token",
                            {"token": token, "account_id": account_id, "serv_addr": addr},
                            min(timeout, 15),
                        )
                        self._token = token
                        self._account_id = account_id
                        self._serv_addr = addr
                    return self._roundtrip(op, args, timeout)
                except Exception as exc:
                    if isinstance(exc, GmSessionError) and not _is_conn_error(exc):
                        raise
                    self._stop()
                    if attempt == 1:
                        raise
        raise RuntimeError("GM bridge unavailable")

    def local_token(self):
        with self._lock:
            addr = _serv_addr()
            try:
                _check_serv_addr(addr)
                if self._proc is None or self._proc.poll() is not None:
                    self._start()
                return self._roundtrip("local_token", {"serv_addr": addr}, 15)
            except Exception:
                self._stop()
                return None

    def close(self):
        with self._lock:
            self._stop()


_bridge = _Bridge()
atexit.register(_bridge.close)


def local_token():
    return _bridge.local_token()


def call(op, args=None, token=None, account_id=None, timeout=30):
    if token is None:
        try:
            token, account_id = __import__("broker.cngm.api.auth_api", fromlist=["_credentials"])._credentials()
        except Exception as exc:
            raise GmSessionError(f"GM token unavailable: {exc}") from None
    return _bridge.call(op, args or {}, token, account_id, timeout)
