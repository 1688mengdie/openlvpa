import ctypes
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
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

    log_dir = app_dir / "log"
    log_dir.mkdir(parents=True, exist_ok=True)
    log_fh = open(log_dir / "server.log", "ab", buffering=0)
    child = None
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
        origin = f"http://127.0.0.1:{port}"
        deadline = time.monotonic() + 90
        ready = False
        while time.monotonic() < deadline:
            if child.poll() is not None:
                return 1
            if healthy(port):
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
            return 1

        handles = (ctypes.c_void_p * 2)(ctypes.c_void_p(hhost), ctypes.c_void_p(int(child._handle)))
        k32.WaitForMultipleObjects(2, handles, False, 0xFFFFFFFF)
        return 0
    finally:
        if child is not None and child.poll() is None:
            k32.TerminateJobObject(hjob, 1)
        else:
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


def launch():
    subprocess.run(
        [str(py_exe), str(runtime_dir / "openalgo_stop.py")],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=20,
        check=False,
    )
    port = free_port()
    write_env(port)
    proc = subprocess.Popen(
        [str(py_exe), "-X", "utf8", str(Path(__file__).resolve()), "--supervise", str(port), str(os.getppid())],
        cwd=str(runtime_dir),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    deadline = time.monotonic() + 95
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            break
        try:
            data = json.loads(runtime_file.read_text(encoding="utf-8"))
        except Exception:
            data = {}
        if (
            data.get("port") == port
            and data.get("supervisor_pid") == proc.pid
            and isinstance(data.get("child_pid"), int)
            and healthy(port)
        ):
            print(json.dumps({"origin": f"http://127.0.0.1:{port}", "port": port}), flush=True)
            return 0
        time.sleep(0.25)

    subprocess.run(
        [str(py_exe), str(runtime_dir / "openalgo_stop.py")],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=20,
        check=False,
    )
    sys.stderr.write("OpenAlgo backend failed to become ready; see app/log/server.log\n")
    return 1


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "--supervise":
        sys.exit(supervise(int(sys.argv[2]), int(sys.argv[3])))
    sys.exit(launch())
