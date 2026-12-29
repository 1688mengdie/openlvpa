import os
import requests

BASE = "https://api.twelvedata.com"


def get_token(auth_token=None):
    stored_key = ""
    try:
        from database.broker_keys_db import get_broker_keys
        stored = get_broker_keys("twelvedata")
        stored_key = (stored.api_key or "") if stored else ""
    except Exception:
        pass
    for cand in (os.getenv("BROKER_API_KEY"), auth_token, stored_key, os.getenv("TWELVE_DATA_API_KEY"), os.getenv("TWELVEDATA_API_KEY")):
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
