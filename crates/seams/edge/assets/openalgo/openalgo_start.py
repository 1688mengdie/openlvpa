import contextlib
import ctypes
import hashlib
import io
import json
import os
import runpy
import secrets
import socket
import subprocess
import sys
import time
import traceback
import urllib.request
from ctypes import wintypes
from pathlib import Path
from urllib.parse import urlsplit

_CREATE_NO_WINDOW = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0

os.environ["PYTHONUTF8"] = "1"
runtime_dir = Path(__file__).resolve().parent
app_dir = runtime_dir / "app"
py_exe = runtime_dir / "python" / "python.exe"
runtime_file = runtime_dir / "openalgo-runtime.json"
base_job_name = "Local\\OpenLVPA.OpenAlgo." + hashlib.sha256(
    str(runtime_dir.resolve()).lower().encode("utf-8")
).hexdigest()[:16]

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


def _env_value(line):
    val = line.split("=", 1)[1].strip()
    if val[:1] in ("\"", "'"):
        q = val[0]
        end = val.find(q, 1)
        return val[1:end] if end > 0 else val[1:]
    return val.split(" #", 1)[0].strip()


def align_host_env(port):
    env_path = app_dir / ".env"
    lines = env_path.read_text(encoding="utf-8").splitlines()
    out = []
    host_written = False
    new_host = None
    redirect_removed = False
    for line in lines:
        s = line.strip()
        body = s[7:].lstrip() if s.startswith("export ") else s
        if body.startswith("HOST_SERVER") and "=" in body and body.split("=", 1)[0].strip() == "HOST_SERVER":
            if not host_written:
                raw = _env_value(line)
                try:
                    parts = urlsplit(raw if "://" in raw else f"http://{raw}")
                    scheme = parts.scheme
                    hostname = (parts.hostname or "").strip()
                except ValueError:
                    scheme = ""
                    hostname = ""
                if (
                    raw.strip().lower() in ("null", "none")
                    or scheme not in ("http", "https")
                    or not hostname
                    or hostname.lower() in ("null", "none")
                    or any(ch.isspace() for ch in hostname)
                ):
                    new_host = f"http://127.0.0.1:{port}"
                else:
                    if ":" in hostname and not hostname.startswith("["):
                        hostname = f"[{hostname}]"
                    path = parts.path.rstrip("/")
                    new_host = f"{scheme}://{hostname}:{port}{path}"
                out.append(f"HOST_SERVER = '{new_host}'")
                host_written = True
            continue
        if body.startswith("REDIRECT_URL") and "=" in body and body.split("=", 1)[0].strip() == "REDIRECT_URL":
            raw = _env_value(line)
            drop = "<" in raw or not raw
            if not drop:
                try:
                    rp = urlsplit(raw)
                    rhost = (rp.hostname or "").lower()
                    rport = rp.port or (443 if rp.scheme == "https" else 80)
                    if rhost in ("127.0.0.1", "localhost", "::1") or rport != int(port):
                        drop = True
                except Exception:
                    drop = True
            if drop:
                redirect_removed = True
                continue
        out.append(line)
    if new_host is None:
        new_host = f"http://127.0.0.1:{port}"
        out.insert(0, f"HOST_SERVER = '{new_host}'")
    tmp_path = env_path.with_name(f".env.{os.getpid()}.tmp")
    try:
        tmp_path.write_text("\n".join(out) + "\n", encoding="utf-8")
        os.replace(tmp_path, env_path)
    finally:
        tmp_path.unlink(missing_ok=True)
    os.environ["HOST_SERVER"] = new_host
    if redirect_removed:
        os.environ.pop("REDIRECT_URL", None)
    return new_host


def run_mcp(mcpserver_arg):
    mcpserver_path = Path(mcpserver_arg).resolve() if mcpserver_arg else None
    if mcpserver_path is None or not mcpserver_path.is_file():
        sys.stderr.write("OpenAlgo MCP 服务脚本不存在，请检查 MCP 配置路径。MCP server script not found; check the MCP configuration path.\n")
        sys.stderr.flush()
        return 1
    port = None
    try:
        data = json.loads(runtime_file.read_text(encoding="utf-8"))
        cand = data.get("port") if isinstance(data, dict) else None
        if isinstance(cand, int) and not isinstance(cand, bool) and 0 < cand <= 65535:
            port = cand
    except Exception:
        port = None
    online = False
    if port is not None:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health/status", timeout=2) as resp:
                if resp.status == 200:
                    body = json.loads(resp.read().decode("utf-8", "replace"))
                    online = isinstance(body, dict) and body.get("serviceId") == "openalgo"
        except Exception:
            online = False
    if not online or port is None:
        sys.stderr.write(
            "OpenAlgo 后端未在运行时记录端口上线，请先打开 OpenAlgo MiniApp 待后端启动后再重连 MCP。OpenAlgo backend is offline on the runtime port; open the MiniApp and retry MCP connection.\n"
        )
        sys.stderr.flush()
        return 1

    os.chdir(app_dir)
    if str(app_dir) not in sys.path:
        sys.path.insert(0, str(app_dir))
    api_key = ""
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            ensure_keys()
            os.environ["HOST_SERVER"] = f"http://127.0.0.1:{port}"
            from database.auth_db import ApiKeys, db_session, decrypt_token
            row = ApiKeys.query.order_by(ApiKeys.id).first()
            enc = row.api_key_encrypted if row is not None else None
            api_key = (decrypt_token(enc) or "").strip() if enc else ""
    except Exception:
        api_key = ""
    finally:
        try:
            from database.auth_db import db_session
            db_session.remove()
        except Exception:
            pass
    if not api_key:
        sys.stderr.write(
            "未找到可用的 OpenAlgo 用户 API Key，请先完成 /setup 建号并在 /apikey 获取 API Key 后再重连 MCP。OpenAlgo API Key unavailable; finish /setup and create an API key on /apikey, then reconnect MCP.\n"
        )
        sys.stderr.flush()
        return 1
    sys.argv = [str(mcpserver_path), api_key, f"http://127.0.0.1:{port}"]
    runpy.run_path(str(mcpserver_path), run_name="__main__")
    return 0


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def ensure_keys():
    from dotenv import dotenv_values, load_dotenv
    from utils.env_check import _ensure_fernet_salt, _generate_keys_on_first_run
    dotenv_path = str(app_dir / ".env")
    load_dotenv(dotenv_path=dotenv_path, override=True)
    _generate_keys_on_first_run(dotenv_path)
    _ensure_fernet_salt(dotenv_path)
    vals = dotenv_values(dotenv_path)
    for key in ("APP_KEY", "API_KEY_PEPPER", "FERNET_SALT"):
        if vals.get(key):
            os.environ[key] = vals[key]


def prepare_runtime():
    env_path = app_dir / ".env"
    if not env_path.is_file():
        raise RuntimeError(f"OpenAlgo .env missing at {env_path}")
    sys.path.insert(0, str(app_dir))
    ensure_keys()


def healthy(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/health/status", timeout=1) as resp:
            if resp.status != 200:
                return False
            body = json.loads(resp.read().decode("utf-8", "replace"))
            return isinstance(body, dict) and body.get("serviceId") == "openalgo"
    except Exception:
        return False


def write_runtime(payload):
    try:
        merged = json.loads(runtime_file.read_text(encoding="utf-8"))
    except Exception:
        merged = {}
    if not isinstance(merged, dict):
        merged = {}
    merged.update(payload)
    tmp = runtime_file.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(merged), encoding="utf-8")
    os.replace(tmp, runtime_file)


def run_child(port):
    import runpy
    cleaned_env = _clean_child_env(os.environ)
    os.environ.clear()
    os.environ.update(cleaned_env)
    print("完整源码 (AGPL-3.0): https://github.com/1688mengdie/openlvpa", flush=True)
    os.chdir(app_dir)
    sys.path.insert(0, str(app_dir))
    os.environ["FLASK_PORT"] = str(port)
    ensure_keys()
    align_host_env(port)
    ns = runpy.run_path(str(app_dir / "app.py"), run_name="__openalgo__")
    flask_app = ns["app"]
    sio = ns["socketio"]
    flask_app.db_ready.wait()
    from broker.cnhistory.hist1m import sync_1m
    sync_1m.start_background()
    host_ip = os.getenv("FLASK_HOST_IP", "127.0.0.1")
    debug = os.getenv("FLASK_DEBUG", "False").lower() in ("true", "1", "t")
    reloader_options = {"exclude_patterns": ["*/strategies/*", "*/log/*", "*.log", "*.bak"]}
    sio.run(flask_app, host=host_ip, port=port, debug=debug, use_reloader=False, allow_unsafe_werkzeug=True, reloader_options=reloader_options)


def _clean_child_env(env):
    cleaned = dict(env)
    for key in ("SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE", "OPENSSL_DIR", "OPENSSL_STATIC"):
        cleaned.pop(key, None)
    return cleaned


def supervise(port, host_pid, job_full_name):
    print("完整源码 (AGPL-3.0): https://github.com/1688mengdie/openlvpa", flush=True)
    if not job_full_name.startswith("Local\\OpenLVPA.OpenAlgo."):
        sys.stderr.write("OPENALGO_INVALID_JOB_NAME\n")
        return 1
    hjob = k32.CreateJobObjectW(None, job_full_name)
    if not hjob:
        return 1
    info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION()
    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    info.BasicLimitInformation.PerProcessUserTimeLimit = 0
    ok = k32.SetInformationJobObject(
        hjob, JobObjectExtendedLimitInformation, ctypes.byref(info), ctypes.sizeof(info)
    )
    if not ok:
        k32.CloseHandle(hjob)
        return 1
    hhost = k32.OpenProcess(0x100000, False, host_pid) if host_pid else None

    sys.path.insert(0, str(app_dir))
    ensure_keys()
    logs_dir = runtime_dir / "logs"
    logs_dir.mkdir(parents=True, exist_ok=True)
    log_fh = open(logs_dir / "server.log", "ab", buffering=0)
    child = None
    ready = False
    try:
        child = subprocess.Popen(
            [str(py_exe), "-X", "utf8", str(Path(__file__).resolve()), "--child", str(port)],
            cwd=str(app_dir),
            env=_clean_child_env({**os.environ, "FLASK_PORT": str(port)}),
            stdin=subprocess.DEVNULL,
            stdout=log_fh,
            stderr=subprocess.STDOUT,
            close_fds=True,
            creationflags=_CREATE_NO_WINDOW,
        )
        if not k32.AssignProcessToJobObject(hjob, int(child._handle)):
            sys.stderr.write("OPENALGO_ASSIGN_JOB_FAILED\n")
            child.terminate()
            return 1
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            if child.poll() is not None:
                sys.stderr.write(f"OPENALGO_BACKEND_EXITED {child.returncode}\n")
                return 1
            if hhost and k32.WaitForSingleObject(hhost, 0) == 0:
                return 0
            if healthy(port):
                write_runtime(
                    {
                        "instance_id": f"{os.getpid()}-{child.pid}-{int(time.time())}",
                        "child_pid": child.pid,
                        "supervisor_pid": os.getpid(),
                        "port": port,
                        "job_name": job_full_name,
                        "status": "ready",
                    }
                )
                ready = True
                break
            time.sleep(0.5)
        if not ready:
            sys.stderr.write("OPENALGO_BACKEND_HEALTH_TIMEOUT\n")
            return 1

        raw_handles = [int(child._handle)] + ([hhost] if hhost else [])
        handles = (ctypes.c_void_p * len(raw_handles))(*raw_handles)
        k32.WaitForMultipleObjects(len(raw_handles), handles, False, 0xFFFFFFFF)
        return 0
    except Exception:
        traceback.print_exc()
        return 1
    finally:
        k32.TerminateJobObject(hjob, 1)
        if child is not None:
            try:
                child.wait(timeout=5)
            except Exception:
                try:
                    child.kill()
                    child.wait(timeout=5)
                except Exception:
                    pass
        try:
            cur = json.loads(runtime_file.read_text(encoding="utf-8"))
            if cur.get("supervisor_pid") == os.getpid():
                runtime_file.unlink(missing_ok=True)
        except Exception:
            pass
        log_fh.close()
        for h in (hhost, hjob):
            if h:
                k32.CloseHandle(h)


def run_stop(timeout_s=25):
    try:
        proc = subprocess.run(
            [str(py_exe), str(runtime_dir / "openalgo_stop.py"), "--under-mutex"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=timeout_s,
            check=False,
            creationflags=_CREATE_NO_WINDOW,
        )
        return proc.returncode == 0
    except Exception:
        return False


def running_backend():
    try:
        data = json.loads(runtime_file.read_text(encoding="utf-8"))
    except Exception:
        return None
    port = data.get("port")
    if isinstance(port, int) and 0 < port <= 65535 and healthy(port):
        return port
    return None


def launch():
    hmutex = k32.CreateMutexW(None, False, base_job_name + ".StartupMutex")
    if not hmutex:
        sys.stderr.write("OPENALGO_MUTEX_CREATE_FAILED\n")
        return 1
    acquired = False
    try:
        acquired = k32.WaitForSingleObject(hmutex, 30000) in (0, 0x80)
        if not acquired:
            sys.stderr.write("OPENALGO_STARTUP_LOCK_TIMEOUT\n")
            return 1
        existing = running_backend()
        if existing is not None:
            align_host_env(existing)
            print(json.dumps({"port": existing}), flush=True)
            return 0
        try:
            cur = json.loads(runtime_file.read_text(encoding="utf-8"))
            cur_port = cur.get("port")
            cur_pid = int(cur.get("supervisor_pid") or 0)
            hproc = k32.OpenProcess(0x1000, False, cur_pid) if cur_pid > 0 else None
            if hproc:
                k32.CloseHandle(hproc)
            if (
                cur.get("status") == "starting"
                and hproc
                and isinstance(cur_port, int)
                and 0 < cur_port <= 65535
                and time.time() - runtime_file.stat().st_mtime < 90
            ):
                align_host_env(cur_port)
                deadline = time.monotonic() + 2
                while time.monotonic() < deadline and not healthy(cur_port):
                    time.sleep(0.5)
                print(json.dumps({"port": cur_port, "starting": True}), flush=True)
                return 0
        except Exception:
            pass
        if not run_stop(25):
            sys.stderr.write("OPENALGO_STOP_FAILED\n")
            return 1
        runtime_file.unlink(missing_ok=True)
        prepare_runtime()
        port = free_port()
        align_host_env(port)
        host_pid = int(os.environ.get("OPENLVPA_HOST_PID") or 0)
        full_job_name = f"{base_job_name}.{secrets.token_hex(8)}"
        logs_dir = runtime_dir / "logs"
        logs_dir.mkdir(parents=True, exist_ok=True)
        with open(logs_dir / "supervisor.log", "ab") as sup_log:
            proc = subprocess.Popen(
                [str(py_exe), "-X", "utf8", str(Path(__file__).resolve()), "--supervise", str(port), str(host_pid), full_job_name],
                cwd=str(runtime_dir),
                stdin=subprocess.DEVNULL,
                stdout=sup_log,
                stderr=sup_log,
                close_fds=True,
                creationflags=_CREATE_NO_WINDOW,
            )
        write_runtime({"port": port, "supervisor_pid": proc.pid, "job_name": full_job_name, "status": "starting", "started_at": time.time()})
        print(json.dumps({"port": port}), flush=True)
        return 0
    finally:
        if acquired:
            k32.ReleaseMutex(hmutex)
        k32.CloseHandle(hmutex)


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "--mcp":
        sys.exit(run_mcp(sys.argv[2] if len(sys.argv) > 2 else ""))
    if len(sys.argv) >= 3 and sys.argv[1] == "--child":
        run_child(int(sys.argv[2]))
        sys.exit(0)
    if len(sys.argv) >= 2 and sys.argv[1] == "--supervise":
        if len(sys.argv) < 5:
            sys.exit(1)
        sys.exit(supervise(int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]))
    sys.exit(launch())
