from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.baostock.api.bs_session import query


def master_contract_download(*args, **kwargs):
    import baostock as bs
    raw = query(bs.query_stock_basic)
    rows = {}
    for code, name, _ipo, _out, _typ, status in raw:
        if not (code.startswith(("sh.60", "sh.68", "sz.00", "sz.30")) and status == "1"):
            continue
        sym = code[3:]
        ex = "SH" if code.startswith("sh.") else "SZ"
        rows[(sym, ex)] = (name or sym)
    if not rows:
        raise RuntimeError("BaoStock query_stock_basic returned no active A-share contracts")
    return upsert_contracts([contract_row(sym, ex, name, f"{'sh' if ex == 'SH' else 'sz'}.{sym}", 100, "EQUITY", token=sym) for (sym, ex), name in rows.items()])
