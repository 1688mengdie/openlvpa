import json
import os
import re
import subprocess
from pathlib import Path

from broker.cngm.api import gm_session


def _dotenv_gm_token():
    app_dir = Path(__file__).resolve().parents[3]
    for env_file in (app_dir / ".env", app_dir.parent / "data" / ".env"):
        try:
            lines = env_file.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
        for line in lines:
            s = line.strip()
            if s.startswith("export "):
                s = s[7:].strip()
            k, sep, v = s.partition("=")
            if sep and k.strip() == "GM_TOKEN":
                tok = v.strip().strip('"').strip("'")
                if tok:
                    return tok
    return ""


def _service_token():
    try:
        out = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "Get-CimInstance Win32_Process -Filter \"Name='gmterm-serv.exe'\" | Select-Object -ExpandProperty CommandLine"],
            capture_output=True, text=True, timeout=15, creationflags=0x08000000,
        ).stdout or ""
    except Exception:
        return ""
    m = re.search(r"--token=([0-9a-fA-F]+)", out)
    return m.group(1) if m else ""


def _gm_fallback_token():
    return (os.getenv("GM_TOKEN") or "").strip() or _dotenv_gm_token() or _service_token()


def _credentials():
    api_key = (os.getenv("BROKER_API_KEY") or "").strip()
    api_secret = (os.getenv("BROKER_API_SECRET") or "").strip()
    if not api_key or not api_secret:
        try:
            from database.broker_keys_db import get_broker_keys

            stored = get_broker_keys("cngm")
            if stored is not None:
                api_key = api_key or (stored.api_key or "").strip()
                api_secret = api_secret or (stored.api_secret or "").strip()
        except Exception:
            pass
    api_key = api_key or (os.getenv("GM_TOKEN") or "").strip() or _gm_fallback_token()
    account_id = None if api_secret in ("", "market-only") else api_secret
    return api_key, account_id


def parse_auth_token(auth_token):
    text = str(auth_token or "").strip()
    if text.startswith("{"):
        data = json.loads(text)
        acct = str(data.get("account_id") or "").strip()
        return str(data.get("token") or "").strip(), (None if acct in ("", "market-only") else acct)
    return text, _credentials()[1] if text else None


def authenticate_broker(code=None, *args, **kwargs):
    token, account_id = _credentials()
    if not token:
        return None, "Please enter GM Token for CN GM (Goldminer)"
    try:
        instruments = gm_session.call(
            "get_instruments", {"exchanges": "SHSE,SZSE", "df": False},
            token=token, account_id=account_id, timeout=30,
        ) or []
        if not instruments:
            return None, "GM get_instruments returned no contract metadata for this token"
        if account_id:
            gm_session.call("get_cash", {"account_id": account_id}, token=token, account_id=account_id, timeout=30)
        return token, None
    except Exception as exc:
        return None, getattr(exc, "message", None) or str(exc)


def disconnect_broker(auth_token=None):
    return True
