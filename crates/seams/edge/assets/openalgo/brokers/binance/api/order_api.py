import hashlib
import hmac
import os
import time
from types import SimpleNamespace
from urllib.parse import urlencode

from broker.cnhistory.api.http_feed import SESSION, make_order_api

globals().update(make_order_api("binance", "Binance Crypto"))

_PLACEHOLDER = {"", "public", "-", "market-only"}


def _keys():
    api_key = os.getenv("BINANCE_API_KEY", "")
    api_secret = os.getenv("BINANCE_API_SECRET", "")
    try:
        from database.broker_keys_db import get_broker_keys
        stored = get_broker_keys("binance")
        if stored is not None:
            api_key = api_key or (stored.api_key or "")
            api_secret = api_secret or (stored.api_secret or "")
    except Exception:
        pass
    return api_key.strip(), api_secret.strip()


def place_order_api(data, auth):
    api_key, api_secret = _keys()
    if api_key in _PLACEHOLDER or api_secret in _PLACEHOLDER:
        return SimpleNamespace(status=400), {"status": "error", "message": "未配置 Binance API Key/Secret，仅行情模式，不支持下单"}, None
    side = str(data.get("action", "BUY")).upper()
    pricetype = str(data.get("pricetype", "MARKET")).upper()
    params = {
        "symbol": str(data.get("symbol", "")).upper(),
        "side": side,
        "type": "LIMIT" if pricetype == "LIMIT" else "MARKET",
        "quantity": data.get("quantity", 0),
        "timestamp": int(time.time() * 1000),
        "recvWindow": 10000,
    }
    if params["type"] == "LIMIT":
        params["price"] = data.get("price", 0)
        params["timeInForce"] = "GTC"
    qs = urlencode(params)
    sig = hmac.new(api_secret.encode("utf-8"), qs.encode("utf-8"), hashlib.sha256).hexdigest()
    resp = SESSION.post(
        f"https://api.binance.com/api/v3/order?{qs}&signature={sig}",
        headers={"X-MBX-APIKEY": api_key}, timeout=(5, 15),
    )
    try:
        body = resp.json()
    except Exception:
        body = {"status": "error", "message": resp.text}
    order_id = str(body.get("orderId")) if resp.status_code == 200 and body.get("orderId") is not None else None
    return SimpleNamespace(status=resp.status_code), body, order_id
