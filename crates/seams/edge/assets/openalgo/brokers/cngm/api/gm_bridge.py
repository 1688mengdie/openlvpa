import os
import sys
from datetime import date, datetime
from pathlib import Path

os.environ["PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION"] = "python"

sys.stdout.flush()
_proto_out = os.fdopen(os.dup(1), "w", encoding="utf-8", buffering=1)
_devnull = os.open(os.devnull, os.O_WRONLY)
os.dup2(_devnull, 1)
os.dup2(_devnull, 2)
os.close(_devnull)

import importlib.util
_spec = importlib.util.find_spec("gm")
if _spec is not None and _spec.submodule_search_locations:
    _csdk = Path(list(_spec.submodule_search_locations)[0]) / "csdk"
    if _csdk.is_dir() and hasattr(os, "add_dll_directory"):
        os.add_dll_directory(str(_csdk))

import gm.api as gm


def _default(obj):
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    if isinstance(obj, dict):
        return dict(obj)
    if hasattr(obj, "item"):
        try:
            return obj.item()
        except Exception:
            pass
    if hasattr(obj, "__dict__"):
        return {k: v for k, v in vars(obj).items() if not k.startswith("_")}
    return str(obj)


def _send(payload):
    _proto_out.write(__import__("json").dumps(payload, ensure_ascii=False, default=_default) + "\n")
    _proto_out.flush()


def _check_account(account_id):
    if account_id:
        gm.get_cash(account_id=account_id)


def _dispatch(op, args):
    import json as _json
    args = dict(args or {})
    if op == "set_token":
        gm.set_serv_addr(str(args.get("serv_addr") or os.environ.get("GM_SERV_ADDR") or "127.0.0.1:7001"))
        gm.set_token(str(args["token"]))
        acct = args.get("account_id")
        if acct and acct != "market-only":
            gm.set_account_id(str(acct))
        return True
    if op == "local_token":
        gm.set_serv_addr(str(args.get("serv_addr") or os.environ.get("GM_SERV_ADDR") or "127.0.0.1:7001"))
        raw = str(gm.get_encrypted_token() or "").strip()
        if raw.lower().startswith("bearer "):
            raw = raw[7:].strip()
        return raw or None
    if op == "current":
        return gm.current(**args)
    if op == "history":
        return gm.history(**args)
    if op == "get_cash":
        return gm.get_cash(**args)
    if op == "get_position":
        return gm.get_position(**args)
    if op == "get_instruments":
        return gm.get_instruments(**args)
    if op == "order_volume":
        return gm.order_volume(**args)
    if op == "order_cancel":
        return gm.order_cancel(args["orders"])
    if op == "order_close_all":
        return gm.order_close_all()
    if op == "get_orders":
        _check_account(args.get("account_id"))
        return gm.get_orders()
    if op == "get_unfinished_orders":
        _check_account(args.get("account_id"))
        return gm.get_unfinished_orders()
    if op == "get_execution_reports":
        _check_account(args.get("account_id"))
        return gm.get_execution_reports()
    raise ValueError(f"Unsupported gm bridge op: {op}")


def main():
    import json
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception as exc:
            _send({"ok": False, "error": f"Invalid bridge request: {exc}", "code": None})
            continue
        op = req.get("op")
        if op == "_exit":
            _send({"ok": True, "result": None})
            os._exit(0)
        try:
            _send({"ok": True, "result": _dispatch(op, req.get("args"))})
        except Exception as exc:
            msg = getattr(exc, "message", None) or str(exc)
            _send({"ok": False, "error": msg, "code": getattr(exc, "status", None)})
    os._exit(0)


if __name__ == "__main__":
    main()
