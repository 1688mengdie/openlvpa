import pandas as pd

from broker._shared.cn_common import (
    COLUMNS, TIMEFRAME_MAP, fetch_snapshots, get_cached_history,
)
from broker._shared.http_feed import QUOTE_KEYS, depth_from_quote

timeframe_map = TIMEFRAME_MAP


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        df = get_cached_history(symbol, exchange, interval, start_date, end_date, db_name="cnquotes_klines.db")
        out = df.loc[:, COLUMNS].copy() if all(c in df.columns for c in COLUMNS) else pd.DataFrame(columns=COLUMNS)
        if not out.empty:
            out["timestamp"] = out["timestamp"].astype("int64")
            out["oi"] = pd.Series([None if pd.isna(v) else v for v in out["oi"]], index=out.index, dtype=object)
        return out.reset_index(drop=True)

    def get_quotes(self, symbol, exchange):
        snap = fetch_snapshots([(symbol, exchange)]).get((symbol, exchange.upper()))
        if not snap:
            raise ValueError(f"No quote returned for {exchange}:{symbol}")
        return {k: (snap.get("oi") if k == "oi" else snap.get(k, 0)) for k in QUOTE_KEYS}

    def get_multiquotes(self, symbols):
        pairs = [(s["symbol"], s["exchange"]) for s in symbols]
        snaps = fetch_snapshots(pairs)
        out = []
        for s, e in pairs:
            snap = snaps.get((s, e.upper()))
            if snap:
                out.append({"symbol": s, "exchange": e, "data": {k: (snap.get("oi") if k == "oi" else snap.get(k, 0)) for k in QUOTE_KEYS}})
            else:
                out.append({"symbol": s, "exchange": e, "error": "No quote returned"})
        return out

    def get_depth(self, symbol, exchange):
        snap = fetch_snapshots([(symbol, exchange)]).get((symbol, exchange.upper()))
        if not snap:
            raise ValueError(f"No depth returned for {exchange}:{symbol}")
        return depth_from_quote(snap, snap.get("bids"), snap.get("asks"))


__all__ = ["BrokerData", "timeframe_map", "fetch_snapshots"]