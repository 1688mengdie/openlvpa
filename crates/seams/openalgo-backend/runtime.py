"""Runs the openalgo server this product carries, on the interpreter this product carries, for the page it serves."""

import os
import runpy
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

READY = "/auth/csrf-token"


def announce(server, timeout=180.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{server}{READY}", timeout=1.0):
                print(server, flush=True)
                return
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)


if __name__ == "__main__":
    app_dir = Path(__file__).parent / "app"
    sys.path.insert(0, str(app_dir))
    os.chdir(app_dir)
    sys.stdout.reconfigure(encoding="utf-8")
    runpy.run_path(str(app_dir / "app.py"), run_name="__main__")
    threading.Thread(
        target=announce,
        args=(f"http://{os.environ['FLASK_HOST_IP']}:{os.environ['FLASK_PORT']}",),
        daemon=True,
    ).start()
