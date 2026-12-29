import hmac
import importlib
import json
import math
import os
import urllib.error
import urllib.request
from pathlib import Path

from flask import Blueprint, jsonify, request, session

from database.auth_db import Auth, decrypt_token, get_auth_token_broker, verify_api_key
from services.search_service import search_symbols
from services.symbol_service import get_symbol_info
from utils.constants import SUPPORTED_INTERVALS

bp = Blueprint("lvpa_internal", __name__, url_prefix="/lvpa-internal")
PRIORITY = {"cnquotes": 0, "pytdx": 1, "cngm": 2, "cntqsdk": 3, "cnhistory": 9}
PUBLIC_BROKERS = {"cnquotes", "pytdx", "cnhistory", "baostock", "yfinance", "stooq", "twelvedata", "finnhub", "moex"}
_TOKEN_BROKERS = {"cntqsdk", "cngm"}


def post_internal(path, payload, timeout=10):
    runtime_file = Path(__file__).resolve().parents[3] / "openalgo-runtime.json"
    info = json.loads(runtime_file.read_text(encoding="utf-8"))
    port = int(info.get("port") or 0)
    token = os.environ.get("LVPA_DATA_TOKEN") or str(info.get("data_token") or "")
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-LVPA-Data-Token": token},
        method="POST",
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Internal market API HTTP {exc.code}: {detail}") from exc


@bp.before_request
def _guard():
    expected = os.environ.get("LVPA_DATA_TOKEN") or ""
    given = request.headers.get("X-LVPA-Data-Token", "")
    if not expected or not hmac.compare_digest(given, expected):
        return jsonify({"status": "error", "code": "LVPA_DATA_UNAUTHORIZED", "message": "LVPA_DATA_UNAUTHORIZED"}), 401
    return None


def _user_name(body):
    if body.get("name"):
        return str(body["name"])
    apikey = body.get("apikey")
    if apikey:
        name = verify_api_key(apikey)
        if name:
            return name
    return session.get("user") or session.get("user_session_key")


def _plugin_exchanges():
    out = {}
    for p in Path(__file__).resolve().parents[1].glob("*/plugin.json"):
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            out[p.parent.name] = {str(x).upper() for x in data.get("supported_exchanges") or []}
        except Exception:
            continue
    return out


def _broker_token(broker, user_name):
    row = Auth.query.filter_by(name=user_name, broker=broker, is_revoked=False).first()
    if row is None:
        return None, None
    token = decrypt_token(row.auth) if row.auth else None
    feed_token = decrypt_token(row.feed_token) if row.feed_token else None
    return token, feed_token


def _active_broker(user_name):
    row = Auth.query.filter_by(name=user_name, is_revoked=False).first()
    return row.broker if row is not None else None


def _pick_broker(exchange, user_name, explicit=None):
    ex = str(exchange or "").strip().upper()
    ex_map = _plugin_exchanges()
    if explicit:
        name = str(explicit).strip().lower()
        if ex not in ex_map.get(name, set()):
            return None, None, None
        token, feed_token = _broker_token(name, user_name) if user_name else (None, None)
        return name, token, feed_token
    active = _active_broker(user_name) if user_name else None
    candidates = [b for b, exs in ex_map.items() if ex in exs]
    candidates.sort(key=lambda b: (0 if b == active else 1, PRIORITY.get(b, 5), b))
    for name in candidates:
        token, feed_token = _broker_token(name, user_name) if user_name else (None, None)
        if token or name in PUBLIC_BROKERS:
            return name, token, feed_token
    return None, None, None


def _handler(broker, token, feed_token=None, user_id=None):
    module = importlib.import_module(f"broker.{broker}.api.data")
    init = module.BrokerData.__init__
    argc = init.__code__.co_argcount if hasattr(init, "__code__") else 2
    if argc > 3:
        return module.BrokerData(token, feed_token, user_id)
    if argc > 2:
        return module.BrokerData(token, feed_token)
    return module.BrokerData(token)


def _clean_records(df):
    records = df.to_dict(orient="records")
    out = []
    for rec in records:
        row = {}
        for k, v in rec.items():
            if v is None or (isinstance(v, float) and math.isnan(v)):
                row[k] = None
            else:
                row[k] = v.item() if hasattr(v, "item") else v
        out.append(row)
    return out


def _run_market(kind, body, user_name):
    explicit = body.get("broker")
    if kind == "multiquotes":
        items = body.get("symbols")
        if not isinstance(items, list) or not items or not all(isinstance(it, dict) and it.get("symbol") and it.get("exchange") for it in items):
            return {"status": "error", "message": "LVPA_SYMBOLS_REQUIRED"}, 400
        grouped = {}
        for it in items:
            ex = str(it["exchange"]).strip().upper()
            bname, token, feed_token = _pick_broker(ex, user_name, explicit)
            if not bname:
                return {"status": "error", "message": f"LVPA_DATA_EXCHANGE_UNSUPPORTED:{ex}"}, 400
            grouped.setdefault((bname, token, feed_token), []).append({"symbol": str(it["symbol"]), "exchange": ex})
        results = []
        for (bname, token, feed_token), group in grouped.items():
            handler = _handler(bname, token, feed_token)
            if hasattr(handler, "get_multiquotes"):
                results.extend(handler.get_multiquotes(group))
            else:
                for item in group:
                    try:
                        results.append({"symbol": item["symbol"], "exchange": item["exchange"], "data": handler.get_quotes(item["symbol"], item["exchange"])})
                    except Exception as exc:
                        results.append({"symbol": item["symbol"], "exchange": item["exchange"], "error": str(exc)})
        return {"status": "success", "results": results}, 200

    symbol = str(body.get("symbol") or "").strip()
    exchange = str(body.get("exchange") or "").strip().upper()
    if not symbol or not exchange:
        return {"status": "error", "message": "LVPA_DATA_SYMBOL_REQUIRED"}, 400
    if kind == "history":
        interval = str(body.get("interval") or "").strip()
        if interval not in SUPPORTED_INTERVALS or not body.get("start_date") or not body.get("end_date"):
            return {"status": "error", "message": "LVPA_HISTORY_PARAMS_INVALID"}, 400
    bname, token, feed_token = _pick_broker(exchange, user_name, explicit)
    if not bname or (bname in _TOKEN_BROKERS and not token):
        supported = any(exchange in exs for exs in _plugin_exchanges().values()) and (not explicit or exchange in _plugin_exchanges().get(str(explicit).lower(), set()))
        msg = f"LVPA_BROKER_NOT_LOGGED_IN:{exchange}" if supported else f"LVPA_DATA_EXCHANGE_UNSUPPORTED:{exchange}"
        return {"status": "error", "message": msg}, (401 if supported else 400)
    try:
        handler = _handler(bname, token, feed_token)
        if kind == "history":
            df = handler.get_history(symbol, exchange, interval, body.get("start_date"), body.get("end_date"))
            import pandas as pd
            if not isinstance(df, pd.DataFrame):
                return {"status": "error", "message": "Invalid history data format"}, 500
            if "oi" not in df.columns:
                df["oi"] = 0
            return {"status": "success", "data": _clean_records(df)}, 200
        if kind == "quotes":
            return {"status": "success", "data": handler.get_quotes(symbol, exchange)}, 200
        return {"status": "success", "data": handler.get_depth(symbol, exchange)}, 200
    except ValueError as exc:
        return {"status": "error", "message": str(exc)}, 400
    except Exception as exc:
        return {"status": "error", "message": str(exc)}, 500


@bp.route("/market/<kind>", methods=["POST"])
def market(kind):
    body = request.get_json(silent=True) or {}
    user_name = _user_name(body)
    if not user_name:
        return jsonify({"status": "error", "message": "LVPA_INTERNAL_USER_REQUIRED"}), 401
    if kind not in ("history", "quotes", "depth", "multiquotes"):
        return jsonify({"status": "error", "message": "LVPA_DATA_NOT_FOUND"}), 404
    payload, code = _run_market(kind, body, user_name)
    return jsonify(payload), code


@bp.route("/search", methods=["POST"])
def search():
    body = request.get_json(silent=True) or {}
    query = str(body.get("query") or "").strip()
    if not query:
        return jsonify({"status": "error", "message": "Query parameter is required"}), 400
    apikey = body.get("apikey")
    if apikey and not verify_api_key(apikey):
        return jsonify({"status": "error", "message": "Invalid openalgo apikey"}), 403
    payload, code = search_symbols(query=query, exchange=body.get("exchange") or None, api_key=apikey)
    return jsonify(payload), code


@bp.route("/symbol", methods=["POST"])
def symbol():
    body = request.get_json(silent=True) or {}
    if not body.get("symbol") or not body.get("exchange"):
        return jsonify({"status": "error", "message": "Symbol and exchange are required"}), 400
    apikey = body.get("apikey")
    if apikey and verify_api_key(apikey):
        _, _, bname = get_auth_token_broker(apikey)
        payload, code = get_symbol_info(symbol=str(body["symbol"]), exchange=str(body["exchange"]), auth_token="internal", broker=bname or "cn")
    else:
        payload, code = get_symbol_info(symbol=str(body["symbol"]), exchange=str(body["exchange"]))
    return jsonify(payload), code
