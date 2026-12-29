import ctypes
import hashlib
import http.client
import http.server
import json
import mimetypes
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request
from ctypes import wintypes
from pathlib import Path

_CREATE_NO_WINDOW = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0

os.environ["PYTHONUTF8"] = "1"
runtime_dir = Path(__file__).resolve().parent
app_dir = runtime_dir / "app"
py_exe = runtime_dir / "python" / "python.exe"
runtime_file = runtime_dir / "openalgo-runtime.json"
job_name = "Local\\OpenLVPA.OpenAlgo." + hashlib.sha256(
    str(runtime_dir.resolve()).lower().encode("utf-8")
).hexdigest()[:16]
PROXY_PORT = 18741
CUSTOM_BROKERS = ("cnhistory", "cnquotes", "cntqsdk", "cngm", "yfinance", "okx", "binance", "bybit", "stooq", "baostock", "pytdx", "tushare", "finnhub", "twelvedata", "moex")

JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000
JobObjectExtendedLimitInformation = 9


class IO_COUNTERS(ctypes.Structure):
    _fields_ = [
        ("ReadOperationCount", ctypes.c_ulonglong),
        ("WriteOperationCount", ctypes.c_ulonglong),
        ("OtherOperationCount", ctypes.c_ulonglong),
        ("ReadTransferCount", ctypes.c_ulonglong),
        ("WriteTransferCount", ctypes.c_ulonglong),
        ("OtherTransferCount", ctypes.c_ulonglong),
    ]


class JOBOBJECT_BASIC_LIMIT_INFORMATION(ctypes.Structure):
    _fields_ = [
        ("PerProcessUserTimeLimit", ctypes.c_longlong),
        ("PerJobUserTimeLimit", ctypes.c_longlong),
        ("LimitFlags", wintypes.DWORD),
        ("MinimumWorkingSetSize", ctypes.c_size_t),
        ("MaximumWorkingSetSize", ctypes.c_size_t),
        ("ActiveProcessLimit", wintypes.DWORD),
        ("Affinity", ctypes.c_size_t),
        ("PriorityClass", wintypes.DWORD),
        ("SchedulingClass", wintypes.DWORD),
    ]


class JOBOBJECT_EXTENDED_LIMIT_INFORMATION(ctypes.Structure):
    _fields_ = [
        ("BasicLimitInformation", JOBOBJECT_BASIC_LIMIT_INFORMATION),
        ("IoInfo", IO_COUNTERS),
        ("ProcessMemoryLimit", ctypes.c_size_t),
        ("JobMemoryLimit", ctypes.c_size_t),
        ("PeakProcessMemoryUsed", ctypes.c_size_t),
        ("PeakJobMemoryUsed", ctypes.c_size_t),
    ]


k32 = ctypes.WinDLL("kernel32", use_last_error=True)
k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
k32.CreateJobObjectW.restype = ctypes.c_void_p
k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
k32.OpenProcess.restype = ctypes.c_void_p
k32.GetCurrentProcess.restype = ctypes.c_void_p
k32.AssignProcessToJobObject.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
k32.SetInformationJobObject.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
k32.TerminateJobObject.argtypes = [ctypes.c_void_p, wintypes.UINT]
k32.CloseHandle.argtypes = [ctypes.c_void_p]
k32.WaitForMultipleObjects.argtypes = [wintypes.DWORD, ctypes.POINTER(ctypes.c_void_p), wintypes.BOOL, wintypes.DWORD]
k32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
k32.CreateMutexW.restype = ctypes.c_void_p
k32.WaitForSingleObject.argtypes = [ctypes.c_void_p, wintypes.DWORD]
k32.WaitForSingleObject.restype = wintypes.DWORD
k32.ReleaseMutex.argtypes = [ctypes.c_void_p]


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def keys_ready(text):
    keys = {}
    for line in text.splitlines():
        s = line.strip()
        if s and not s.startswith("#") and "=" in s:
            k, v = s.split("=", 1)
            v = v.strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in ("'", '"'):
                v = v[1:-1]
            keys[k.strip()] = v
    names = ("APP_KEY", "API_KEY_PEPPER", "FERNET_SALT")
    return all(keys.get(k) and "PLACEHOLDER" not in keys[k] for k in names)


def write_env(port):
    data_dir = runtime_dir / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    target_db = data_dir / "openalgo.db"
    env_mirror = data_dir / ".env"
    env_file = app_dir / ".env"
    if not env_file.exists():
        if (
            env_mirror.is_file()
            and target_db.is_file()
            and keys_ready(env_mirror.read_text(encoding="utf-8", errors="replace"))
        ):
            shutil.copyfile(env_mirror, env_file)
        else:
            shutil.copyfile(app_dir / ".sample.env", env_file)
    old_db = app_dir / "db" / "openalgo.db"
    if not target_db.exists() and old_db.is_file():
        shutil.copyfile(old_db, target_db)
        for suffix in ("-wal", "-shm"):
            side = Path(str(old_db) + suffix)
            if side.is_file():
                try:
                    shutil.copyfile(side, Path(str(target_db) + suffix))
                except OSError:
                    pass
    text = env_file.read_text(encoding="utf-8", errors="replace")
    origin = f"http://127.0.0.1:{port}"
    for key, value in (
        ("FLASK_PORT", str(port)),
        ("HOST_SERVER", origin),
        ("OPENALGO_HOST", origin),
        ("CORS_ALLOWED_ORIGINS", origin),
    ):
        line = f"{key}='{value}'"
        text, count = re.subn(rf"(?m)^[ \t]*(?:export[ \t]+)?{key}[ \t]*=.*$", line, text)
        if count == 0:
            text = text.rstrip("\r\n") + "\n" + line + "\n"
    m = re.search(r"(?m)^[ \t]*(?:export[ \t]+)?REDIRECT_URL[ \t]*=[ \t]*['\"]?([^'\"\n]*)", text)
    raw = m.group(1).strip() if m else ""
    suffix = re.match(r"^[a-z]+://[^/]+(.*)$", raw, re.I)
    path = suffix.group(1) if suffix else (raw if raw.startswith("/") else "/<broker>/callback")
    line = f"REDIRECT_URL='{origin}{path}'"
    text, count = re.subn(r"(?m)^[ \t]*(?:export[ \t]+)?REDIRECT_URL[ \t]*=.*$", line, text)
    if count == 0:
        text = text.rstrip("\r\n") + "\n" + line + "\n"
    text = re.sub(r"(?m)^[ \t]*(?:export[ \t]+)?MCP_LOOPBACK_URL[ \t]*=[^\r\n]*(?:\r?\n|$)", "", text)
    db_line = f"DATABASE_URL = 'sqlite:///{target_db.as_posix()}'"
    text, count = re.subn(r"(?m)^[ \t]*DATABASE_URL[ \t]*=.*$", db_line, text)
    if count == 0:
        text = text.rstrip("\r\n") + "\n" + db_line + "\n"
    text = merge_brokers_env(text)
    env_file.write_text(text, encoding="utf-8", newline="\n")
    if env_mirror.is_file():
        merged_mirror = merge_brokers_env(env_mirror.read_text(encoding="utf-8", errors="replace"))
        env_mirror.write_text(merged_mirror, encoding="utf-8", newline="\n")
    os.environ["VALID_BROKERS"] = read_env_key(text, "VALID_BROKERS")


def read_env_key(text, key):
    m = re.search(rf"(?m)^[ \t]*(?:export[ \t]+)?{key}[ \t]*=[ \t]*['\"]?([^'\"\n]*)", text)
    return m.group(1).strip() if m else ""


def merge_brokers_env(text):
    brokers = [b.strip().lower() for b in read_env_key(text, "VALID_BROKERS").split(",") if b.strip()]
    for name in CUSTOM_BROKERS:
        if name not in brokers:
            brokers.append(name)
    line = f"VALID_BROKERS = '{','.join(brokers)}'"
    pattern = r"(?m)^[ \t]*(?:export[ \t]+)?VALID_BROKERS[ \t]*=.*$"
    if re.search(pattern, text):
        return re.sub(pattern, lambda _: line, text)
    return text.rstrip("\r\n") + "\n" + line + "\n"


def mirror_env():
    data_dir = runtime_dir / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    env_mirror = data_dir / ".env"
    for _ in range(3):
        text = (app_dir / ".env").read_text(encoding="utf-8", errors="replace")
        if keys_ready(text):
            mirror_tmp = data_dir / ".env.tmp"
            mirror_tmp.write_text(text, encoding="utf-8", newline="\n")
            os.replace(mirror_tmp, env_mirror)
            return
        time.sleep(0.5)


def healthy(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/health/status", timeout=1) as resp:
            return resp.status == 200
    except Exception:
        return False


def write_runtime(payload):
    tmp = runtime_file.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload), encoding="utf-8")
    os.replace(tmp, runtime_file)


HOP_BY_HOP = frozenset(
    (
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
        "proxy-connection",
    )
)


def make_proxy_handler(backend_port):
    class ProxyHandler(http.server.BaseHTTPRequestHandler):
        server_version = "OpenAlgoProxy"
        protocol_version = "HTTP/1.1"

        def log_message(self, format, *args):
            pass

        def send_body_response(self, status, content_type, body, extra=()):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            for key, value in extra:
                self.send_header(key, value)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def serve_static(self, raw_path):
            candidates = []
            if raw_path.startswith("/__miniapp__/"):
                candidates.append(raw_path[len("/__miniapp__/"):])
            if raw_path.startswith("/chunks/") or raw_path.startswith("/assets/"):
                candidates.append(raw_path.lstrip("/"))
            if not candidates:
                return False
            root = (app_dir / "frontend" / "miniapp-dist").resolve()
            for rel in candidates:
                if not rel:
                    continue
                target = (root / rel.lstrip("/")).resolve()
                if not str(target).startswith(str(root) + os.sep) or not target.is_file():
                    continue
                suffix = target.suffix.lower()
                if suffix in (".js", ".mjs"):
                    content_type = "application/javascript; charset=utf-8"
                elif suffix == ".css":
                    content_type = "text/css; charset=utf-8"
                elif suffix == ".json":
                    content_type = "application/json; charset=utf-8"
                elif suffix == ".wasm":
                    content_type = "application/wasm"
                else:
                    content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
                self.send_body_response(200, content_type, target.read_bytes(), (("Cache-Control", "no-cache"),))
                return True
            return False

        def proxy_to_backend(self):
            hop = set(HOP_BY_HOP)
            conn_tokens = self.headers.get("Connection", "")
            for token in conn_tokens.split(","):
                if token.strip():
                    hop.add(token.strip().lower())
            length = self.headers.get("Content-Length")
            body = self.rfile.read(int(length)) if length else None
            fwd_headers = {}
            for key, value in self.headers.items():
                lower = key.lower()
                if lower in hop or lower in ("host", "origin", "accept-encoding"):
                    continue
                fwd_headers[key] = value
            fwd_headers["Host"] = f"127.0.0.1:{backend_port}"
            fwd_headers["Accept-Encoding"] = "identity"
            fwd_headers["Connection"] = "close"
            conn = http.client.HTTPConnection("127.0.0.1", backend_port, timeout=300)
            try:
                conn.request(self.command, self.path, body=body, headers=fwd_headers)
                resp = conn.getresponse()
                self.send_response(resp.status)
                for key, value in resp.getheaders():
                    lower = key.lower()
                    if lower in hop or lower in ("content-length", "transfer-encoding"):
                        continue
                    self.send_header(key, value)
                self.send_header("Connection", "close")
                self.end_headers()
                self.close_connection = True
                if self.command != "HEAD":
                    while True:
                        chunk = resp.read1(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass
            finally:
                conn.close()

        def handle_request(self):
            path = urllib.parse.urlsplit(self.path).path
            raw_path = urllib.parse.unquote(path)
            if path == "/__openalgo_proxy_health":
                body = b'{"ok":true,"service":"openalgo-proxy"}'
                self.send_body_response(200, "application/json; charset=utf-8", body)
                return
            if self.serve_static(raw_path):
                return
            if (
                self.command == "GET"
                and raw_path != "/api"
                and not raw_path.startswith("/api/")
                and not raw_path.startswith("/auth")
                and (self.headers.get("Sec-Fetch-Dest") == "document" or "text/html" in self.headers.get("Accept", ""))
            ):
                html_path = runtime_dir / "compiled.html"
                if html_path.is_file():
                    self.send_body_response(
                        200,
                        "text/html; charset=utf-8",
                        html_path.read_bytes(),
                        (("Cache-Control", "no-store"),),
                    )
                    return
            self.proxy_to_backend()

        do_GET = handle_request
        do_HEAD = handle_request
        do_POST = handle_request
        do_PUT = handle_request
        do_PATCH = handle_request
        do_DELETE = handle_request
        do_OPTIONS = handle_request

    return ProxyHandler


class ProxyServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _warm_cn_data():
    time.sleep(3)
    db_dir = app_dir / "db"
    lock_path = db_dir / ".cnhistory_warm.lock"
    try:
        db_dir.mkdir(parents=True, exist_ok=True)
        try:
            fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.close(fd)
        except FileExistsError:
            if time.time() - lock_path.stat().st_mtime < 1800:
                return
            lock_path.unlink(missing_ok=True)
            fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.close(fd)
        sys.path.insert(0, str(app_dir))
        os.chdir(str(app_dir))
        from database.symbol import SymToken, db_session
        from database.token_db import clear_cache
        sess = db_session()
        try:
            ready = (
                sess.query(SymToken).filter_by(symbol="600519", exchange="SH").first() is not None
                and sess.query(SymToken).filter_by(symbol="000001", exchange="SZ").first() is not None
            )
        finally:
            sess.close()
        if not ready:
            from broker.cnhistory.database.master_contract_db import master_contract_download
            master_contract_download()
        clear_cache()
        marker = db_dir / f".cnhistory_preload_{time.strftime('%Y-%m-%d')}"
        if not marker.exists():
            from broker.cnhistory.api.cn_common import preload_history
            preload_history()
            marker.write_text(str(time.time()), encoding="utf-8")
        clear_cache()
    except Exception as err:
        print(f"[cnhistory] background warm failed: {err}", flush=True)
    finally:
        try:
            lock_path.unlink(missing_ok=True)
        except Exception:
            pass


def supervise(port, host_pid):
    hjob = k32.CreateJobObjectW(None, job_name)
    if not hjob:
        return 1
    info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION()
    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    info.BasicLimitInformation.PerProcessUserTimeLimit = 0
    ok = k32.SetInformationJobObject(
        hjob, JobObjectExtendedLimitInformation, ctypes.byref(info), ctypes.sizeof(info)
    )
    hhost = k32.OpenProcess(0x100000, False, host_pid)
    if ok and hhost:
        k32.AssignProcessToJobObject(hjob, k32.GetCurrentProcess())
    if not ok or not hhost:
        if hhost:
            k32.CloseHandle(hhost)
        k32.TerminateJobObject(hjob, 1)
        k32.CloseHandle(hjob)
        return 1

    logs_dir = runtime_dir / "logs"
    logs_dir.mkdir(parents=True, exist_ok=True)
    log_fh = open(logs_dir / "server.log", "ab", buffering=0)
    child = None
    server = None
    try:
        bootstrap = (
            "import os, sys, runpy; sys.path.insert(0, os.getcwd()); "
            "import utils.constants as uc; "
            "[uc.VALID_EXCHANGES.append(x) for x in ('SH', 'SZ', 'BJ', 'SHFE', 'DCE', 'CZCE', 'CFFEX', 'GFEX', 'INE', 'HK', 'US', 'CRYPTO', 'MOEX') "
            "if x not in uc.VALID_EXCHANGES]; "
            "uc.FNO_EXCHANGES.update(x for x in ('SHFE', 'DCE', 'CZCE', 'CFFEX', 'GFEX', 'INE') if x not in uc.FNO_EXCHANGES); "
            "import threading as _th, sys as _s; _s.path.insert(0, os.path.dirname(os.getcwd())); import openalgo_start as _oa; _th.Thread(target=_oa._warm_cn_data, daemon=True).start(); "
            "import utils.broker_keys as bk, utils.session as us; "
            "_pub = ('cnhistory', 'cnquotes', 'yfinance', 'okx', 'binance', 'bybit', 'stooq', 'baostock', 'pytdx', 'moex'); _ne = bk._never_expires; _sd = us.is_session_expiry_disabled; "
            "bk._never_expires = lambda b: b in _pub or _ne(b); "
            "us.is_session_expiry_disabled = lambda: bk.logged_in_broker() in _pub or _sd(); "
            "from broker.cnhistory.hist1m import api as _hapi; import extensions as _ext; _hapi.register(_ext.socketio); "
            "runpy.run_path('app.py', run_name='__main__')"
        )
        child = subprocess.Popen(
            [str(py_exe), "-X", "utf8", "-c", bootstrap],
            cwd=str(app_dir),
            stdin=subprocess.DEVNULL,
            stdout=log_fh,
            stderr=subprocess.STDOUT,
            close_fds=True,
            creationflags=_CREATE_NO_WINDOW,
        )
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            if child.poll() is not None:
                sys.stderr.write(f"OpenAlgo backend exited early with code {child.returncode}\n")
                return 1
            if healthy(port):
                mirror_env()
                subprocess.run(
                    [
                        str(py_exe), "-X", "utf8", "-c",
                        "import sys; sys.path.insert(0, '.'); "
                        "from broker.cnhistory.api.cn_common import register_public_keys; "
                        "register_public_keys(('cnhistory', 'cnquotes', 'yfinance', 'okx', 'binance', 'bybit', 'stooq', 'baostock', 'pytdx', 'moex'))",
                    ],
                    cwd=str(app_dir), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL, timeout=30, check=False,
                    creationflags=_CREATE_NO_WINDOW,
                )
                server = serve_proxy_in_thread(port)
                write_runtime(
                    {
                        "instance_id": f"{os.getpid()}-{child.pid}-{int(time.time())}",
                        "child_pid": child.pid,
                        "supervisor_pid": os.getpid(),
                        "port": port,
                        "proxy_port": server.server_address[1],
                        "job_name": job_name,
                    }
                )
                ready = True
                break
            time.sleep(0.5)
        if not ready:
            sys.stderr.write("OpenAlgo backend health check timed out\n")
            return 1

        handles = (ctypes.c_void_p * 2)(ctypes.c_void_p(hhost), ctypes.c_void_p(int(child._handle)))
        k32.WaitForMultipleObjects(2, handles, False, 0xFFFFFFFF)
        return 0
    except Exception:
        traceback.print_exc()
        return 1
    finally:
        if server is not None:
            try:
                server.shutdown()
            except Exception:
                pass
        k32.TerminateJobObject(hjob, 1)
        try:
            cur = json.loads(runtime_file.read_text(encoding="utf-8"))
            if cur.get("supervisor_pid") == os.getpid():
                runtime_file.unlink(missing_ok=True)
        except Exception:
            pass
        log_fh.close()
        if hhost:
            k32.CloseHandle(hhost)
        k32.CloseHandle(hjob)


def serve_proxy_in_thread(backend_port):
    last_err = None
    for i in range(20):
        try:
            server = ProxyServer(("127.0.0.1", PROXY_PORT + i), make_proxy_handler(backend_port))
            threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.5}, daemon=True).start()
            return server
        except OSError as err:
            last_err = err
    raise last_err or OSError("no proxy port available")


def proxy_healthy(port=PROXY_PORT):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/__openalgo_proxy_health", timeout=1) as resp:
            return resp.status == 200 and b"openalgo-proxy" in resp.read()
    except Exception:
        return False


def run_stop(timeout_s):
    try:
        subprocess.run(
            [str(py_exe), str(runtime_dir / "openalgo_stop.py")],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=timeout_s,
            check=False,
            creationflags=_CREATE_NO_WINDOW,
        )
    except Exception:
        pass


def find_healthy_proxy():
    candidates = [PROXY_PORT]
    try:
        data = json.loads(runtime_file.read_text(encoding="utf-8"))
        if isinstance(data.get("proxy_port"), int):
            candidates.append(data["proxy_port"])
    except Exception:
        pass
    for port in candidates:
        if proxy_healthy(port):
            return port
    return None


def launch():
    hmutex = k32.CreateMutexW(None, False, "Local\\OpenLVPA.OpenAlgo.Backend")
    if not hmutex:
        sys.stderr.write("Failed to create OpenAlgo startup mutex\n")
        return 1
    acquired = False
    try:
        acquired = k32.WaitForSingleObject(hmutex, 30000) in (0, 0x80)
        if not acquired:
            sys.stderr.write("OpenAlgo startup lock wait timed out\n")
            return 1
        existing = find_healthy_proxy()
        if existing is not None:
            print(json.dumps({"origin": f"http://127.0.0.1:{existing}", "port": existing, "proxy": True}), flush=True)
            return 0
        run_stop(8)
        runtime_file.unlink(missing_ok=True)
        port = free_port()
        write_env(port)
        logs_dir = runtime_dir / "logs"
        logs_dir.mkdir(parents=True, exist_ok=True)
        with open(logs_dir / "supervisor.log", "ab") as sup_log:
            proc = subprocess.Popen(
                [str(py_exe), "-X", "utf8", str(Path(__file__).resolve()), "--supervise", str(port), str(os.getppid())],
                cwd=str(runtime_dir),
                stdin=subprocess.DEVNULL,
                stdout=sup_log,
                stderr=sup_log,
                close_fds=True,
                creationflags=_CREATE_NO_WINDOW,
            )
        deadline = time.monotonic() + 50
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                break
            try:
                data = json.loads(runtime_file.read_text(encoding="utf-8"))
            except Exception:
                data = {}
            proxy_port = data.get("proxy_port")
            if (
                data.get("port") == port
                and data.get("supervisor_pid") == proc.pid
                and isinstance(proxy_port, int)
                and healthy(port)
                and proxy_healthy(proxy_port)
            ):
                print(json.dumps({"origin": f"http://127.0.0.1:{proxy_port}", "port": proxy_port, "backend_origin": f"http://127.0.0.1:{port}"}), flush=True)
                return 0
            time.sleep(0.25)

        run_stop(5)
        msg = "OpenAlgo backend failed to become ready; see logs/server.log and logs/supervisor.log"
        sys.stderr.write(msg + "\n")
        print(json.dumps({"error": msg}), flush=True)
        return 1
    finally:
        if acquired:
            k32.ReleaseMutex(hmutex)
        k32.CloseHandle(hmutex)


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--proxy":
        server = ProxyServer(
            ("127.0.0.1", int(sys.argv[2])),
            make_proxy_handler(int(sys.argv[3]) if len(sys.argv) >= 4 else PROXY_PORT),
        )
        server.serve_forever()
        sys.exit(0)
    if len(sys.argv) >= 4 and sys.argv[1] == "--supervise":
        sys.exit(supervise(int(sys.argv[2]), int(sys.argv[3])))
    sys.exit(launch())
