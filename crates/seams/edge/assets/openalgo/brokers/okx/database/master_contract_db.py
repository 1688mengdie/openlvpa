from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.cnhistory.api.http_feed import http_get


def master_contract_download(*args, **kwargs):
    payload = http_get("https://www.okx.com/api/v5/public/instruments", {"instType": "SPOT"}).json()
    if str(payload.get("code")) != "0":
        raise RuntimeError(f"OKX instruments failed: {payload.get('msg') or payload}")
    rows = []
    for item in payload.get("data") or []:
        if item.get("quoteCcy") == "USDT" and item.get("state") == "live":
            iid = item["instId"]
            s = iid.replace("-", "")
            rows.append(contract_row(s, "CRYPTO", s, iid, 1, "CRYPTO", token=iid))
    if not rows:
        raise RuntimeError("OKX public instruments returned no live USDT SPOT instruments")
    return upsert_contracts(rows)
