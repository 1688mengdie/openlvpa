from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.tushare.api.ts_client import call, get_token


def master_contract_download(*args, **kwargs):
    tok = get_token()
    if not tok:
        raise RuntimeError("Tushare token is required to download stock_basic master contracts")
    items = call('stock_basic', {'exchange': '', 'list_status': 'L'}, 'ts_code,name', token=tok)
    rows = {}
    for it in items:
        tsc = str(it.get('ts_code') or '').strip()
        code, _, suf = tsc.partition('.')
        ex = 'SH' if suf == 'SH' else 'SZ' if suf == 'SZ' else None
        if ex and code:
            rows[(code, ex)] = (str(it.get('name') or code), tsc)
    if not rows:
        raise RuntimeError("Tushare stock_basic returned no listed SH/SZ instruments")
    return upsert_contracts([contract_row(sym, ex, name, tsc, 100, 'EQUITY', token=tsc) for (sym, ex), (name, tsc) in rows.items()])
