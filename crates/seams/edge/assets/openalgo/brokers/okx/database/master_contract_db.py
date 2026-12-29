from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.cnhistory.api.http_feed import CRYPTO_FALLBACK, http_get


def master_contract_download(*args, **kwargs):
    pairs = []
    try:
        payload = http_get("https://www.okx.com/api/v5/public/instruments", {"instType": "SPOT"}).json()
        for item in payload.get("data") or []:
            if item.get("quoteCcy") == "USDT" and item.get("state") == "live":
                iid = item["instId"]
                pairs.append((iid.replace("-", ""), iid))
    except Exception:
        pairs = []
    if not pairs:
        pairs = [(f"{b}USDT", f"{b}-USDT") for b in CRYPTO_FALLBACK]
    return upsert_contracts([contract_row(s, "CRYPTO", s, br, 1, "CRYPTO") for s, br in pairs])
