import ctypes
import hashlib
import json
import os
import sys
from ctypes import wintypes
from pathlib import Path

runtime_dir = Path(__file__).resolve().parent
py_exe = runtime_dir / "python" / "python.exe"
runtime_file = runtime_dir / "openalgo-runtime.json"
base_job_name = "Local\\OpenLVPA.OpenAlgo." + hashlib.sha256(
    str(runtime_dir.resolve()).lower().encode("utf-8")
).hexdigest()[:16]

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
k32.OpenJobObjectW.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR]
k32.OpenJobObjectW.restype = ctypes.c_void_p
k32.TerminateJobObject.argtypes = [ctypes.c_void_p, wintypes.UINT]
k32.CloseHandle.argtypes = [ctypes.c_void_p]
k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
k32.OpenProcess.restype = ctypes.c_void_p
k32.TerminateProcess.argtypes = [ctypes.c_void_p, wintypes.UINT]
k32.WaitForSingleObject.argtypes = [ctypes.c_void_p, wintypes.DWORD]
k32.WaitForSingleObject.restype = wintypes.DWORD
k32.WaitForMultipleObjects.argtypes = [
    wintypes.DWORD,
    ctypes.POINTER(ctypes.c_void_p),
    wintypes.BOOL,
    wintypes.DWORD,
]
k32.WaitForMultipleObjects.restype = wintypes.DWORD
k32.GetExitCodeProcess.argtypes = [ctypes.c_void_p, ctypes.POINTER(wintypes.DWORD)]
k32.GetExitCodeProcess.restype = wintypes.BOOL
k32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
k32.CreateMutexW.restype = ctypes.c_void_p
k32.ReleaseMutex.argtypes = [ctypes.c_void_p]
k32.QueryFullProcessImageNameW.argtypes = [
    ctypes.c_void_p,
    wintypes.DWORD,
    wintypes.LPWSTR,
    ctypes.POINTER(wintypes.DWORD),
]


def image_matches(hproc):
    buf = ctypes.create_unicode_buffer(1024)
    size = wintypes.DWORD(len(buf))
    if not k32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(size)):
        return False
    target = os.path.normcase(os.path.normpath(str(py_exe)))
    got = os.path.normcase(os.path.normpath(buf.value[: size.value]))
    return got == target


def _still_running(hs):
    code = wintypes.DWORD(0)
    return bool(k32.GetExitCodeProcess(hs, ctypes.byref(code))) and code.value == 259


def stop():
    before = None
    info = {}
    try:
        before = runtime_file.read_text(encoding="utf-8")
        parsed = json.loads(before)
        if isinstance(parsed, dict):
            info = parsed
    except Exception:
        pass

    target_job_name = info.get("job_name")
    if not isinstance(target_job_name, str) or not target_job_name.startswith("Local\\OpenLVPA.OpenAlgo."):
        target_job_name = base_job_name

    try:
        hjob = k32.OpenJobObjectW(0x0008, False, target_job_name)
        if hjob:
            k32.TerminateJobObject(hjob, 1)
            k32.CloseHandle(hjob)

        handles = []
        try:
            for pid in (info.get("supervisor_pid"), info.get("child_pid")):
                if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0 or pid == os.getpid():
                    continue
                hs = k32.OpenProcess(0x101000, False, pid)
                if not hs:
                    continue
                if not image_matches(hs):
                    k32.CloseHandle(hs)
                    continue
                handles.append((pid, hs))

            if handles:
                arr = (ctypes.c_void_p * len(handles))(*(hs for _, hs in handles))
                k32.WaitForMultipleObjects(len(handles), arr, False, 8000)
                still = []
                for pid, hs in handles:
                    if _still_running(hs) and image_matches(hs):
                        still.append((pid, hs))
                for pid, _ in still:
                    ht = k32.OpenProcess(0x0001, False, pid)
                    if ht:
                        k32.TerminateProcess(ht, 1)
                        k32.CloseHandle(ht)
                if still:
                    arr2 = (ctypes.c_void_p * len(still))(*(hs for _, hs in still))
                    k32.WaitForMultipleObjects(len(still), arr2, False, 2000)
        finally:
            for _, hs in handles:
                k32.CloseHandle(hs)

        unchanged = not runtime_file.exists() or (
            before is not None and runtime_file.read_text(encoding="utf-8") == before
        )
        if unchanged:
            runtime_file.unlink(missing_ok=True)
        return True
    except Exception:
        return False


if __name__ == "__main__":
    if "--under-mutex" in sys.argv[1:]:
        sys.exit(0 if stop() else 1)
    hmutex = k32.CreateMutexW(None, False, base_job_name + ".StartupMutex")
    if not hmutex:
        sys.exit(1)
    try:
        if k32.WaitForSingleObject(hmutex, 15000) not in (0, 0x80):
            sys.exit(1)
        try:
            ok = stop()
        finally:
            k32.ReleaseMutex(hmutex)
        sys.exit(0 if ok else 1)
    finally:
        k32.CloseHandle(hmutex)
