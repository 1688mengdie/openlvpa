from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
from broker.yfinance.api.data import HK_LIST, US_LIST


def master_contract_download(*args, **kwargs):
    rows = [contract_row(s, "US", s, s, 1, "EQUITY") for s in US_LIST]
    rows += [contract_row(s, "HK", s, s, 100, "EQUITY") for s in HK_LIST]
    return upsert_contracts(rows)
