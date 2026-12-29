from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.cnhistory.api.http_feed import http_get


def master_contract_download(*args, **kwargs):
    pairs = []
    cursor = None
    for _ in range(20):
        params = {"category": "linear", "limit": 1000}
        if cursor:
            params["cursor"] = cursor
        payload = http_get("https://api.bybit.com/v5/market/instruments-info", params).json()
        if payload.get("retCode") not in (0, None):
            raise RuntimeError(f"Bybit instruments-info failed: {payload.get('retMsg')}")
        res = payload.get("result") or {}
        for item in res.get("list") or []:
            if item.get("quoteCoin") == "USDT" and item.get("status") == "Trading":
                s = item["symbol"]
                pairs.append((s, s))
        cursor = res.get("nextPageCursor")
        if not cursor:
            break
    if not pairs:
        raise RuntimeError("Bybit instruments-info returned no Trading USDT symbols")
    return upsert_contracts([contract_row(s, "CRYPTO", s, s, 1, "CRYPTO", token=s) for s, _ in pairs])
