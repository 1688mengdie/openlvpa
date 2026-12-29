import os
import requests

BASE = "https://finnhub.io/api/v1"


def get_token(auth_token=None):
    for cand in (os.getenv("BROKER_API_KEY"), auth_token):
        s = (cand or "").strip()
        if s and s.lower() not in ("-", "public"):
            return s
    return ""


def http_json(path, params):
    r = requests.get(f"{BASE}{path}", params=params, timeout=(5, 15))
    try:
        j = r.json()
    except Exception:
        j = {"error": r.text[:200] or f"HTTP {r.status_code}"}
    if r.status_code >= 400 or (isinstance(j, dict) and j.get("error")):
        msg = j.get("error") if isinstance(j, dict) else None
        raise RuntimeError(msg or f"Finnhub HTTP {r.status_code}")
    return j
