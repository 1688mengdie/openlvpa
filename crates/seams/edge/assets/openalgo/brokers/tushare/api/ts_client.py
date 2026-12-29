import os
from datetime import datetime
from zoneinfo import ZoneInfo

import requests

URL = "https://api.tushare.pro"
TZ_SH = ZoneInfo("Asia/Shanghai")


def get_token(auth_token=None):
    stored_key = ""
    try:
        from database.broker_keys_db import get_broker_keys
        stored = get_broker_keys("tushare")
        stored_key = (stored.api_key or "") if stored else ""
    except Exception:
        pass
    for cand in (os.getenv("BROKER_API_KEY"), auth_token, stored_key, os.getenv("TUSHARE_TOKEN")):
        s = (cand or "").strip()
        if s and s.lower() not in ("-", "public"):
            return s
    return ""


def call(api_name, params, fields="", token=None, auth_token=None):
    tok = token or get_token(auth_token)
    if not tok:
        raise ValueError("Tushare token is required in Broker Configuration")
    r = requests.post(URL, json={"api_name": api_name, "token": tok, "params": params, "fields": fields}, timeout=(5, 15))
    r.raise_for_status()
    j = r.json()
    if j.get("code") != 0:
        raise RuntimeError(j.get("msg") or f"Tushare error code {j.get('code')}")
    data = j.get("data") or {}
    cols = data.get("fields") or []
    return [dict(zip(cols, row)) for row in (data.get("items") or [])]


def ts_code(symbol, exchange):
    s = str(symbol).strip().upper()
    if "." in s:
        return s
    return f"{s}.{'SH' if str(exchange).upper() == 'SH' else 'SZ'}"


def parse_ts(v):
    s = str(v).strip()
    if s[:8].isdigit() and len(s) >= 8 and "-" not in s[:10]:
        fmt = "%Y%m%d%H%M%S" if len(s) >= 14 else "%Y%m%d"
        dt = datetime.strptime(s[:14] if len(s) >= 14 else s[:8], fmt)
    else:
        dt = datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S")
    return int(dt.replace(tzinfo=TZ_SH).timestamp())
