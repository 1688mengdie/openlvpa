from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.tushare.api.ts_client import call, get_token

FALLBACK_A = ["600000","600036","600519","601318","601166","600276","600030","601888","600900","600809","601012","600585","601398","601288","601939","600887","603288","601857","600028","601088","600104","601899","600050","601668","601766","600406","600309","603259","600690","600660","600745","600703","600637","600458","600498","600570","600588","600845","601138","601360","000001","000002","000333","000651","000858","000725","000568","000063","000776","000895","002594","002415","002475","002714","002304","002352","002460","002812","300750","300059","300760","300124","300274","300014","300015","300122","300408","300433","300498","300628"]

def master_contract_download(*args, **kwargs):
    rows = {}
    if get_token():
        try:
            for it in call('stock_basic', {'exchange': '', 'list_status': 'L'}, 'ts_code,name'):
                code, _, suf = str(it.get('ts_code') or '').partition('.')
                ex = 'SH' if suf == 'SH' else 'SZ' if suf == 'SZ' else None
                if ex and code:
                    rows[(code, ex)] = str(it.get('name') or code)
        except Exception:
            pass
    if not rows:
        for c in FALLBACK_A:
            rows[(c, 'SH' if c.startswith('6') else 'SZ')] = c
    return upsert_contracts([contract_row(sym, ex, name, sym, 100, 'EQUITY') for (sym, ex), name in rows.items()])
