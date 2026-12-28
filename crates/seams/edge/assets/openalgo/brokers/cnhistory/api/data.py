from broker.cnhistory.api.cn_common import (
    TIMEFRAME_MAP,
    fetch_snapshots,
    get_cached_history,
    register_public_keys,
)

timeframe_map = TIMEFRAME_MAP


class BrokerData:
    def __init__(self, auth_token):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        from broker.cnhistory.api.cn_common import _parse_window
        from broker.cnhistory.hist1m.read import BUCKET_MS, get_local_1m_bars
        if interval in BUCKET_MS:
            local = get_local_1m_bars(symbol, exchange, _parse_window(start_date) * 1000, _parse_window(end_date, end=True) * 1000 + 999, interval)
            if not local.empty:
                return local
        return get_cached_history(symbol, exchange, interval, start_date, end_date)

    def get_quotes(self, symbol, exchange):
        snap = fetch_snapshots([(symbol, exchange)]).get((symbol, exchange.upper()))
        if not snap:
            raise ValueError(f"No quote returned for {exchange}:{symbol}")
        return {k: snap[k] for k in ("bid", "ask", "bid_qty", "ask_qty", "open", "high", "low", "ltp", "prev_close", "volume", "oi")}

    def get_multiquotes(self, symbols):
        pairs = [(s["symbol"], s["exchange"]) for s in symbols]
        snaps = fetch_snapshots(pairs)
        out = []
        for s, e in pairs:
            snap = snaps.get((s, e.upper()))
            if snap:
                q = {k: snap[k] for k in ("bid", "ask", "bid_qty", "ask_qty", "open", "high", "low", "ltp", "prev_close", "volume", "oi")}
                out.append({"symbol": s, "exchange": e, "data": q})
            else:
                out.append({"symbol": s, "exchange": e, "error": "No quote returned"})
        return out

    def get_depth(self, symbol, exchange):
        snap = fetch_snapshots([(symbol, exchange)]).get((symbol, exchange.upper()))
        if not snap:
            raise ValueError(f"No depth returned for {exchange}:{symbol}")
        return {
            "bids": snap["bids"], "asks": snap["asks"],
            "high": snap["high"], "low": snap["low"], "ltp": snap["ltp"],
            "ltq": snap.get("last_trade_quantity", 0), "open": snap["open"],
            "prev_close": snap["prev_close"], "volume": snap["volume"], "oi": snap["oi"],
            "totalbuyqty": sum(b["quantity"] for b in snap["bids"]),
            "totalsellqty": sum(a["quantity"] for a in snap["asks"]),
        }
