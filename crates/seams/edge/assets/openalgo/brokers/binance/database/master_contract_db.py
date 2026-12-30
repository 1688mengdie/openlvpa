from broker._shared.contract_store import sync_crypto_perp_contracts
from broker.binance.api.http_feed import http_get


def master_contract_download(*args, **kwargs):
    return sync_crypto_perp_contracts(lambda url: http_get(url).json())
