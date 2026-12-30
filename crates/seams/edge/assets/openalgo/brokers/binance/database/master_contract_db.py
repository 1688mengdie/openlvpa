from broker._shared.contract_store import contract_row, sync_crypto_perp_contracts, upsert_contracts
from broker.binance.api.http_feed import http_get


def master_contract_download(*args, **kwargs):
    data = http_get("https://api.binance.com/api/v3/exchangeInfo").json()
    pairs = []
    for item in data.get("symbols") or []:
        if item.get("quoteAsset") == "USDT" and item.get("status") == "TRADING":
            s = item["symbol"]
            pairs.append((s, s))
    if not pairs:
        raise RuntimeError("Binance exchangeInfo returned no TRADING USDT symbols")
    n = upsert_contracts([contract_row(s, "CRYPTO", s, s, 1, "CRYPTO", token=s) for s, _ in pairs])
    n += sync_crypto_perp_contracts(lambda url: http_get(url).json())
    return n
