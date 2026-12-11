"""Runs the backend a MiniApp carries.

The tree the host starts stands whole beside this module: `app.py` runs with the directory the card names as its working
directory and with the closure staged beside this module first on its path, so a host carrying no package index of its own
still runs it.
"""

import json
import os
import runpy
import sys

SOURCE_DIR = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.path.normpath(os.path.join(SOURCE_DIR, ".."))
CARD = os.path.join(APP_DIR, "meta.json")
CLOSURE = "python-packages"


def declared():
    with open(CARD, encoding="utf-8") as held:
        return json.load(held)["chrome"]["backend"]


def main():
    backend = declared()
    work_dir = os.path.normpath(os.path.join(APP_DIR, backend["root"]))
    entry = os.path.normpath(os.path.join(work_dir, backend["entry"]))
    if not os.path.isfile(entry):
        raise SystemExit(f"openalgo backend entry {entry} stands nowhere, and the card states it as {backend['entry']!r}")
    os.chdir(work_dir)
    sys.path[:0] = [os.path.join(APP_DIR, CLOSURE), work_dir]
    runpy.run_path(entry, run_name="__main__")


if __name__ == "__main__":
    main()
