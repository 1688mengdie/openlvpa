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
            step = float(item["lotSz"]) if item.get("lotSz") not in (None, "") else None
            ct_val = float(item["ctVal"]) if item.get("ctVal") not in (None, "") else None
            lotsize = step * ct_val if (step is not None and ct_val is not None) else step
            tick = float(item["tickSz"]) if item.get("tickSz") not in (None, "") else 0.01
            rows.append(contract_row(s, "CRYPTO", s, iid, lotsize, "PERPFUT", token=s, tick_size=tick, brexchange="OKX", contract_value=ct_val))
    if not rows:
        raise RuntimeError("OKX public instruments returned no live USDT SWAP instruments")
    return upsert_contracts(rows, prune_crypto=True, brexchange="OKX")
