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


def write_env(app_dir):
    from utils.env_check import create_env_from_sample, update_env_values
    from utils.isolated_ports import isolated_addresses

    addresses = isolated_addresses()
    env_path = app_dir / ".env"
    create_env_from_sample(str(env_path), str(app_dir / ".sample.env"))
    update_env_values(
        str(env_path),
        {
            **addresses,
            "FLASK_DEBUG": "False",
            "CORS_ALLOWED_ORIGINS": addresses["HOST_SERVER"],
            "REDIRECT_URL": f"{addresses['HOST_SERVER']}/<broker>/callback",
            "CSP_FRAME_ANCESTORS": "'*'",
        },
    )
    return addresses["HOST_SERVER"]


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
    server = write_env(app_dir)
    threading.Thread(target=announce, args=(server,), daemon=True).start()
    runpy.run_path(str(app_dir / "app.py"), run_name="__main__")
