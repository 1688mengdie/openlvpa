import os
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

base = Path(__file__).resolve().parent
app_dir = base / "app"
pid_file = base / "openalgo.pid"

port = 5000
env_file = app_dir / ".env"
if env_file.is_file():
    for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
        key, sep, value = line.partition("=")
        if sep and key.strip() == "FLASK_PORT":
            port = int(value.strip().strip("'\""))

if pid_file.is_file():
    pid = int(pid_file.read_text(encoding="utf-8").strip())
    try:
        if sys.platform == "win32":
            os.kill(pid, signal.CTRL_BREAK_EVENT)
        else:
            os.kill(pid, signal.SIGTERM)
    except OSError:
        pass

    deadline = time.time() + 20
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health/status", timeout=1) as res:
                if res.status != 200:
                    break
        except Exception:
            break
        time.sleep(0.5)
    else:
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)

pid_file.unlink(missing_ok=True)
