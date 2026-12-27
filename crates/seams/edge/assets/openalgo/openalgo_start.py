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

os.environ["PYTHONUTF8"] = "1"
runtime_dir = Path(__file__).resolve().parent
app_dir = runtime_dir / "app"
py_exe = runtime_dir / "python" / "python.exe"
runtime_file = runtime_dir / "openalgo-runtime.json"
job_name = "Local\\OpenLVPA.OpenAlgo." + hashlib.sha256(
    str(runtime_dir.resolve()).lower().encode("utf-8")
).hexdigest()[:16]
PROXY_PORT = 18741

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


def write_env(port):
    env_file = app_dir / ".env"
    if not env_file.exists():
        shutil.copyfile(app_dir / ".sample.env", env_file)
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
    env_file.write_text(text, encoding="utf-8", newline="\n")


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


MCP_KEY_BRIDGE_CODE = r"""
import json
import os
import sqlite3
import sys
from pathlib import Path

app_dir = Path(sys.argv[1])
try:
    from dotenv import dotenv_values
    for key, value in dotenv_values(app_dir / ".env").items():
        if value is not None:
            os.environ[key] = value
except Exception:
    pass
if "DATABASE_URL" not in os.environ:
    os.environ["DATABASE_URL"] = f"sqlite:///{(app_dir / 'db' / 'openalgo.db').as_posix()}"
sys.path.insert(0, str(app_dir))
import database.auth_db as auth_db

found = None
db_file = app_dir / "db" / "openalgo.db"
conn = sqlite3.connect(f"file:{db_file.as_posix()}?mode=ro", uri=True, timeout=5)
try:
    rows = conn.execute("SELECT api_key_encrypted FROM api_keys ORDER BY id").fetchall()
finally:
    conn.close()
for (encrypted,) in rows:
    if not encrypted:
        continue
    plain = auth_db.decrypt_token(encrypted)
    if isinstance(plain, str) and plain.strip():
        found = plain
        break
print(json.dumps({"api_key": found}))
"""


def _is_seed_mcp_entry(existing, command, script_path, runtime_root):
    if not isinstance(existing, dict):
        return False
    norm_cmd = str(existing.get("command") or "").replace("\\", "/").lower()
    expected_cmd = command.lower()
    if norm_cmd and norm_cmd == expected_cmd:
        return True
    root_norm = str(runtime_root).replace("\\", "/").rstrip("/").lower()
    if norm_cmd.endswith("python.exe") and (root_norm and norm_cmd.startswith(root_norm)):
        return True
    if (norm_cmd.endswith("/python.exe") or norm_cmd == "python.exe") and "data/miniapps/openalgo" in norm_cmd:
        return True
    args = existing.get("args")
    if isinstance(args, list):
        for item in args:
            val = str(item).replace("\\", "/").lower()
            if val == script_path.lower() or (root_norm and val.startswith(root_norm + "/")):
                return True
            if val.endswith("/app/mcp/mcpserver.py") and "data/miniapps/openalgo" in val:
                return True
    return False


def _merge_openalgo_mcp_into_json(before, python_exe, script_path, proxy_origin, api_key, runtime_root, key_failed=False):
    root = {} if before is None else json.loads(before)
    if not isinstance(root, dict):
        raise ValueError("app.json root is not an object")
    has_key = isinstance(api_key, str) and bool(api_key.strip())

    def build_entry(existing, array_mode=False):
        base = dict(existing) if isinstance(existing, dict) else {}
        base.update({"name": "OpenAlgo", "type": "local", "command": python_exe})
        old_args = base.get("args") if isinstance(base.get("args"), list) else []
        old_key = old_args[1] if len(old_args) > 1 and isinstance(old_args[1], str) else ""
        if has_key:
            base["args"] = [script_path, api_key, proxy_origin]
            base["enabled"] = True
            base["autoStart"] = True
        elif old_key:
            base["args"] = [script_path, old_key, proxy_origin]
            if key_failed:
                base.setdefault("enabled", True)
                base.setdefault("autoStart", True)
            else:
                base["enabled"] = bool(base.get("enabled", True))
                base["autoStart"] = bool(base.get("autoStart", True))
        else:
            base["args"] = [script_path, "", proxy_origin]
            base["enabled"] = False
            base["autoStart"] = False
        if array_mode:
            base["id"] = "openalgo"
            base.setdefault("location", "user")
        return base

    mcp_servers = root.get("mcp_servers")
    if isinstance(mcp_servers, list):
        idx = next((i for i, item in enumerate(mcp_servers) if isinstance(item, dict) and item.get("id") == "openalgo"), None)
        if idx is None:
            mcp_servers.append(build_entry({"id": "openalgo", "location": "user"}, True))
        elif _is_seed_mcp_entry(mcp_servers[idx], python_exe, script_path, runtime_root):
            mcp_servers[idx] = build_entry(mcp_servers[idx], True)
    else:
        group = mcp_servers if isinstance(mcp_servers, dict) else {}
        servers = group.get("mcpServers")
        if not isinstance(servers, dict):
            servers = {}
        if "openalgo" not in servers:
            servers["openalgo"] = build_entry(None)
        elif _is_seed_mcp_entry(servers["openalgo"], python_exe, script_path, runtime_root):
            servers["openalgo"] = build_entry(servers["openalgo"])
        group["mcpServers"] = servers
        root["mcp_servers"] = group
    return json.dumps(root, ensure_ascii=False, indent=2) + "\n"


def _read_openalgo_api_key():
    exe = str(py_exe) if py_exe.is_file() else sys.executable
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    proc = subprocess.run(
        [exe, "-c", MCP_KEY_BRIDGE_CODE, str(app_dir)],
        cwd=str(app_dir),
        env=os.environ.copy(),
        timeout=15,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        creationflags=flags,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        return None, True
    data = json.loads(proc.stdout.strip().splitlines()[-1])
    key = data.get("api_key") if isinstance(data, dict) else None
    return (key if isinstance(key, str) and key else None), False


def _sync_openalgo_mcp_config(user_root=None, key_reader=None):
    try:
        env = os.environ
        root = (
            Path(user_root) if user_root is not None else
            Path(env["OPENBITFUN_USER_ROOT"]) if env.get("OPENBITFUN_USER_ROOT") else
            Path(env["OPENBITFUN_E2E_USER_ROOT"]) if env.get("OPENBITFUN_E2E_USER_ROOT") else
            Path(env["APPDATA"]) / "openbitfun" if env.get("APPDATA") else None
        )
        if root is None:
            return False
        proxy_port = PROXY_PORT
        try:
            info = json.loads(runtime_file.read_text(encoding="utf-8"))
            if isinstance(info.get("proxy_port"), int):
                proxy_port = info["proxy_port"]
        except Exception:
            pass
        proxy_origin = f"http://127.0.0.1:{proxy_port}"
        python_exe = Path(sys.executable).as_posix()
        script_path = (app_dir / "mcp" / "mcpserver.py").resolve().as_posix()
        key_failed = False
        api_key = None
        try:
            if key_reader is not None:
                api_key = key_reader()
            else:
                api_key, key_failed = _read_openalgo_api_key()
        except Exception:
            key_failed = True
        target = root / "config" / "app.json"
        before = target.read_text(encoding="utf-8") if target.is_file() else None
        try:
            after = _merge_openalgo_mcp_into_json(
                before, python_exe, script_path, proxy_origin, api_key, runtime_dir, key_failed
            )
        except (ValueError, json.JSONDecodeError) as err:
            sys.stderr.write(f"OpenAlgo MCP config sync skipped (invalid app.json): {err}\n")
            return False
        if before == after:
            return True
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f"{target.name}.{os.getpid()}.tmp")
        tmp.write_text(after, encoding="utf-8", newline="\n")
        os.replace(tmp, target)
        return True
    except Exception as err:
        try:
            sys.stderr.write(f"OpenAlgo MCP config sync skipped: {err}\n")
        except Exception:
            pass
        return False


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
        child = subprocess.Popen(
            [str(py_exe), "-X", "utf8", "app.py"],
            cwd=str(app_dir),
            stdin=subprocess.DEVNULL,
            stdout=log_fh,
            stderr=subprocess.STDOUT,
            close_fds=True,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            if child.poll() is not None:
                sys.stderr.write(f"OpenAlgo backend exited early with code {child.returncode}\n")
                return 1
            if healthy(port):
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
                _sync_openalgo_mcp_config()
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
                creationflags=subprocess.CREATE_NO_WINDOW,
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
