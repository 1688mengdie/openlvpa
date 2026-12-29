from broker.moex.api.mx_client import block_rows, http_json
from broker.moex.database.contract_store import contract_row, upsert_contracts


def master_contract_download(*args, **kwargs):
    j = http_json("/engines/stock/markets/shares/securities.json", {
        "iss.only": "securities", "securities.columns": "SECID,SHORTNAME,BOARDID",
    })
    rows = {}
    for r in block_rows(j, "securities"):
        sid = str(r.get("SECID") or "").strip()
        if sid:
            rows[sid] = contract_row(sid, "MOEX", str(r.get("SHORTNAME") or sid), sid, 1, "EQUITY", token=sid)
    if not rows:
        raise RuntimeError("MOEX ISS shares securities returned no instruments")
    return upsert_contracts(rows.values())
