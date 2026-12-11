"""Installs the closure ``requirements.txt`` states, and starts the backend on it.

The closure is the names that file states: a pin is the version one release of the file resolved to, not the package
the closure runs on, so the installer resolves each name itself.
"""

import os
import subprocess
import sys

SOURCE_DIR = os.path.dirname(os.path.abspath(__file__))
PACKAGES = os.path.join(SOURCE_DIR, "python-packages")

CLAUSES = ("===", "==", "~=", "!=", "<=", ">=", "<", ">")


def closure_of(text):
    named = []
    for row in text.splitlines():
        stated = row.split(" #")[0].split(";")[0].split("@")[0].strip()
        if not stated or stated.startswith("#") or stated.startswith("-"):
            continue
        cuts = [stated.index(clause) for clause in CLAUSES if clause in stated]
        if cuts:
            stated = stated[: min(cuts)]
        name = stated.split("[")[0].strip().lower()
        if name and name not in named:
            named.append(name)
    if not named:
        raise SystemExit(f"{SOURCE_DIR} names no package, and the closure a backend runs on is the one it reads")
    return named


def install(requirements, packages=PACKAGES):
    with open(requirements, encoding="utf-8") as card:
        names = closure_of(card.read())
    os.makedirs(packages, exist_ok=True)
    installed = subprocess.run(
        [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "--target", packages, *names]
    )
    if installed.returncode != 0:
        raise SystemExit(f"installing the closure {requirements} names failed with {installed.returncode}")


def main():
    install(sys.argv[1])
    sys.argv = sys.argv[:1]
    import backend

    backend.main()


if __name__ == "__main__":
    main()
