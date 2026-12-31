from broker._shared.contract_store import contract_row, upsert_contracts
from broker.cntqsdk.api.auth_api import _credentials
from broker.cntqsdk.api.contract_map import from_tq_symbol, to_tq_symbol
from broker.cntqsdk.api.tq_session import close_session, import_tqsdk, open_session


def master_contract_download(*args, **kwargs):
    api_key, api_secret = _credentials()
    if not api_key or not api_secret:
        raise RuntimeError("Save TqSdk account and password in Broker Configuration before downloading contracts")
    token = open_session(api_key, api_secret, timeout=30)
    try:
        from broker.cntqsdk.api.tq_session import get_session
        session = get_session(token)
        api = session.api

        def _query():
            quotes = []
            for ins_class in ("FUTURE", "CONT"):
                for ex in ("SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX"):
                    quotes.extend(api.query_quotes(ins_class=ins_class, exchange_id=ex, expired=False) or [])
            if not quotes:
                raise RuntimeError("TqSdk query_quotes returned no active futures contracts")
            df = api.query_symbol_info(quotes)
            return df

        df = session.call(_query)
    finally:
        close_session(token)

    rows = {}
    for r in df.to_dict("records"):
        tq_sym = str(r.get("instrument_id") or "")
        if not tq_sym or "@" in tq_sym and tq_sym.startswith("KQ.m@") is False:
            continue
        try:
            if tq_sym.startswith("KQ.m@"):
                inner = tq_sym.split("@", 1)[1]
                raw_ex, code = inner.split(".", 1)
                symbol = f"{code.upper()}0"
                exchange = raw_ex.upper()
                is_main = True
            else:
                symbol, exchange = from_tq_symbol(tq_sym)
                is_main = False
            if exchange not in ("SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX"):
                continue
        except Exception:
            continue
        lotsize = int(float(r.get("volume_multiple") or 0) or 0)
        tick = float(r.get("price_tick") or 0.01)
        name = str(r.get("instrument_name") or symbol)
        display = symbol if is_main else symbol.upper() if exchange == "CZCE" else symbol
        row = contract_row(display, exchange, name, tq_sym, max(1, lotsize), "FUT", token=tq_sym, tick_size=tick)
        rows[(row["symbol"], exchange)] = row
    if not rows:
        raise RuntimeError("TqSdk symbol info returned no valid domestic futures contracts")
    return upsert_contracts(rows.values())
