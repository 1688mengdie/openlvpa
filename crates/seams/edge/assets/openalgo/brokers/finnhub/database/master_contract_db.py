from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.finnhub.api.fh_client import get_token, http_json


def master_contract_download(*args, **kwargs):
    tok = get_token()
    if not tok:
        raise RuntimeError("Finnhub API token is required to download master contracts")
    items = http_json("/stock/symbol", {"exchange": "US", "token": tok})
    rows = []
    for it in items if isinstance(items, list) else []:
        s = str(it.get("symbol") or "").strip()
        if s and "." not in s and "/" not in s:
            rows.append(contract_row(s, "US", it.get("description") or s, s, 1, "EQUITY", token=s))
    if not rows:
        raise RuntimeError("Finnhub /stock/symbol returned no US symbols")
    return upsert_contracts(rows)
