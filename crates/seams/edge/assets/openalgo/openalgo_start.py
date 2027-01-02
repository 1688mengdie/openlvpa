import ctypes
import hashlib
import json
import os
import re
import runpy
import secrets
import socket
import subprocess
import sys
import time
import urllib.error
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

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
k32.CreateJobObjectW.restype = ctypes.c_void_p
k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
k32.OpenProcess.restype = ctypes.c_void_p
k32.AssignProcessToJobObject.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
k32.CloseHandle.argtypes = [ctypes.c_void_p]
k32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
k32.CreateMutexW.restype = ctypes.c_void_p
k32.WaitForSingleObject.argtypes = [ctypes.c_void_p, wintypes.DWORD]
k32.WaitForSingleObject.restype = wintypes.DWORD
k32.ReleaseMutex.argtypes = [ctypes.c_void_p]
k32.GetExitCodeProcess.argtypes = [ctypes.c_void_p, ctypes.POINTER(wintypes.DWORD)]
k32.GetExitCodeProcess.restype = wintypes.BOOL
k32.TerminateProcess.argtypes = [ctypes.c_void_p, wintypes.UINT]
k32.TerminateProcess.restype = wintypes.BOOL
k32.QueryFullProcessImageNameW.argtypes = [
    ctypes.c_void_p,
    wintypes.DWORD,
    wintypes.LPWSTR,
    ctypes.POINTER(wintypes.DWORD),
]
k32.QueryFullProcessImageNameW.restype = wintypes.BOOL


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
    port_written = False
    new_host = None
    redirect_removed = False
    for line in lines:
        s = line.strip()
        body = s[7:].lstrip() if s.startswith("export ") else s
        if body.startswith("FLASK_PORT") and "=" in body and body.split("=", 1)[0].strip() == "FLASK_PORT":
            if not port_written:
                out.append(f"FLASK_PORT = {int(port)}")
                port_written = True
            continue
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
    if not port_written:
        out.insert(0, f"FLASK_PORT = {int(port)}")
    if new_host is None:
        new_host = f"http://127.0.0.1:{port}"
        out.insert(0, f"HOST_SERVER = '{new_host}'")
    tmp_path = env_path.with_name(f".env.{os.getpid()}.tmp")
    try:
        tmp_path.write_text("\n".join(out) + "\n", encoding="utf-8")
        os.replace(tmp_path, env_path)
    finally:
        tmp_path.unlink(missing_ok=True)
    os.environ["FLASK_PORT"] = str(int(port))
    os.environ["HOST_SERVER"] = new_host
    if redirect_removed:
        os.environ.pop("REDIRECT_URL", None)
    return new_host


def env_port():
    try:
        text = (app_dir / ".env").read_text(encoding="utf-8")
    except Exception:
        return None
    m = re.search(r"^\s*(?:export\s+)?FLASK_PORT\s*=\s*['\"]?(\d+)", text, re.M)
    if not m:
        return None
    port = int(m.group(1))
    return port if 0 < port <= 65535 else None


def port_free(port):
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 0)
            s.bind(("127.0.0.1", int(port)))
        return True
    except OSError:
        return False


def read_runtime():
    try:
        data = json.loads(runtime_file.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def run_mcp(mcpserver_arg):
    mcpserver_path = Path(mcpserver_arg).resolve() if mcpserver_arg else None
    if mcpserver_path is None or not mcpserver_path.is_file():
        sys.stderr.write("OpenAlgo MCP 服务脚本不存在，请检查 MCP 配置路径。MCP server script not found; check the MCP configuration path.\n")
        sys.stderr.flush()
        return 1
    port = None
    candidates = []
    for cand in (read_runtime().get("port"), env_port()):
        if isinstance(cand, int) and not isinstance(cand, bool) and 0 < cand <= 65535 and cand not in candidates:
            candidates.append(cand)
    for cand in candidates:
        if probe(cand, timeout=3.0):
            port = cand
            break
    if port is None:
        sys.stderr.write(
            "OpenAlgo 后端未上线（runtime 端口与 .env FLASK_PORT 均未探活成功），请先打开 OpenAlgo MiniApp 待后端启动后再重连 MCP。OpenAlgo backend is offline; open the MiniApp and retry MCP connection.\n"
        )
        sys.stderr.flush()
        return 1

    os.chdir(app_dir)
    if str(app_dir) not in sys.path:
        sys.path.insert(0, str(app_dir))
    from dotenv import load_dotenv
    load_dotenv(dotenv_path=str(app_dir / ".env"), override=False)
    os.environ["HOST_SERVER"] = f"http://127.0.0.1:{port}"
    api_key = (os.environ.get("OPENALGO_API_KEY") or "").strip()
    if not api_key:
        sys.stderr.write(
            "未配置 OPENALGO_API_KEY：请先在 OpenAlgo 完成 /setup 创建管理员账户并在 /apikey 生成 API Key，再在 MCP 设置 JSON 的 mcpServers.openalgo.env.OPENALGO_API_KEY 中填入该 Key 后点击重连。OPENALGO_API_KEY is empty; create a key on /apikey, set mcpServers.openalgo.env.OPENALGO_API_KEY and reconnect.\n"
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
    if str(app_dir) not in sys.path:
        sys.path.insert(0, str(app_dir))
    ensure_keys()


def probe(port, timeout=3.0):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/health/status", timeout=timeout) as resp:
            status = resp.status
            raw = resp.read()
    except urllib.error.HTTPError as exc:
        status = exc.code
        try:
            raw = exc.read()
        finally:
            exc.close()
    except Exception:
        return False
    if status not in (200, 503):
        return False
    try:
        body = json.loads(raw.decode("utf-8", "replace"))
    except Exception:
        return False
    return isinstance(body, dict) and body.get("serviceId") == "openalgo"


def confirm_openalgo(port, tries=3, timeout=3.0):
    for attempt in range(tries):
        if probe(port, timeout=timeout):
            return True
        if attempt + 1 < tries:
            time.sleep(0.3)
    return False


def healthy(port):
    return probe(port, timeout=3.0)


def pid_image_matches(pid):
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
        return False
    hproc = k32.OpenProcess(0x1000, False, pid)
    if not hproc:
        return False
    try:
        code = wintypes.DWORD(0)
        if not k32.GetExitCodeProcess(hproc, ctypes.byref(code)) or code.value != 259:
            return False
        buf = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(len(buf))
        if not k32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(size)):
            return False
        got = os.path.normcase(os.path.normpath(buf.value[: size.value]))
        want = os.path.normcase(os.path.normpath(str(py_exe)))
        return got == want
    except Exception:
        return False
    finally:
        k32.CloseHandle(hproc)


def write_runtime(payload, token=None):
    tmp = runtime_file.with_name(f"openalgo-runtime.{os.getpid()}.json.tmp")
    try:
        cur = read_runtime()
        if token is not None and cur.get("token") != token:
            return False
        merged = dict(cur) if token is not None else {}
        merged.update(payload)
        tmp.write_text(json.dumps(merged), encoding="utf-8")
        os.replace(tmp, runtime_file)
        return True
    finally:
        tmp.unlink(missing_ok=True)


def terminate_pid(pid):
    if not pid_image_matches(pid):
        return
    hproc = k32.OpenProcess(0x0001, False, pid)
    if not hproc:
        return
    try:
        k32.TerminateProcess(hproc, 1)
    finally:
        k32.CloseHandle(hproc)


def run_child(port):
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


def supervise(port, job_full_name, inst_token):
    print("完整源码 (AGPL-3.0): https://github.com/1688mengdie/openlvpa", flush=True)
    if not job_full_name.startswith("Local\\OpenLVPA.OpenAlgo."):
        sys.stderr.write("OPENALGO_INVALID_JOB_NAME\n")
        return 1
    hjob = k32.CreateJobObjectW(None, job_full_name)
    if not hjob:
        return 1

    log_fh = None
    child = None
    keep_failed = False
    write_runtime({"supervisor_pid": os.getpid()}, token=inst_token)
    try:
        sys.path.insert(0, str(app_dir))
        ensure_keys()
        logs_dir = runtime_dir / "logs"
        logs_dir.mkdir(parents=True, exist_ok=True)
        log_fh = open(logs_dir / "server.log", "ab", buffering=0)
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

        prev = read_runtime()
        started_at = prev.get("started_at") if prev.get("token") == inst_token and isinstance(prev.get("started_at"), (int, float)) else time.time()
        base_fields = {
            "instance_id": f"{os.getpid()}-{child.pid}-{int(time.time())}",
            "child_pid": child.pid,
            "supervisor_pid": os.getpid(),
            "port": port,
            "job_name": job_full_name,
            "token": inst_token,
            "started_at": started_at,
        }
        write_runtime({**base_fields, "status": "starting"}, token=inst_token)

        deadline = time.monotonic() + 120
        ready = False
        while time.monotonic() < deadline:
            if child.poll() is not None:
                sys.stderr.write(f"OPENALGO_BACKEND_EXITED {child.returncode}\n")
                return 1
            if healthy(port):
                write_runtime({**base_fields, "status": "ready"}, token=inst_token)
                ready = True
                break
            time.sleep(0.5)
        if not ready:
            sys.stderr.write("OPENALGO_BACKEND_HEALTH_TIMEOUT\n")
            sys.stderr.flush()
            if child.poll() is None:
                child.kill()
                try:
                    child.wait(timeout=10)
                except Exception:
                    pass
            keep_failed = write_runtime({**base_fields, "status": "failed"}, token=inst_token)
            return 1
        k32.WaitForSingleObject(int(child._handle), 0xFFFFFFFF)
        return 0
    except Exception as exc:
        sys.stderr.write(f"OPENALGO_SUPERVISE_ERROR {exc}\n")
        return 1
    finally:
        if not keep_failed and read_runtime().get("token") == inst_token:
            runtime_file.unlink(missing_ok=True)
        if log_fh is not None:
            try:
                log_fh.close()
            except Exception:
                pass
        k32.CloseHandle(hjob)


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
        prepare_runtime()
        cur = read_runtime()
        candidates = []
        for p in (env_port(), cur.get("port")):
            if isinstance(p, int) and not isinstance(p, bool) and 0 < p <= 65535 and p not in candidates:
                candidates.append(p)

        for cand in candidates:
            if confirm_openalgo(cand, tries=3, timeout=3.0):
                align_host_env(cand)
                print(json.dumps({"port": cand, "reused": True}), flush=True)
                return 0

        cur_port = cur.get("port")
        cur_port_valid = isinstance(cur_port, int) and not isinstance(cur_port, bool) and 0 < cur_port <= 65535
        if cur.get("status") == "starting" and cur_port_valid:
            started_at = cur.get("started_at")
            age = time.time() - started_at if isinstance(started_at, (int, float)) and not isinstance(started_at, bool) else float("inf")
            alive = pid_image_matches(cur.get("supervisor_pid")) or pid_image_matches(cur.get("child_pid"))
            if alive and age < 150:
                deadline = time.monotonic() + max(1.0, 155.0 - age)
                while time.monotonic() < deadline:
                    if probe(cur_port, timeout=3.0):
                        align_host_env(cur_port)
                        print(json.dumps({"port": cur_port, "reused": True}), flush=True)
                        return 0
                    if not pid_image_matches(cur.get("supervisor_pid")) and not pid_image_matches(cur.get("child_pid")):
                        break
                    time.sleep(1.0)

        cur = read_runtime()
        for key in ("child_pid", "supervisor_pid"):
            terminate_pid(cur.get(key))
        if cur.get("token") and read_runtime().get("token") == cur.get("token"):
            runtime_file.unlink(missing_ok=True)

        port = None
        for cand in candidates:
            for _ in range(20):
                if port_free(cand) or probe(cand, timeout=1.0):
                    port = cand
                    break
                time.sleep(0.5)
            if port is not None:
                break
        if port is None:
            port = free_port()
        align_host_env(port)
        if not port_free(port) and confirm_openalgo(port, tries=2, timeout=3.0):
            print(json.dumps({"port": port, "reused": True}), flush=True)
            return 0

        full_job_name = f"{base_job_name}.{secrets.token_hex(8)}"
        inst_token = secrets.token_hex(16)
        write_runtime({
            "port": port,
            "job_name": full_job_name,
            "status": "starting",
            "token": inst_token,
            "started_at": time.time(),
        })
        logs_dir = runtime_dir / "logs"
        logs_dir.mkdir(parents=True, exist_ok=True)
        sup_log = open(logs_dir / "supervisor.log", "ab")
        try:
            proc = subprocess.Popen(
                [str(py_exe), "-X", "utf8", str(Path(__file__).resolve()), "--supervise", str(port), full_job_name, inst_token],
                cwd=str(runtime_dir),
                stdin=subprocess.DEVNULL,
                stdout=sup_log,
                stderr=sup_log,
                close_fds=True,
                creationflags=_CREATE_NO_WINDOW,
            )
            if read_runtime().get("supervisor_pid") != proc.pid:
                write_runtime({"supervisor_pid": proc.pid}, token=inst_token)
        except Exception:
            if read_runtime().get("token") == inst_token:
                runtime_file.unlink(missing_ok=True)
            raise
        finally:
            sup_log.close()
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
        sys.exit(supervise(int(sys.argv[2]), sys.argv[3], sys.argv[4]))
    sys.exit(launch())
