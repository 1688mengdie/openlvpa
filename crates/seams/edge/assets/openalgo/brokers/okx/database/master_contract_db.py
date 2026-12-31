from broker._shared.contract_store import contract_row, upsert_contracts
from broker._shared.http_feed import http_get


def master_contract_download(*args, **kwargs):
    payload = http_get("https://www.okx.com/api/v5/public/instruments", {"instType": "SWAP"}).json()
    if str(payload.get("code")) != "0":
        raise RuntimeError(f"OKX instruments failed: {payload.get('msg') or payload}")
    rows = []
    for item in payload.get("data") or []:
        if item.get("quoteCcy") == "USDT" and item.get("settleCcy") == "USDT" and item.get("state") == "live":
            iid = item["instId"]
            s = iid.replace("-SWAP", "").replace("-", "")
            rows.append(contract_row(s, "CRYPTO", s, iid, 1, "perpetual", token=s, tick_size=float(item.get("tickSz") or 0.01)))
    if not rows:
        raise RuntimeError("OKX public instruments returned no live USDT SWAP instruments")
    return upsert_contracts(rows)
