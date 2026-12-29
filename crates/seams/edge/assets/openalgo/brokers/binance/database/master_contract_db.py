from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.cnhistory.api.http_feed import http_get


def master_contract_download(*args, **kwargs):
    data = http_get("https://api.binance.com/api/v3/exchangeInfo").json()
    pairs = []
    for item in data.get("symbols") or []:
        if item.get("quoteAsset") == "USDT" and item.get("status") == "TRADING":
            s = item["symbol"]
            pairs.append((s, s))
    if not pairs:
        raise RuntimeError("Binance exchangeInfo returned no TRADING USDT symbols")
    return upsert_contracts([contract_row(s, "CRYPTO", s, s, 1, "CRYPTO", token=s) for s, _ in pairs])
