import re
import time

from utils.httpx_client import get_httpx_client

from broker._shared.cn_common import (
    FUT_PRODUCT_EXCHANGE,
    INDICES,
    fetch_cn_future_months,
    fetch_fut_expiry_map,
    fetch_fut_product_multipliers,
    normalize_fut_oa_symbol,
)
from broker._shared.contract_store import contract_row, upsert_contracts


def _fetch_all_a_shares():
    rows = {}
    url = "https://push2.eastmoney.com/api/qt/clist/get"
    headers = {"User-Agent": "Mozilla/5.0"}
    for fs in ("m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048", "b:MK0021,b:MK0022,b:MK0023,b:MK0024"):
        for pn in range(1, 80):
            r = get_httpx_client().get(
                url,
                params={"pn": pn, "pz": 100, "po": 1, "np": 1, "fltt": 2, "invt": 2, "fs": fs, "fields": "f12,f13,f14"},
                headers=headers, timeout=12,
            )
            r.raise_for_status()
            data = r.json().get("data") or {}
            diff = data.get("diff") or []
            if not diff:
                break
            for d in diff:
                code = str(d.get("f12", "")).strip()
                mkt = d.get("f13")
                if not code:
                    continue
                ex = "SH" if mkt == 1 else ("BJ" if code.startswith(("4", "8", "92")) else "SZ")
                rows[(code, ex)] = (code, ex, d.get("f14") or code)
            total = data.get("total") or 0
            if pn * 100 >= total:
                break
            time.sleep(0.05)
    return rows.values()


def master_contract_download(*args, **kwargs):
    shares = list(_fetch_all_a_shares())
    if not shares:
        raise RuntimeError("EastMoney A-share contract list request returned no instruments")
    rows = {}
    for code, ex, name, _ in INDICES:
        rows[(code, ex)] = contract_row(code, ex, name, code, 100, "INDEX")
    for code, ex, name in shares:
        rows[(code, ex)] = contract_row(code, ex, name, code, 100, "EQUITY")
    mult_map = fetch_fut_product_multipliers()
    exp_map = fetch_fut_expiry_map()
    for prod, ex in FUT_PRODUCT_EXCHANGE.items():
        prod = str(prod).upper()
        sym = f"{prod}0"
        mult = mult_map.get(prod)
        rows[(sym, ex)] = contract_row(sym, ex, prod, sym, mult, "FUT", expiry="", contract_value=mult)
    for oa_sym, ex, name in fetch_cn_future_months():
        oa_sym = normalize_fut_oa_symbol(oa_sym, ex)
        prod_m = re.match(r"[A-Za-z]+", oa_sym)
        mult = mult_map.get(prod_m.group(0).upper()) if prod_m else None
        exp = exp_map.get(oa_sym.upper())
        rows[(oa_sym, ex)] = contract_row(oa_sym, ex, name, oa_sym, mult, "FUT", expiry=exp, contract_value=mult)
    return upsert_contracts(rows.values())
