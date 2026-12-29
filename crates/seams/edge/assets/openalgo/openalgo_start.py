import ctypes
import hashlib
import json
import os
import shutil
import socket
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


def prepare_runtime():
    data_dir = runtime_dir / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    target_db = data_dir / "openalgo.db"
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
    env_file = app_dir / ".env"
    if not env_file.is_file():
        raise RuntimeError(f"OpenAlgo .env missing at {env_file}")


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
    ready = False
    try:
        bootstrap = (
            f"import os, sys, runpy; from dotenv import load_dotenv; load_dotenv(os.path.join(os.getcwd(), '.env'), override=True); os.environ['FLASK_PORT'] = '{port}'; sys.path.insert(0, os.getcwd()); "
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
                write_runtime(
                    {
                        "instance_id": f"{os.getpid()}-{child.pid}-{int(time.time())}",
                        "child_pid": child.pid,
                        "supervisor_pid": os.getpid(),
                        "port": port,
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
        msg = "OpenAlgo backend failed to become ready; see logs/server.log and logs/supervisor.log"
        sys.stderr.write(msg + "\n")
        print(json.dumps({"error": msg}), flush=True)
        return 1
    finally:
        if acquired:
            k32.ReleaseMutex(hmutex)
        k32.CloseHandle(hmutex)


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "--supervise":
        sys.exit(supervise(int(sys.argv[2]), int(sys.argv[3])))
    sys.exit(launch())
