from broker.cnhistory.api.http_feed import http_get
from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts


def _sec_us_tickers():
    r = http_get("https://www.sec.gov/files/company_tickers.json", headers={"User-Agent": "OpenLVPA/1.0 market-data contact"})
    payload = r.json()
    syms = set()
    for item in (payload or {}).values():
        t = str((item or {}).get("ticker") or "").strip().upper()
        if t and t.replace("-", "").isalnum() and len(t) <= 12:
            syms.add(t)
    if not syms:
        raise RuntimeError("SEC company_tickers.json returned no US tickers")
    return sorted(syms)


def master_contract_download(*args, **kwargs):
    syms = _sec_us_tickers()
    return upsert_contracts([contract_row(s, "US", s, s, 1, "EQUITY", token=s) for s in syms])
