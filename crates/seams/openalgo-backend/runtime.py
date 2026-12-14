"""Runs the openalgo server this product carries, on the interpreter this product carries, for the page it serves."""

import os
import shutil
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

# What the page the host serves reaches the server it is not served from: one origin, and the policy the server states of the
# page, opened where that page differs from the server's own: an inline script and style, a picture and a font carried in the
# document, and calls, sockets and streams made at the origin that page stands on.
SETTINGS = {
    "CORS_ENABLED": "TRUE",
    "CORS_ALLOWED_ORIGINS": "{origin}",
    "CORS_ALLOW_CREDENTIALS": "TRUE",
    "CORS_ALLOWED_HEADERS": "Content-Type, X-CSRFToken",
    "CSP_SCRIPT_SRC": "'self' 'unsafe-inline' https://cdn.socket.io",
    "CSP_STYLE_SRC": "'self' 'unsafe-inline' https",
    "CSP_IMG_SRC": "'self' data: blob: https:",
    "CSP_FONT_SRC": "'self' data: https:",
    "CSP_CONNECT_SRC": "'self' {origin} {sockets}",
    "CSP_MEDIA_SRC": "'self' {origin} blob: {sockets}",
    "CSP_WORKER_SRC": "'self' blob:",
    "CSP_FRAME_ANCESTORS": "{origin}",
}


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as held:
        held.bind((HOST, 0))
        return held.getsockname()[1]


def origin_of(port: int) -> str:
    return f"http://{HOST}:{port}"


def settings_of(port: int) -> dict:
    origin = origin_of(port)
    return {name: value.format(origin=origin, sockets=origin.replace("http://", "ws://", 1) + " wss: ws:") for name, value in SETTINGS.items()}


def python_command() -> str:
    """The interpreter this product carries: the one the host finds on the managed runtime path it hands every launch."""
    command = shutil.which("python3") or shutil.which("python")
    if command is None:
        raise RuntimeError("this host hands no managed python over, and the server this product carries runs on one")
    return command


def start(app_dir: Path, port: int) -> None:
    environment = dict(os.environ)
    environment.update(settings_of(port))
    environment.update({"FLASK_HOST_IP": HOST, "FLASK_PORT": str(port), "FLASK_DEBUG": "False"})
    subprocess.Popen([python_command(), APP], cwd=str(app_dir), env=environment)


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
    app_dir = Path(sys.argv[1])
    port = free_port()
    start(app_dir, port)
    print(wait(port), flush=True)
