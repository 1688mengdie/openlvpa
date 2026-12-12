"""Runs the openalgo server this product carries, on the interpreter this product carries, for the page it serves."""

import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

APP = "app.py"

HOST = "127.0.0.1"

READY = "/auth/csrf-token"

SITE_PACKAGES = "site-packages"

# What the page the host serves reaches the server it is not served from: one origin, stated once.
SETTINGS = {
    "CORS_ENABLED": "TRUE",
    "CORS_ALLOWED_ORIGINS": "{origin}",
    "CORS_ALLOW_CREDENTIALS": "TRUE",
    "CORS_ALLOWED_HEADERS": "Content-Type, X-CSRFToken",
    "CSP_ENABLED": "FALSE",
}


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as held:
        held.bind((HOST, 0))
        return held.getsockname()[1]


def origin_of(port: int) -> str:
    return f"http://{HOST}:{port}"


def interpreter_of(payload: Path) -> Path:
    """The interpreter the deps of this payload were installed for: the one directory their own record stands in."""
    for record in (payload / "lib").glob(f"python*/{SITE_PACKAGES}"):
        held = payload / "bin" / f"python{record.parent.name.removeprefix('python')}"
        if held.is_file():
            return held
    raise RuntimeError(f"{payload} carries no interpreter laid for the deps in it, and the server this product carries runs on it")

def start(payload: Path, app_dir: Path, port: int) -> None:
    environment = dict(os.environ)
    environment.update({name: value.format(origin=origin_of(port)) for name, value in SETTINGS.items()})
    environment.update({"FLASK_HOST_IP": HOST, "FLASK_PORT": str(port), "FLASK_DEBUG": "False"})
    subprocess.Popen([str(interpreter_of(payload)), APP], cwd=str(app_dir), env=environment)


def wait(port: int, timeout: float = 180.0) -> str:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{origin_of(port)}{READY}", timeout=1.0):
                return origin_of(port)
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)
    raise TimeoutError(f"the server on {origin_of(port)} answers nothing after {timeout}s")


if __name__ == "__main__":
    payload, app_dir = Path(sys.argv[1]), Path(sys.argv[2])
    port = free_port()
    start(payload, app_dir, port)
    print(wait(port), flush=True)
