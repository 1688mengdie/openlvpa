from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.moex.api.mx_client import block_rows, board_json


def master_contract_download(*args, **kwargs):
    j = board_json("/securities.json", {"iss.only": "securities", "securities.columns": "SECID,SHORTNAME"})
    rows = []
    for r in block_rows(j, "securities"):
        sid = str(r.get("SECID") or "").strip()
        if sid:
            rows.append(contract_row(sid, "MOEX", str(r.get("SHORTNAME") or sid), sid, 1, "EQUITY", token=sid))
    if not rows:
        raise RuntimeError("MOEX ISS securities returned no TQBR instruments")
    return upsert_contracts(rows)
