import os
from utils.httpx_client import get_httpx_client

BASE = "https://api.twelvedata.com"


def get_token(auth_token=None):
    return (os.getenv("BROKER_API_KEY") or auth_token or "").strip()


def http_json(path, params):
    r = get_httpx_client().get(f"{BASE}{path}", params=params, timeout=15)
    j = r.json()
    if r.status_code >= 400 or j.get("status") != "ok" and "message" in j:
        raise RuntimeError(j.get("message") or f"TwelveData HTTP {r.status_code}")
    return j