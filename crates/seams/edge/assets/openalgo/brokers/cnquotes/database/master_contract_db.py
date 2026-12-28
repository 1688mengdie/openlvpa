import time

import requests

from broker.cnhistory.api.cn_common import EXTRA_ETFS, FUT_PRODUCT_EXCHANGE, INDICES
from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts


def _fetch_all_a_shares():
    rows = {}
    url = "https://push2.eastmoney.com/api/qt/clist/get"
    headers = {"User-Agent": "Mozilla/5.0"}
    for fs in ("m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048", "b:MK0021,b:MK0022,b:MK0023,b:MK0024"):
        for pn in range(1, 80):
            try:
                r = requests.get(
                    url,
                    params={"pn": pn, "pz": 100, "po": 1, "np": 1, "fltt": 2, "invt": 2, "fs": fs, "fields": "f12,f13,f14"},
                    headers=headers, timeout=12,
                )
                r.raise_for_status()
                data = r.json().get("data") or {}
            except Exception:
                break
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
    rows = {}
    for code, ex, name, brsym in INDICES:
        rows[(code, ex)] = contract_row(code, ex, name, brsym, 100, "INDEX")
    for code, ex in EXTRA_ETFS:
        rows[(code, ex)] = contract_row(code, ex, code, f"{'sh' if ex == 'SH' else 'sz'}{code}", 100, "EQUITY")
    for code, ex, name in _fetch_all_a_shares():
        rows[(code, ex)] = contract_row(code, ex, name, f"{'sh' if ex == 'SH' else 'bj' if ex == 'BJ' else 'sz'}{code}", 100, "EQUITY")
    for prod, ex in FUT_PRODUCT_EXCHANGE.items():
        rows[(f"{prod}0", ex)] = contract_row(f"{prod}0", ex, prod, f"{prod}0", 1, "FUT")
    return upsert_contracts(rows.values())
