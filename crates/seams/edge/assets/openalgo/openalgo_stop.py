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
job_name = "Local\\OpenLVPA.OpenAlgo." + hashlib.sha256(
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


def stop():
    before = None
    try:
        before = runtime_file.read_text(encoding="utf-8")
    except Exception:
        before = None
    info = {}
    if before is not None:
        try:
            parsed = json.loads(before)
            if isinstance(parsed, dict):
                info = parsed
        except Exception:
            pass

    hjob = k32.OpenJobObjectW(0x0008, False, job_name)
    if hjob:
        k32.TerminateJobObject(hjob, 1)
        k32.CloseHandle(hjob)

    handles = []
    try:
        for pid in (info.get("supervisor_pid"), info.get("child_pid")):
            if not isinstance(pid, int) or pid <= 0 or pid == os.getpid():
                continue
            hq = k32.OpenProcess(0x1000, False, pid)
            if not hq:
                continue
            try:
                matched = image_matches(hq)
            finally:
                k32.CloseHandle(hq)
            if not matched:
                continue
            ht = k32.OpenProcess(0x0001, False, pid)
            if ht:
                k32.TerminateProcess(ht, 1)
                k32.CloseHandle(ht)
            hs = k32.OpenProcess(0x100000, False, pid)
            if hs:
                handles.append(hs)
        for hs in handles:
            k32.WaitForSingleObject(hs, 3000)
    finally:
        for hs in handles:
            k32.CloseHandle(hs)
        try:
            unchanged = False
            if not runtime_file.exists():
                unchanged = True
            elif before is not None:
                unchanged = runtime_file.read_text(encoding="utf-8") == before
            if unchanged:
                runtime_file.unlink(missing_ok=True)
        except OSError:
            pass



if __name__ == "__main__":
    if "--under-mutex" in sys.argv[1:]:
        stop()
    else:
        hmutex = k32.CreateMutexW(None, False, job_name + ".StartupMutex")
        if hmutex:
            try:
                if k32.WaitForSingleObject(hmutex, 10000) in (0, 0x80):
                    try:
                        stop()
                    finally:
                        k32.ReleaseMutex(hmutex)
            finally:
                k32.CloseHandle(hmutex)
    sys.exit(0)
