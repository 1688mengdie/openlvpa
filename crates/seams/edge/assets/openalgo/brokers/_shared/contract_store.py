import re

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
    exchanges = {row["exchange"] for row in dedup.values()}
    try:
        existing = {(r.symbol, r.exchange): r for r in sess.query(SymToken).filter(SymToken.exchange.in_(exchanges)).all()}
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