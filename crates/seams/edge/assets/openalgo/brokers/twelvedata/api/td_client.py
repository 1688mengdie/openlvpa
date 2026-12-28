import os
import requests

BASE = "https://api.twelvedata.com"


def get_token(auth_token=None):
    for cand in (os.getenv("BROKER_API_KEY"), auth_token):
        s = (cand or "").strip()
        if s and s.lower() not in ("-", "public"):
            return s
    return ""


def http_json(path, params):
    r = requests.get(f"{BASE}{path}", params=params, timeout=(5, 15))
    j = r.json()
    if r.status_code >= 400 or j.get("status") != "ok" and "message" in j:
        raise RuntimeError(j.get("message") or f"TwelveData HTTP {r.status_code}")
    return j
