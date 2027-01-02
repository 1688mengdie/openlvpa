from datetime import date, datetime

from broker._shared.contract_store import contract_row, upsert_contracts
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


def _positive_num(value):
    try:
        f = float(value)
        return f if f > 0 and f == f else None
    except (TypeError, ValueError):
        return None


def _expiry_str(value):
    if isinstance(value, datetime):
        return value.strftime("%d-%b-%y").upper()
    raw = str(value or "").strip()[:10]
    if not raw:
        return ""
    try:
        return date.fromisoformat(raw).strftime("%d-%b-%y").upper()
    except ValueError:
        return ""


def _board_lotsize(board):
    board_str = str(board or "").strip().lower()
    if "kcb" in board_str or "star" in board_str or "??" in str(board):
        return 200
    return 100


def master_contract_download(*args, **kwargs):
    instruments = _fetch_online()
    rows = {}
    today = date.today().isoformat()
    for inst in instruments:
        if str(inst.get("delisted_date") or "")[:10] < today and str(inst.get("delisted_date") or "")[:10]:
            continue
        gm_sym = str(inst.get("symbol") or "").strip()
        if not gm_sym:
            continue
        local, ex = from_gm_symbol(gm_sym)
        itype_code = int(inst.get("sec_type") or inst.get("sec_type1") or 0)
        itype = {1: "EQUITY", 2: "EQUITY", 3: "INDEX", 4: "FUT", 10: "FUT"}.get(itype_code)
        if itype is None:
            continue
        trade_n = _positive_num(inst.get("trade_n"))
        mult = _positive_num(inst.get("multiplier"))
        if itype == "FUT":
            lotsize = trade_n
            contract_value = mult or trade_n
        else:
            lotsize = trade_n or _board_lotsize(inst.get("board"))
            contract_value = lotsize
        row = contract_row(
            local, ex, inst.get("sec_name") or local, gm_sym, lotsize, itype,
            token=gm_sym, tick_size=_positive_num(inst.get("price_tick")) or 0.01,
        )
        row["expiry"] = _expiry_str(inst.get("delisted_date")) if itype == "FUT" else ""
        row["contract_value"] = contract_value
        rows[(local, ex)] = row
    if not rows:
        raise RuntimeError("GM get_instruments returned no active instruments")
    return upsert_contracts(rows.values())
