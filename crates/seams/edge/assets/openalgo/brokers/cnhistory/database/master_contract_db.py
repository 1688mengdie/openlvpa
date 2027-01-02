import re
from concurrent.futures import ThreadPoolExecutor

from utils.httpx_client import get_httpx_client

from broker._shared.contract_store import contract_row, upsert_contracts
from broker._shared.cn_common import (
    FUT_PRODUCT_EXCHANGE,
    INDICES,
    fetch_cn_future_months,
    fetch_fut_expiry_map,
    fetch_fut_product_multipliers,
    normalize_fut_oa_symbol,
)


def _fetch_sina_node(node, max_pages):
    rows = {}
    headers = {"User-Agent": "Mozilla/5.0", "Referer": "https://finance.sina.com.cn"}
    url = "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData"

    def fetch(pn):
        r = get_httpx_client().get(url, params={"page": pn, "num": 100, "sort": "symbol", "asc": 1, "node": node}, headers=headers, timeout=10)
        r.raise_for_status()
        data = r.json()
        return data if isinstance(data, list) else []

    with ThreadPoolExecutor(max_workers=8) as pool:
        for page_rows in pool.map(fetch, range(1, max_pages + 1)):
            for d in page_rows:
                sym = str(d.get("symbol", ""))
                code = str(d.get("code", "")).strip()
                if not sym or not code:
                    continue
                prefix = sym[:2].lower()
                ex = "SH" if prefix == "sh" else ("BJ" if prefix == "bj" else "SZ")
                rows[(code, ex)] = (code, ex, d.get("name") or code)
    return rows.values()


def _fetch_all_a_shares():
    merged = {}
    for code, ex, name in list(_fetch_sina_node("hs_a", 65)) + list(_fetch_sina_node("etf_hq_fund", 20)):
        merged[(code, ex)] = (code, ex, name)
    return list(merged.values())


def master_contract_download(*args, **kwargs):
    shares = list(_fetch_all_a_shares())
    if not shares:
        raise RuntimeError("Sina A-share contract list request returned no instruments")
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
    count = upsert_contracts(rows.values())
    try:
        from broker._shared.contract_store import sync_crypto_perp_contracts
        def _fetch_json(url):
            r = get_httpx_client().get(url, timeout=15)
            r.raise_for_status()
            return r.json()
        count += sync_crypto_perp_contracts(_fetch_json)
    except Exception as exc:
        import logging
        logging.getLogger(__name__).warning("CRYPTO perpetual contract sync failed; domestic master contracts are saved: %s", exc)
    return count
