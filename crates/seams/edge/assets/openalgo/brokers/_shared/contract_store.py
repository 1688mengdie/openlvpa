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


def contract_row(symbol, exchange, name, brsymbol, lotsize, itype, token=None, tick_size=0.01,
                 brexchange=None, expiry=None, strike=None, contract_value=None):
    symbol = norm_symbol(symbol, exchange)
    brsymbol = str(brsymbol or symbol)
    brexchange = str(brexchange or exchange)
    is_perp = exchange == "CRYPTO" and str(itype).upper() == "PERPFUT"
    if is_perp:
        symbol = perp_oa_symbol(symbol)
        native = native_perp_symbol(symbol)
        name = native[:-4] if native.endswith("USDT") else native
        token_val = f"{brexchange}:{token or brsymbol or symbol}"
        exp_val = "" if expiry is None else expiry
        strike_val = 0.0 if strike is None else strike
        cv_val = 1.0 if contract_value is None else contract_value
    else:
        token_val = str(token or brsymbol or symbol)
        exp_val = "" if expiry is None else expiry
        strike_val = strike
        cv_val = contract_value
    return {
        "symbol": symbol, "brsymbol": brsymbol, "name": str(name or symbol),
        "exchange": exchange, "brexchange": brexchange, "token": token_val,
        "expiry": exp_val, "strike": strike_val, "lotsize": lotsize,
        "instrumenttype": itype, "tick_size": tick_size, "contract_value": cv_val,
    }


def _row_key(row):
    return (row["symbol"], row["exchange"], row.get("brexchange") or row["exchange"])


def upsert_contracts(rows, prune_crypto=False, brexchange=None, fallback=False):
    dedup = {}
    seen_pairs = set()
    for row in rows or []:
        row = dict(row)
        row["symbol"] = norm_symbol(row["symbol"], row["exchange"])
        row["brexchange"] = str(row.get("brexchange") or row["exchange"])
        row["token"] = str(row.get("token") or row.get("brsymbol") or row["symbol"])
        pair = (row["symbol"], row["exchange"])
        if fallback:
            if pair in seen_pairs:
                continue
            seen_pairs.add(pair)
        dedup[_row_key(row)] = row
    if not dedup:
        raise RuntimeError("Master contract source returned no contracts")
    Base.metadata.create_all(bind=engine)
    sess = db_session()
    exchanges = {row["exchange"] for row in dedup.values()}
    prune_owner = brexchange
    if prune_owner is None and prune_crypto:
        owners = {row["brexchange"] for row in dedup.values() if row["exchange"] == "CRYPTO"}
        if len(owners) == 1:
            prune_owner = next(iter(owners))
    written = 0
    try:
        existing_list = sess.query(SymToken).filter(SymToken.exchange.in_(exchanges)).all()
        existing = {}
        legacy_crypto = {}
        occupied_pairs = set()
        covered_pairs = {k[:2] for k in dedup}
        incoming_brexchanges = {row["brexchange"] for row in dedup.values()}
        crypto_symbols = {k[0] for k in dedup if k[1] == "CRYPTO"}
        for obj in existing_list:
            if (obj not in sess.deleted and not fallback and obj.exchange == "CRYPTO"
                    and obj.brexchange in ("BYBIT", "OKX")
                    and obj.brexchange not in incoming_brexchanges
                    and (obj.symbol, obj.exchange) in covered_pairs):
                sess.delete(obj)
                continue
            key = (obj.symbol, obj.exchange, obj.brexchange or obj.exchange)
            if key in existing:
                sess.delete(obj)
                continue
            existing[key] = obj
            occupied_pairs.add((obj.symbol, obj.exchange))
            if obj.exchange == "CRYPTO" and (obj.brexchange in (None, "", "CRYPTO")):
                legacy_crypto.setdefault(obj.symbol, []).append(obj)
        new_rows = []
        for key, row in dedup.items():
            if fallback and (row["symbol"], row["exchange"]) in occupied_pairs:
                continue
            obj = existing.get(key)
            if obj is None and row["exchange"] == "CRYPTO" and legacy_crypto.get(row["symbol"]):
                obj = legacy_crypto[row["symbol"]].pop(0)
                obj.brexchange = row["brexchange"]
                existing[key] = obj
            if obj is None:
                new_rows.append(row)
            else:
                for field, value in row.items():
                    if field != "id":
                        setattr(obj, field, value)
            written += 1
        if prune_crypto and prune_owner:
            for obj in list(existing_list):
                if (obj in sess.deleted or obj.exchange != "CRYPTO" or str(obj.instrumenttype or "") != "PERPFUT"):
                    continue
                if (obj.brexchange or obj.exchange) != prune_owner:
                    continue
                if obj.symbol in crypto_symbols and (obj.symbol, "CRYPTO", prune_owner) not in dedup and (obj.symbol, "CRYPTO", obj.brexchange or "CRYPTO") in dedup:
                    continue
                if (obj.symbol, "CRYPTO", obj.brexchange or obj.exchange) not in dedup:
                    sess.delete(obj)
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
    return written


def sync_crypto_perp_contracts(fetch_json, brexchange="BINANCE", prune_crypto=True):
    from broker._shared.http_feed import http_get

    last_err = None
    try:
        data = fetch_json("https://fapi.binance.com/fapi/v1/exchangeInfo")
        rows = []
        for item in (data or {}).get("symbols") or []:
            if item.get("contractType") != "PERPETUAL" or item.get("quoteAsset") != "USDT" or item.get("status") != "TRADING":
                continue
            s = item["symbol"]
            step = 1.0
            for f in item.get("filters") or []:
                if f.get("filterType") == "LOT_SIZE" and f.get("stepSize"):
                    step = float(f["stepSize"])
                    break
            tick_size = 0.01
            for f in item.get("filters") or []:
                if f.get("filterType") == "PRICE_FILTER" and f.get("tickSize"):
                    tick_size = float(f["tickSize"])
                    break
            rows.append(contract_row(s, "CRYPTO", s, s, step, "PERPFUT", token=s, tick_size=tick_size, brexchange=brexchange))
        if rows:
            return upsert_contracts(rows, prune_crypto=prune_crypto, brexchange=brexchange)
        last_err = RuntimeError("Binance exchangeInfo contained no live USDT PERPETUAL symbols")
    except Exception as exc:
        last_err = exc

    bybit_pairs = []
    try:
        cursor = None
        for _ in range(20):
            params = {"category": "linear", "limit": 1000}
            if cursor:
                params["cursor"] = cursor
            payload = http_get("https://api.bybit.com/v5/market/instruments-info", params).json()
            if payload.get("retCode") not in (0, None):
                raise RuntimeError(f"Bybit instruments-info failed: {payload.get('retMsg')}")
            res = payload.get("result") or {}
            for item in res.get("list") or []:
                if item.get("quoteCoin") == "USDT" and item.get("status") == "Trading" and item.get("contractType") in ("PERPETUAL", "LinearPerpetual", None, ""):
                    s = item["symbol"]
                    lot = item.get("lotSizeFilter") or {}
                    price = item.get("priceFilter") or {}
                    step = float(lot.get("qtyStep") or lot.get("quantityStep") or 1.0)
                    tick = float(price.get("tickSize") or 0.01)
                    bybit_pairs.append(contract_row(s, "CRYPTO", s, s, step, "PERPFUT", token=s, tick_size=tick, brexchange="BYBIT"))
            cursor = res.get("nextPageCursor")
            if not cursor:
                break
        if bybit_pairs:
            return upsert_contracts(bybit_pairs, prune_crypto=False, brexchange="BYBIT", fallback=True)
    except Exception as exc:
        last_err = exc

    okx_rows = []
    try:
        payload = http_get("https://www.okx.com/api/v5/public/instruments", {"instType": "SWAP"}).json()
        if str(payload.get("code")) != "0":
            raise RuntimeError(f"OKX instruments failed: {payload.get('msg')}")
        for item in payload.get("data") or []:
            if item.get("quoteCcy") == "USDT" and item.get("settleCcy") == "USDT" and item.get("state") == "live":
                iid = item["instId"]
                s = iid.replace("-SWAP", "").replace("-", "")
                step = float(item["lotSz"]) if item.get("lotSz") not in (None, "") else 1.0
                ct_val = float(item["ctVal"]) if item.get("ctVal") not in (None, "") else None
                lotsize = step * ct_val if ct_val is not None else step
                tick = float(item["tickSz"]) if item.get("tickSz") not in (None, "") else 0.01
                okx_rows.append(contract_row(s, "CRYPTO", s, iid, lotsize, "PERPFUT", token=iid, tick_size=tick, brexchange="OKX", contract_value=ct_val))
        if okx_rows:
            return upsert_contracts(okx_rows, prune_crypto=False, brexchange="OKX", fallback=True)
    except Exception as exc:
        last_err = exc
    raise RuntimeError(f"Crypto perpetual contract sources unavailable: {last_err}")
