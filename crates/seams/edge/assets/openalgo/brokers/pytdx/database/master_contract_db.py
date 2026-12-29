from broker.pytdx.database.contract_store import contract_row, upsert_contracts
from broker.pytdx.api.tdx_client import call


def _wanted(ex, code):
    if ex == 'SH':
        return code.startswith(('60', '68', '51', '56', '58', '000'))
    return code.startswith(('00', '30', '15', '16', '399'))


def master_contract_download(*args, **kwargs):
    rows = {}
    for mkt, ex in ((1, 'SH'), (0, 'SZ')):
        total = int(call(lambda api, m=mkt: api.get_security_count(m)) or 0)
        for start in range(0, min(total, 65000), 1000):
            batch = call(lambda api, m=mkt, st=start: api.get_security_list(m, st)) or []
            for it in batch:
                code = str(it.get('code') or '')
                if _wanted(ex, code):
                    name = str(it.get('name') or code).strip('\x00 ')
                    rows[(code, ex)] = name
            if not batch:
                break
    if not rows:
        raise RuntimeError("TongDaXin get_security_list returned no securities")
    return upsert_contracts([contract_row(sym, ex, name, sym, 100, 'INDEX' if (ex == 'SH' and sym.startswith('000')) or (ex == 'SZ' and sym.startswith('399')) else 'EQUITY', token=sym) for (sym, ex), name in rows.items()])
