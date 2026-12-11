"""Runs the backend a MiniApp carries.

The manifest beside this module states the program the identity card names and the closure it installs; this module
starts that program from the directory the app stands in, with the closure's packages first on the path and a port of
its own, so that a second host opening the same app contends with nobody.
"""

import json
import os
import runpy
import socket
import sys

SOURCE_DIR = os.path.dirname(os.path.abspath(__file__))
PACKAGES = os.path.join(SOURCE_DIR, "python-packages")
MANIFEST = os.path.join(SOURCE_DIR, "backend.json")
PORT_ENV = "FLASK_PORT"


def program_of(work_dir):
    with open(MANIFEST, encoding="utf-8") as card:
        held = json.load(card)
    entry = held.get("entry")
    if not entry:
        raise SystemExit(f"{MANIFEST} names no backend entry, and the one program this MiniApp runs is the one it names")
    return os.path.join(work_dir, entry), held.get("requirements")


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as bound:
        bound.bind(("127.0.0.1", 0))
        return bound.getsockname()[1]


def main():
    work_dir = os.path.join(SOURCE_DIR, "..")
    entry, requirements = program_of(work_dir)
    os.chdir(work_dir)
    sys.path[:0] = [PACKAGES, work_dir]
    if requirements:
        import closure

        closure.install(os.path.join(work_dir, requirements), PACKAGES)
    os.environ[PORT_ENV] = str(free_port())
    runpy.run_path(entry, run_name="__main__")


if __name__ == "__main__":
    main()
