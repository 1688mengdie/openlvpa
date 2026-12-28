import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import requests

from database.symbol import Base, SymToken, db_session, engine

PRODUCT_EXCHANGE = {
    "RB": "SHFE", "HC": "SHFE", "CU": "SHFE", "AL": "SHFE", "ZN": "SHFE",
    "PB": "SHFE", "NI": "SHFE", "SN": "SHFE", "AU": "SHFE", "AG": "SHFE",
    "RU": "SHFE", "FU": "SHFE", "BU": "SHFE", "SP": "SHFE", "SS": "SHFE",
    "BR": "SHFE", "AO": "SHFE", "AD": "SHFE", "OP": "SHFE",
    "I": "DCE", "J": "DCE", "JM": "DCE", "M": "DCE", "Y": "DCE",
    "P": "DCE", "C": "DCE", "A": "DCE", "B": "DCE", "CS": "DCE",
    "JD": "DCE", "LH": "DCE", "EG": "DCE", "EB": "DCE", "PG": "DCE",
    "L": "DCE", "V": "DCE", "PP": "DCE", "LG": "DCE", "RR": "DCE", "BZ": "DCE",
    "CF": "CZCE", "SR": "CZCE", "TA": "CZCE", "MA": "CZCE", "OI": "CZCE",
    "FG": "CZCE", "RM": "CZCE", "ZC": "CZCE", "AP": "CZCE", "CJ": "CZCE",
    "UR": "CZCE", "SA": "CZCE", "PF": "CZCE", "PK": "CZCE", "SF": "CZCE",
    "SM": "CZCE", "CY": "CZCE", "SH": "CZCE", "PX": "CZCE", "PL": "CZCE",
    "IF": "CFFEX", "IH": "CFFEX", "IC": "CFFEX", "IM": "CFFEX",
    "T": "CFFEX", "TF": "CFFEX", "TS": "CFFEX", "TL": "CFFEX",
    "LC": "GFEX", "SI": "GFEX", "PS": "GFEX", "PT": "GFEX", "PD": "GFEX",
    "SC": "INE", "LU": "INE", "NR": "INE", "BC": "INE", "EC": "INE",
}
EXCHANGES = ("SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE")


def _candidate_codes():
    now = datetime.now()
    months_ahead = set()
    for offset in range(0, 15):
        total = (now.year * 12 + now.month - 1) + offset
        months_ahead.add(((total // 12) % 100, total % 12 + 1))
    candidates = []
    for prod, ex in PRODUCT_EXCHANGE.items():
        for yy, mm in sorted(months_ahead):
            code = f"{prod}{yy:02d}{mm:02d}"
            candidates.append((ex, prod, yy, mm, code))
    return candidates


def _fetch_sina_batch(batch):
    headers = {"User-Agent": "Mozilla/5.0", "Referer": "https://finance.sina.com.cn"}
    url = "https://hq.sinajs.cn/list=" + ",".join("nf_" + item[4].upper() for item in batch)
    out = {}
    try:
        r = requests.get(url, headers=headers, timeout=8)
        for line in r.content.decode("gbk", errors="replace").splitlines():
            if '="' not in line:
                continue
            left, right = line.split('="', 1)
            code = left.split("nf_")[-1].strip().upper()
            fields = right.rsplit('"', 1)[0].split(",")
            if not fields[0]:
                continue
            try:
                price = float(fields[3] or 0)
            except ValueError:
                continue
            if price > 0:
                out[code] = (fields[0], price)
    except Exception:
        pass
    return out


def _local_codes(ex, prod, yy, mm):
    local = f"{prod}{yy % 10}{mm:02d}" if ex == "CZCE" else (f"{prod}{yy:02d}{mm:02d}" if ex == "CFFEX" else f"{prod.lower()}{yy:02d}{mm:02d}")
    aliases = {local}
    if ex == "CZCE":
        aliases.add(f"{prod}{yy:02d}{mm:02d}")
    elif ex != "CFFEX":
        aliases.add(local.upper())
    return local, aliases


def master_contract_download(*args, **kwargs):
    rows = {}

    def add(ex, local, display_symbol, name):
        rows[(display_symbol, ex)] = {
            "symbol": display_symbol, "brsymbol": f"{ex}.{local}", "name": name or display_symbol,
            "exchange": ex, "brexchange": ex, "token": f"{ex}:{local}",
            "expiry": None, "strike": 0.0, "lotsize": 1,
            "instrumenttype": "FUT", "tick_size": 0.01, "contract_value": 1.0,
        }

    candidates = _candidate_codes()
    batches = [candidates[i:i + 60] for i in range(0, len(candidates), 60)]
    quotes = {}
    with ThreadPoolExecutor(max_workers=12) as pool:
        for result in pool.map(_fetch_sina_batch, batches):
            quotes.update(result)
    for ex, prod, yy, mm, sina_code in candidates:
        hit = quotes.get(sina_code.upper())
        if not hit:
            continue
        local, aliases = _local_codes(ex, prod, yy, mm)
        for sym in aliases:
            add(ex, local, sym, f"{hit[0]} ({sym})")

    Base.metadata.create_all(bind=engine)
    sess = db_session()
    try:
        sess.query(SymToken).filter(SymToken.exchange.in_(EXCHANGES)).delete(synchronize_session=False)
        sess.bulk_insert_mappings(SymToken, list(rows.values()))
        sess.commit()
    except Exception:
        sess.rollback()
        raise
    finally:
        sess.close()
    try:
        from database.token_db import clear_cache
        clear_cache()
    except Exception:
        pass
    return len(rows)
