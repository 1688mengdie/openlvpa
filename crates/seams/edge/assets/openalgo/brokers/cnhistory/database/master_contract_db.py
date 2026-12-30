import re
from concurrent.futures import ThreadPoolExecutor

from utils.httpx_client import get_httpx_client

from broker.cnhistory.api.cn_common import FUT_PRODUCT_EXCHANGE, INDICES
from database.symbol import Base, SymToken, db_session, engine


def norm_symbol(symbol, exchange):
    m = re.fullmatch(r"([A-Za-z]+)(\d{4})", str(symbol)) if exchange == "CZCE" else None
    return m.group(1).upper() + m.group(2)[-3:] if m else str(symbol)


def contract_row(symbol, exchange, name, brsymbol, lotsize, itype, token=None):
    symbol = norm_symbol(symbol, exchange)
    return {
        "symbol": symbol, "brsymbol": str(brsymbol or symbol), "name": str(name or symbol),
        "exchange": exchange, "brexchange": exchange, "token": str(token or brsymbol or symbol),
        "expiry": None, "strike": 0.0, "lotsize": lotsize,
        "instrumenttype": itype, "tick_size": 0.01, "contract_value": 1.0,
    }


def upsert_contracts(rows):
    dedup = {}
    for row in rows or []:
        row = dict(row)
        row["symbol"] = norm_symbol(row["symbol"], row["exchange"])
        row["token"] = str(row.get("token") or row.get("brsymbol") or row["symbol"])
        dedup[(row["symbol"], row["exchange"])] = row
    if not dedup:
        raise RuntimeError("Master contract source returned no contracts")
    Base.metadata.create_all(bind=engine)
    sess = db_session()
    added = 0
    try:
        existing = {(norm_symbol(s, e), e) for s, e in sess.query(SymToken.symbol, SymToken.exchange).all()}
        for key, row in dedup.items():
            if key in existing:
                continue
            sess.add(SymToken(**row))
            existing.add(key)
            added += 1
        sess.commit()
    except Exception:
        sess.rollback()
        raise
    finally:
        sess.close()
    from database.token_db import clear_cache
    clear_cache()
    return added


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
    for prod, ex in FUT_PRODUCT_EXCHANGE.items():
        sym = f"{str(prod).upper()}0"
        rows[(sym, ex)] = contract_row(sym, ex, prod, sym, 1, "FUT")
    return upsert_contracts(rows.values())
