import pandas as pd

from broker.cnhistory.api.cn_common import (
    COLUMNS,
    TIMEFRAME_MAP,
    fetch_snapshots,
    get_cached_history,
)
from broker.cnhistory.api.http_feed import QUOTE_KEYS, depth_from_quote

timeframe_map = TIMEFRAME_MAP


def _normalize(df):
    out = df.loc[:, COLUMNS].copy() if all(c in df.columns for c in COLUMNS) else pd.DataFrame(columns=COLUMNS)
    if not out.empty:
        out["timestamp"] = out["timestamp"].astype("int64")
    return out.reset_index(drop=True)


class BrokerData:
    def __init__(self, auth_token):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        if interval not in TIMEFRAME_MAP:
            raise ValueError(f"Unsupported cnhistory interval: {interval}")
        from broker.cnhistory.api.cn_common import _parse_window
        from broker.cnhistory.hist1m.read import BUCKET_MS, get_local_1m_bars
        if interval in BUCKET_MS:
            local = get_local_1m_bars(symbol, exchange, _parse_window(start_date) * 1000, _parse_window(end_date, end=True) * 1000 + 999, interval)
            if not local.empty:
                return _normalize(local)
        return _normalize(get_cached_history(symbol, exchange, interval, start_date, end_date))

    def get_quotes(self, symbol, exchange):
        snap = fetch_snapshots([(symbol, exchange)]).get((symbol, exchange.upper()))
        if not snap:
            raise ValueError(f"No quote returned for {exchange}:{symbol}")
        return {k: snap.get(k, 0) for k in QUOTE_KEYS}

    def get_multiquotes(self, symbols):
        pairs = [(s["symbol"], s["exchange"]) for s in symbols]
        snaps = fetch_snapshots(pairs)
        out = []
        for s, e in pairs:
            snap = snaps.get((s, e.upper()))
            if snap:
                out.append({"symbol": s, "exchange": e, "data": {k: snap.get(k, 0) for k in QUOTE_KEYS}})
            else:
                out.append({"symbol": s, "exchange": e, "error": "No quote returned"})
        return out

    def get_depth(self, symbol, exchange):
        snap = fetch_snapshots([(symbol, exchange)]).get((symbol, exchange.upper()))
        if not snap:
            raise ValueError(f"No depth returned for {exchange}:{symbol}")
        return depth_from_quote(snap, snap.get("bids"), snap.get("asks"))
