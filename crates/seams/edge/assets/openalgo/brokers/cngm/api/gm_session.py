import atexit
import json
import os
import queue
import subprocess
import sys
import threading
from pathlib import Path


class GmSessionError(RuntimeError):
    def __init__(self, message, code=None):
        super().__init__(str(message))
        self.code = code


class _Bridge:
    def __init__(self):
        self._lock = threading.RLock()
        self._proc = None
        self._queue = None
        self._token = None
        self._account_id = None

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
        self._token = None
        self._account_id = None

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
        if proc is not None and proc.poll() is None:
            try:
                proc.stdin.write('{"op":"_exit"}\n')
                proc.stdin.flush()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                    proc.wait(timeout=3)
                except Exception:
                    pass
        self._token = None
        self._account_id = None

    def _roundtrip(self, op, args, timeout):
        proc = self._proc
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
            for attempt in (0, 1):
                if self._proc is None or self._proc.poll() is not None:
                    self._start()
                try:
                    if token != self._token or account_id != self._account_id:
                        self._roundtrip("set_token", {"token": token, "account_id": account_id}, timeout)
                        self._token = token
                        self._account_id = account_id
                    return self._roundtrip(op, args, timeout)
                except (TimeoutError, BrokenPipeError, OSError, RuntimeError) as exc:
                    if isinstance(exc, GmSessionError):
                        raise
                    if attempt == 1:
                        raise
                    self._start()
        raise RuntimeError("GM bridge unavailable")

    def close(self):
        with self._lock:
            self._stop()


_bridge = _Bridge()
atexit.register(_bridge.close)


def call(op, args=None, token=None, account_id=None, timeout=30):
    if token is None:
        try:
            token, account_id = __import__("broker.cngm.api.auth_api", fromlist=["_credentials"])._credentials()
        except Exception as exc:
            raise GmSessionError(f"GM token unavailable: {exc}") from None
    return _bridge.call(op, args or {}, token, account_id, timeout)
