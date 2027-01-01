import re

from database.symbol import Base, SymToken, db_session, engine


def norm_symbol(symbol, exchange):
    m = re.fullmatch(r"([A-Za-z]+)(\d{4})", str(symbol)) if exchange == "CZCE" else None
    return m.group(1).upper() + m.group(2)[-3:] if m else str(symbol)


def perp_oa_symbol(symbol):
    s = str(symbol).strip().upper().replace("-", "")
    if s.endswith("SWAP"):
        s = s[:-4]
    if s.endswith("USDFUT"):
        return s
    if s.endswith("USDT"):
        return s[:-4] + "USDFUT"
    if s.endswith("USD"):
        return s[:-3] + "USDFUT"
    return s + "USDFUT"


def native_perp_symbol(symbol):
    s = str(symbol).strip().upper()
    return s[:-6] + "USDT" if s.endswith("USDFUT") else s


def contract_row(symbol, exchange, name, brsymbol, lotsize, itype, token=None, tick_size=0.01):
    symbol = norm_symbol(symbol, exchange)
    brsymbol = str(brsymbol or symbol)
    if exchange == "CRYPTO" and str(itype).upper() == "PERPFUT":
        symbol = perp_oa_symbol(symbol)
        native = native_perp_symbol(symbol)
        name = native[:-4] if native.endswith("USDT") else native
    return {
        "symbol": symbol, "brsymbol": brsymbol, "name": str(name or symbol),
        "exchange": exchange, "brexchange": exchange, "token": str(token or brsymbol or symbol),
        "expiry": None, "strike": 0.0, "lotsize": lotsize,
        "instrumenttype": itype, "tick_size": tick_size, "contract_value": 1.0,
    }


def upsert_contracts(rows, prune_crypto=False):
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
    exchanges = {row["exchange"] for row in dedup.values()}
    try:
        existing = {(r.symbol, r.exchange): r for r in sess.query(SymToken).filter(SymToken.exchange.in_(exchanges)).all()}
        for key, obj in list(existing.items()):
            if prune_crypto and obj.exchange == "CRYPTO" and str(obj.instrumenttype or "") == "PERPFUT" and key not in dedup:
                sess.delete(obj)
        new_rows = []
        for key, row in dedup.items():
            obj = existing.get(key)
            if obj is None:
                new_rows.append(row)
            else:
                for field, value in row.items():
                    if field != "id":
                        setattr(obj, field, value)
        if new_rows:
            sess.bulk_insert_mappings(SymToken, new_rows)
        sess.commit()
    except Exception:
        sess.rollback()
        raise
    finally:
        sess.close()
    from database.token_db import clear_cache
    clear_cache()
    return len(dedup)


def sync_crypto_perp_contracts(fetch_json):
    data = None
    last_err = None
    for url in ("https://fapi.binance.com/fapi/v1/exchangeInfo", "https://www.binance.com/fapi/v1/exchangeInfo"):
        try:
            data = fetch_json(url)
            if isinstance(data, dict) and data.get("symbols"):
                break
        except Exception as exc:
            last_err = exc
    if not isinstance(data, dict) or not data.get("symbols"):
        raise RuntimeError(f"Binance UM exchangeInfo unavailable: {last_err}")
    rows = []
    for item in data["symbols"]:
        if item.get("contractType") != "PERPETUAL" or item.get("quoteAsset") != "USDT" or item.get("status") != "TRADING":
            continue
        s = item["symbol"]
        step = 1.0
        for f in item.get("filters") or []:
            if f.get("filterType") == "LOT_SIZE" and f.get("stepSize"):
                step = float(f["stepSize"])
                break
        lotsize = max(1, int(step))
        tick_size = 0.01
        for f in item.get("filters") or []:
            if f.get("filterType") == "PRICE_FILTER" and f.get("tickSize"):
                tick_size = float(f["tickSize"])
                break
        rows.append(contract_row(s, "CRYPTO", s, s, lotsize, "PERPFUT", token=s, tick_size=tick_size))
    if not rows:
        raise RuntimeError("Binance UM exchangeInfo contained no live USDT PERPETUAL symbols")
    return upsert_contracts(rows, prune_crypto=True)