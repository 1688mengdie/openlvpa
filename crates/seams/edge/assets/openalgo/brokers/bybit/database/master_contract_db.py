from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.cnhistory.api.http_feed import CRYPTO_FALLBACK, http_get


def master_contract_download(*args, **kwargs):
    pairs = []
    cursor = None
    try:
        for _ in range(5):
            params = {"category": "linear", "limit": 1000}
            if cursor:
                params["cursor"] = cursor
            payload = http_get("https://api.bybit.com/v5/market/instruments-info", params).json()
            res = payload.get("result") or {}
            for item in res.get("list") or []:
                if item.get("quoteCoin") == "USDT" and item.get("status") == "Trading":
                    s = item["symbol"]
                    pairs.append((s, s))
            cursor = res.get("nextPageCursor")
            if not cursor:
                break
    except Exception:
        pairs = []
    if not pairs:
        pairs = [(f"{b}USDT", f"{b}USDT") for b in CRYPTO_FALLBACK]
    return upsert_contracts([contract_row(s, "CRYPTO", s, br, 1, "CRYPTO") for s, br in pairs])
