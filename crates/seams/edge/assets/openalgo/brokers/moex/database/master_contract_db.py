from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.moex.api.mx_client import block_rows, http_json

FALLBACK = ['SBER','GAZP','LKOH','ROSN','GMKN','NVTK','YDEX','T','MTSS','AFLT','MOEX','PIKK','MAGN','MGNT','IRAO','HYDR','FEES','UPRO','CHMF','NLMK','SNGS','SNGSP','VTBR','RUAL','ALRS']

def master_contract_download(*args, **kwargs):
    rows = []
    try:
        j = http_json('/securities.json', {'iss.only': 'securities', 'securities.columns': 'SECID,SHORTNAME'})
        for r in block_rows(j, 'securities'):
            sid = str(r.get('SECID') or '').strip()
            if sid:
                rows.append(contract_row(sid, 'MOEX', str(r.get('SHORTNAME') or sid), sid, 1, 'EQUITY'))
    except Exception:
        rows = []
    if not rows:
        rows = [contract_row(s, 'MOEX', s, s, 1, 'EQUITY') for s in FALLBACK]
    return upsert_contracts(rows)
