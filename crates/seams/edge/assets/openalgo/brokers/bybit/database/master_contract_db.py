from broker._shared.contract_store import contract_row, upsert_contracts
from broker._shared.http_feed import http_get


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
            if item.get("quoteCoin") == "USDT" and item.get("status") == "Trading" and item.get("contractType", "PERPETUAL") == "PERPETUAL":
                s = item["symbol"]
                lot = item.get("lotSizeFilter") or {}
                price = item.get("priceFilter") or {}
                step = float(lot["qtyStep"]) if lot.get("qtyStep") not in (None, "") else None
                tick = float(price["tickSize"]) if price.get("tickSize") not in (None, "") else None
                pairs.append((s, step, tick))
        cursor = res.get("nextPageCursor")
        if not cursor:
            break
    if not pairs:
        raise RuntimeError("Bybit instruments-info returned no Trading USDT symbols")
    return upsert_contracts(
        [contract_row(s, "CRYPTO", s, s, step, "PERPFUT", token=s, tick_size=tick or 0.01, brexchange="BYBIT") for s, step, tick in pairs],
        prune_crypto=True, brexchange="BYBIT",
    )
