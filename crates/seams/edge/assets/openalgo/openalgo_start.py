import ctypes
import hashlib
import json
import os
import secrets
import socket
import ssl
import subprocess
import sys
import time
import traceback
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
    from dotenv import set_key

    def first(*names):
        for name in names:
            value = (os.environ.get(name) or vals.get(name) or "").strip()
            if value and not value.startswith("YOUR_BROKER_"):
                return value
        return ""

    redirect = first("REDIRECT_URL")
    broker = redirect.rstrip("/").rsplit("/", 2)[-2] if redirect.endswith("/callback") else ""
    if broker not in ("cngm", "cntqsdk"):
        broker = "cngm" if first("GM_TOKEN") else ("cntqsdk" if first("TQ_USERNAME") else "")
    if broker == "cngm":
        api_key = first("BROKER_API_KEY") or first("GM_TOKEN")
        api_secret = first("BROKER_API_SECRET")
    elif broker == "cntqsdk":
        api_key = first("BROKER_API_KEY") or first("TQ_USERNAME")
        api_secret = first("BROKER_API_SECRET") or first("TQ_PASSWORD")
    else:
        api_key = api_secret = ""
    if api_key:
        base = redirect.rsplit("/", 2)[0] if redirect.endswith("/callback") else "http://127.0.0.1:5000"
        for env_name, value in (("BROKER_API_KEY", api_key), ("BROKER_API_SECRET", api_secret), ("REDIRECT_URL", f"{base}/{broker}/callback")):
            if vals.get(env_name) != value:
                set_key(dotenv_path, env_name, value, quote_mode="always")
            os.environ[env_name] = value


def prepare_runtime():
    env_path = app_dir / ".env"
    if not env_path.is_file():
        raise RuntimeError(f"OpenAlgo .env missing at {env_path}")
    sys.path.insert(0, str(app_dir))
    ensure_keys()


def healthy(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/health/status", timeout=1) as resp:
            return resp.status == 200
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
    os.chdir(app_dir)
    sys.path.insert(0, str(app_dir))
    os.environ["FLASK_PORT"] = str(port)
    ensure_keys()
    ns = runpy.run_path(str(app_dir / "app.py"), run_name="__openalgo__")
    flask_app = ns["app"]
    sio = ns["socketio"]
    host_ip = os.getenv("FLASK_HOST_IP", "127.0.0.1")
    debug = os.getenv("FLASK_DEBUG", "False").lower() in ("true", "1", "t")
    reloader_options = {"exclude_patterns": ["*/strategies/*", "*/log/*", "*.log", "*.bak"]}
    sio.run(flask_app, host=host_ip, port=port, debug=debug, use_reloader=False, allow_unsafe_werkzeug=True, reloader_options=reloader_options)


def _clean_child_env(env):
    cleaned = dict(env)
    if "SSL_CERT_FILE" in cleaned:
        try:
            ssl.create_default_context(cafile=cleaned["SSL_CERT_FILE"])
        except (OSError, ssl.SSLError, ValueError):
            cleaned.pop("SSL_CERT_FILE", None)
    if "REQUESTS_CA_BUNDLE" in cleaned and not Path(cleaned["REQUESTS_CA_BUNDLE"]).is_file():
        cleaned.pop("REQUESTS_CA_BUNDLE", None)
    return cleaned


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

    sys.path.insert(0, str(app_dir))
    ensure_keys()
    logs_dir = runtime_dir / "logs"
    logs_dir.mkdir(parents=True, exist_ok=True)
    log_fh = open(logs_dir / "server.log", "ab", buffering=0)
    data_log_fh = open(logs_dir / "data-server.log", "ab", buffering=0)
    child = None
    data_child = None
    ready = False
    try:
        data_port = free_port()
        data_token = secrets.token_hex(16)
        os.environ["LVPA_DATA_TOKEN"] = data_token
        data_child = subprocess.Popen(
            [str(py_exe), "-X", "utf8", str(runtime_dir / "lvpa_data_server.py"), "--port", str(data_port), "--token", data_token, "--app-dir", str(app_dir)],
            cwd=str(app_dir),
            env=_clean_child_env({**os.environ, "PYTHONUTF8": "1"}),
            stdin=subprocess.DEVNULL,
            stdout=data_log_fh,
            stderr=subprocess.STDOUT,
            close_fds=True,
            creationflags=_CREATE_NO_WINDOW,
        )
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
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            if child.poll() is not None:
                sys.stderr.write(f"OPENALGO_BACKEND_EXITED {child.returncode}\n")
                return 1
            if data_child.poll() is not None:
                sys.stderr.write(f"LVPA_DATA_EXITED {data_child.returncode}\n")
                return 1
            if healthy(port):
                write_runtime(
                    {
                        "instance_id": f"{os.getpid()}-{child.pid}-{int(time.time())}",
                        "child_pid": child.pid,
                        "supervisor_pid": os.getpid(),
                        "port": port,
                        "data_port": data_port,
                        "data_token": data_token,
                        "data_pid": data_child.pid,
                        "job_name": job_name,
                    }
                )
                ready = True
                break
            time.sleep(0.5)
        if not ready:
            sys.stderr.write("OPENALGO_BACKEND_HEALTH_TIMEOUT\n")
            return 1

        handles = (ctypes.c_void_p * 2)(ctypes.c_void_p(hhost), ctypes.c_void_p(int(child._handle)))
        k32.WaitForMultipleObjects(2, handles, False, 0xFFFFFFFF)
        return 0
    except Exception:
        traceback.print_exc()
        return 1
    finally:
        k32.TerminateJobObject(hjob, 1)
        try:
            cur = json.loads(runtime_file.read_text(encoding="utf-8"))
            if cur.get("supervisor_pid") == os.getpid():
                runtime_file.unlink(missing_ok=True)
        except Exception:
            pass
        if data_child is not None and data_child.poll() is None:
            try:
                data_child.terminate()
            except Exception:
                pass
        log_fh.close()
        data_log_fh.close()
        os.environ.pop("LVPA_DATA_TOKEN", None)
        if hhost:
            k32.CloseHandle(hhost)
        k32.CloseHandle(hjob)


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
    hmutex = k32.CreateMutexW(None, False, job_name + ".StartupMutex")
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
            print(json.dumps({"port": existing}), flush=True)
            return 0
        run_stop(8)
        runtime_file.unlink(missing_ok=True)
        prepare_runtime()
        port = free_port()
        host_pid = int(os.environ.get("OPENLVPA_HOST_PID") or os.getppid())
        logs_dir = runtime_dir / "logs"
        logs_dir.mkdir(parents=True, exist_ok=True)
        with open(logs_dir / "supervisor.log", "ab") as sup_log:
            proc = subprocess.Popen(
                [str(py_exe), "-X", "utf8", str(Path(__file__).resolve()), "--supervise", str(port), str(host_pid)],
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
            if data.get("port") == port and data.get("supervisor_pid") == proc.pid and healthy(port):
                print(json.dumps({"port": port}), flush=True)
                return 0
            time.sleep(0.25)

        run_stop(5)
        msg = "OPENALGO_BACKEND_START_FAILED"
        sys.stderr.write(msg + "\n")
        print(json.dumps({"error": msg}), flush=True)
        return 1
    finally:
        if acquired:
            k32.ReleaseMutex(hmutex)
        k32.CloseHandle(hmutex)


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--child":
        run_child(int(sys.argv[2]))
        sys.exit(0)
    if len(sys.argv) >= 4 and sys.argv[1] == "--supervise":
        sys.exit(supervise(int(sys.argv[2]), int(sys.argv[3])))
    sys.exit(launch())
