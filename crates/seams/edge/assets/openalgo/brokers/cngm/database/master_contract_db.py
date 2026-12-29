from datetime import date

from broker.cngm.database.contract_store import contract_row, upsert_contracts
from broker.cngm.api.auth_api import _credentials
from broker.cngm.api.contract_map import from_gm_symbol

GM_EXCHANGES = "SHSE,SZSE,SHFE,DCE,CZCE,CFFEX,INE,GFEX"


def _fetch_online():
    from broker.cngm.api import gm_session

    token, account_id = _credentials()
    if not token:
        raise RuntimeError("GM Token is required to download GM master contracts")
    return gm_session.call(
        "get_instruments",
        {"exchanges": GM_EXCHANGES, "skip_suspended": True, "df": False},
        token=token, account_id=account_id, timeout=60,
    ) or []


def master_contract_download(*args, **kwargs):
    instruments = _fetch_online()
    rows = {}
    today = date.today().isoformat()
    for inst in instruments:
        if str(inst.get("delisted_date") or "")[:10] < today:
            continue
        gm_sym = str(inst.get("symbol") or "").strip()
        if not gm_sym:
            continue
        local, ex = from_gm_symbol(gm_sym)
        itype_code = int(inst.get("sec_type") or inst.get("sec_type1") or 0)
        itype = {1: "EQUITY", 2: "EQUITY", 3: "INDEX", 4: "FUT", 10: "FUT"}.get(itype_code)
        if itype is None:
            continue
        lotsize = max(1, int(inst.get("trade_n") or 1)) if itype == "FUT" else 100
        rows[(local, ex)] = contract_row(local, ex, inst.get("sec_name") or local, gm_sym, lotsize, itype, token=gm_sym)
    if not rows:
        raise RuntimeError("GM get_instruments returned no active instruments")
    return upsert_contracts(rows.values())
