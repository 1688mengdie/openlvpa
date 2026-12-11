"""Runs the backend a MiniApp carries.

The identity card beside this module states the program the host starts and the directory it starts that program in; this
module starts it with the staged closure first on the path, so that a host with no package index of its own still runs it.
"""

import json
import os
import runpy
import sys

SOURCE_DIR = os.path.dirname(os.path.abspath(__file__))
PACKAGES = os.path.join(SOURCE_DIR, "python-packages")
CARD = os.path.join(SOURCE_DIR, "..", "meta.json")


def declared():
    with open(CARD, encoding="utf-8") as held:
        return json.load(held)["backend"]


def main():
    backend = declared()
    work_dir = os.path.join(SOURCE_DIR, "..", backend.get("root") or "")
    entry = os.path.join(work_dir, backend["entry"])
    os.chdir(work_dir)
    sys.path[:0] = [PACKAGES, work_dir]
    runpy.run_path(entry, run_name="__main__")


if __name__ == "__main__":
    main()
