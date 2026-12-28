from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.cnhistory.api.http_feed import CRYPTO_FALLBACK, http_get


def master_contract_download(*args, **kwargs):
    pairs = []
    try:
        data = http_get("https://api.binance.com/api/v3/exchangeInfo").json()
        for item in data.get("symbols") or []:
            if item.get("quoteAsset") == "USDT" and item.get("status") == "TRADING":
                s = item["symbol"]
                pairs.append((s, s))
    except Exception:
        pairs = []
    if not pairs:
        pairs = [(f"{b}USDT", f"{b}USDT") for b in CRYPTO_FALLBACK]
    return upsert_contracts([contract_row(s, "CRYPTO", s, br, 1, "CRYPTO") for s, br in pairs])
