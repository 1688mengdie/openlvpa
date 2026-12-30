import os
from utils.httpx_client import get_httpx_client

BASE = "https://finnhub.io/api/v1"


def get_token(auth_token=None):
    return (os.getenv("BROKER_API_KEY") or auth_token or "").strip()


def http_json(path, params):
    r = get_httpx_client().get(f"{BASE}{path}", params=params, timeout=15)
    try:
        j = r.json()
    except Exception:
        j = {"error": r.text[:200] or f"HTTP {r.status_code}"}
    if r.status_code >= 400 or (isinstance(j, dict) and j.get("error")):
        msg = j.get("error") if isinstance(j, dict) else None
        raise RuntimeError(msg or f"Finnhub HTTP {r.status_code}")
    return j