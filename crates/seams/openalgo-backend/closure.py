"""The closure ``requirements.txt`` names, staged into the app when the product is made.

The closure is the names that file states and nothing else: a pin the file carries is the version one release of it
resolved to, so the name stands stated once and the version is read off the file as it stands.
"""

import os

SOURCE_DIR = os.path.dirname(os.path.abspath(__file__))
PACKAGES = os.path.join(SOURCE_DIR, "python-packages")

CLAUSES = ("===", "==", "~=", "!=", "<=", ">=", "<", ">", ";", "@")


def closure_of(text):
    named = []
    for row in text.splitlines():
        stated = row.split(" #")[0].strip()
        if not stated or stated.startswith("#") or stated.startswith("-"):
            continue
        cuts = [stated.index(clause) for clause in CLAUSES if clause in stated]
        if cuts:
            stated = stated[: min(cuts)]
        name = stated.strip().split("[")[0].strip().lower()
        if name and name not in named:
            named.append(name)
    if not named:
        raise SystemExit(f"{SOURCE_DIR} names no package, and the closure a backend runs on is the one it reads")
    return named
