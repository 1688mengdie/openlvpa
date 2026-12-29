from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.twelvedata.api.td_client import get_token, http_json


def master_contract_download(*args, **kwargs):
    tok = get_token()
    if not tok:
        raise RuntimeError("Twelve Data API key is required to download master contracts")
    j = http_json("/stocks", {"country": "United States", "apikey": tok})
    items = j.get("data") or []
    rows = []
    for it in items:
        s = str(it.get("symbol") or "").strip()
        if s and re_full_ticker(s):
            rows.append(contract_row(s, "US", it.get("name") or s, s, 1, "EQUITY", token=s))
    if not rows:
        raise RuntimeError("Twelve Data /stocks returned no US stock instruments")
    return upsert_contracts(rows)


def re_full_ticker(s):
    return s.replace("-", "").isalnum() and "/" not in s and "." not in s
