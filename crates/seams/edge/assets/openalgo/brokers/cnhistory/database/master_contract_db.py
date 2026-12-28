from concurrent.futures import ThreadPoolExecutor

import requests

from broker.cnhistory.api.cn_common import EXTRA_ETFS, FUT_PRODUCT_EXCHANGE, INDICES
from database.symbol import Base, SymToken, db_session, engine


def contract_row(symbol, exchange, name, brsymbol, lotsize, itype, token=None):
    return {
        "symbol": symbol, "brsymbol": brsymbol, "name": name,
        "exchange": exchange, "brexchange": exchange, "token": token or f"{exchange}:{symbol}",
        "expiry": None, "strike": 0.0, "lotsize": lotsize,
        "instrumenttype": itype, "tick_size": 0.01, "contract_value": 1.0,
    }


def upsert_contracts(rows):
    Base.metadata.create_all(bind=engine)
    sess = db_session()
    try:
        existing = {(s, e) for s, e in sess.query(SymToken.symbol, SymToken.exchange).all()}
        for row in rows:
            key = (row["symbol"], row["exchange"])
            if key in existing:
                sess.query(SymToken).filter_by(symbol=key[0], exchange=key[1]).update(row)
            else:
                sess.add(SymToken(**row))
                existing.add(key)
        sess.commit()
    except Exception:
        sess.rollback()
        raise
    finally:
        sess.close()
    from database.token_db import clear_cache
    clear_cache()
    return len(rows)


def _fetch_sina_node(node, max_pages):
    rows = {}
    headers = {"User-Agent": "Mozilla/5.0", "Referer": "https://finance.sina.com.cn"}
    url = "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData"

    def fetch(pn):
        try:
            r = requests.get(url, params={"page": pn, "num": 100, "sort": "symbol", "asc": 1, "node": node}, headers=headers, timeout=10)
            data = r.json()
            return data if isinstance(data, list) else []
        except Exception:
            return []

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
    rows = {}
    for code, ex, name, brsym in INDICES:
        rows[(code, ex)] = contract_row(code, ex, name, brsym, 100, "INDEX")
    for code, ex in EXTRA_ETFS:
        rows[(code, ex)] = contract_row(code, ex, code, f"{'sh' if ex == 'SH' else 'sz'}{code}", 100, "EQUITY")
    for code, ex, name in _fetch_all_a_shares():
        rows[(code, ex)] = contract_row(code, ex, name, f"{'sh' if ex == 'SH' else 'bj' if ex == 'BJ' else 'sz'}{code}", 100, "EQUITY")
    for prod, ex in FUT_PRODUCT_EXCHANGE.items():
        sym = f"{str(prod).upper()}0"
        rows[(sym, ex)] = contract_row(sym, ex, prod, sym, 1, "FUT")
    return upsert_contracts(rows.values())
