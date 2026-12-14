"""Runs the openalgo server this product carries, on the interpreter this product carries, for the page that calls it."""

import os
import runpy
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

from host import served_at

APP = "app.py"

SERVER = "app"

HOST = "127.0.0.1"

READY = "/auth/csrf-token"

# What the page the host serves reaches the server it is not served from: one origin, stated once.
SETTINGS = {
    "CORS_ENABLED": "TRUE",
    "CORS_ALLOWED_ORIGINS": "{origin}",
    "CORS_ALLOW_CREDENTIALS": "TRUE",
    "CORS_ALLOWED_HEADERS": "Content-Type, X-CSRFToken",
    "CSP_ENABLED": "TRUE",
    "FLASK_HOST_IP": HOST,
    "FLASK_PORT": "{port}",
    "FLASK_DEBUG": "False",
}


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as held:
        held.bind((HOST, 0))
        return held.getsockname()[1]


def origin_of(port: int) -> str:
    return f"http://{HOST}:{port}"


def brokers(app_dir: Path) -> str:
    """The brokers this server logs in to: the ones it carries the sign-in of, named the way its own sample names them."""
    held = app_dir / ".sample.env"
    if not held.exists():
        held = app_dir.parent / "openalgo" / "sandbox" / "app" / ".sample.env"
    for line in held.read_text(encoding="utf-8").splitlines():
        name, _, value = line.partition("=")
        if name.strip() == "VALID_BROKERS":
            return value.strip().strip("'\"")
    raise RuntimeError("the sample this server carries names no broker, and this server signs in to the ones it carries")


def settings(app_dir: Path, port: int) -> None:
    values = {name: value.format(origin=origin_of(port), port=port) for name, value in SETTINGS.items()}
    values["VALID_BROKERS"] = brokers(app_dir)
    os.environ.update(values)


def ready(port: int, timeout: float = 180.0) -> str:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{origin_of(port)}{READY}", timeout=1.0):
                return origin_of(port)
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)
    raise TimeoutError(f"the server on {origin_of(port)} answers nothing after {timeout}s")


if __name__ == "__main__":
    app_dir = Path(sys.argv[1])
    port = free_port()
    os.chdir(app_dir)
    sys.path.insert(0, str(app_dir))
    settings(app_dir, port)
    served = runpy.run_path(str(app_dir / APP))
    served_at(served[SERVER], origin_of(port))
    threading.Thread(target=lambda: served[SERVER].run(host=HOST, port=port), daemon=True).start()
    print(ready(port), flush=True)
    threading.Event().wait()
