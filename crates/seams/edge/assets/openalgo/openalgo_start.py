import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

base = Path(__file__).resolve().parent
app_dir = base / "app"
log_dir = app_dir / "log"
log_dir.mkdir(exist_ok=True)
pid_file = base / "openalgo.pid"


def port_of():
    env_file = app_dir / ".env"
    if env_file.is_file():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            key, sep, value = line.partition("=")
            if sep and key.strip() == "FLASK_PORT":
                return int(value.strip().strip("'\""))
    return 5000


origin = f"http://127.0.0.1:{port_of()}"


def ready():
    try:
        with urllib.request.urlopen(origin + "/health/status", timeout=1) as res:
            return res.status == 200
    except Exception:
        return False


if not ready():
    with open(log_dir / "server.log", "ab", buffering=0) as log:
        proc = subprocess.Popen(
            [sys.executable, "app.py"],
            cwd=app_dir,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW,
        )
    pid_file.write_text(str(proc.pid), encoding="utf-8")
    deadline = time.time() + 45
    while time.time() < deadline:
        if proc.poll() is not None:
            sys.exit(f"openalgo exited with {proc.returncode}; see {log_dir / 'server.log'}")
        if ready():
            break
        time.sleep(0.5)
    else:
        sys.exit(f"openalgo startup timed out; see {log_dir / 'server.log'}")

print(json.dumps({"origin": origin}))
