from datetime import date, datetime

from broker.cnhistory.api.cn_common import EXTRA_ETFS, INDICES
from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.cntqsdk.database.master_contract_db import PRODUCT_EXCHANGE
from broker.cngm.api.auth_api import _credentials
from broker.cngm.api.contract_map import from_gm_symbol, to_gm_symbol

GM_EXCHANGES = "SHSE,SZSE,SHFE,DCE,CZCE,CFFEX,INE,GFEX"


def _fetch_online():
    from broker.cngm.api import gm_session

    token, account_id = _credentials()
    if not token:
        return []
    return gm_session.call(
        "get_instruments",
        {"exchanges": GM_EXCHANGES, "skip_suspended": True, "df": False},
        token=token, account_id=account_id, timeout=20,
    ) or []


def _seed_rows():
    rows = {}

    def add(local, ex, name, gm_sym, lotsize, itype):
        rows[(local, ex)] = contract_row(local, ex, name or local, gm_sym, lotsize, itype, token=f"{ex}:{local}")

    for code, ex, name, _ in INDICES:
        add(code, ex, name, to_gm_symbol(code, ex), 1, "INDEX")
    for code, ex in EXTRA_ETFS:
        add(code, ex, code, to_gm_symbol(code, ex), 100, "EQUITY")
    for code, ex in (("600000", "SH"), ("600519", "SH"), ("000001", "SZ"), ("000858", "SZ"), ("601318", "SH"), ("300750", "SZ")):
        add(code, ex, code, to_gm_symbol(code, ex), 100, "EQUITY")
    now = datetime.now()
    for prod, ex in PRODUCT_EXCHANGE.items():
        for offset in range(1, 4):
            total = now.year * 12 + (now.month - 1) + offset
            yy, mm = total // 12, total % 12 + 1
            local = f"{prod}{yy % 10}{mm:02d}" if ex == "CZCE" else f"{prod}{str(yy)[-2:]}{mm:02d}"
            gm_sym = to_gm_symbol(local, ex)
            add(local, ex, f"{prod}{yy:02d}{mm:02d}", gm_sym, 1, "FUT")
    for prod, ex in PRODUCT_EXCHANGE.items():
        local = f"{prod}0"
        add(local, ex, f"{prod} 主连", to_gm_symbol(local, ex), 1, "FUT")
    return list(rows.values())


def _main_continuous_rows():
    return [r for r in _seed_rows() if r["instrumenttype"] == "FUT" and r["symbol"].endswith("0")]


def master_contract_download(*args, **kwargs):
    rows = {}
    try:
        instruments = _fetch_online()
    except Exception:
        instruments = []
    today = date.today().isoformat()
    for inst in instruments:
        try:
            if str(inst.get("delisted_date") or "")[:10] < today:
                continue
            local, ex = from_gm_symbol(inst.get("symbol", ""))
            itype_code = int(inst.get("sec_type") or inst.get("sec_type1") or 0)
            itype = {1: "EQUITY", 2: "EQUITY", 3: "INDEX", 4: "FUT", 10: "FUT"}.get(itype_code, "FUT")
            lotsize = max(1, int(inst.get("trade_n") or 1)) if itype == "FUT" else 100
            rows[(local, ex)] = contract_row(local, ex, inst.get("sec_name") or local, inst.get("symbol"), lotsize, itype, token=f"{ex}:{local}")
        except Exception:
            continue
    if not rows:
        return upsert_contracts(_seed_rows())
    for r in _main_continuous_rows():
        rows[(r["symbol"], r["exchange"])] = r
    return upsert_contracts(rows.values())
