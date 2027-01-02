import pandas as pd

from broker._shared.cn_common import (
    COLUMNS,
    TIMEFRAME_MAP,
    fetch_snapshots,
    get_cached_history,
    FUT_EXCHANGES,
    is_crypto_exchange,
)
from broker._shared.http_feed import QUOTE_KEYS, depth_from_quote


timeframe_map = TIMEFRAME_MAP


def _covers_window(ts_list, step_s, start_s, end_s):
    ts_set = {int(t) for t in ts_list}
    if not ts_set or end_s < start_s:
        return end_s < start_s
    t = start_s - (start_s % step_s)
    while t <= end_s:
        if t in ts_set:
            t += step_s
            continue
        nxt_vals = [ts for ts in ts_set if ts >= t]
        nxt = min(nxt_vals) if nxt_vals else None
        if nxt is None or (nxt - t) > 15 * step_s:
            return False
        t = nxt
    return True


def _normalize(df):
    cols = COLUMNS + ["delta", "delta_source"]
    if df is None or df.empty or not all(c in df.columns for c in COLUMNS):
        return pd.DataFrame(columns=cols)
    out = df.reindex(columns=cols).copy()
    out["timestamp"] = out["timestamp"].astype("int64")
    out["oi"] = out["oi"].where(pd.notna(out["oi"]), None).astype(object)
    out["oi"] = [None if pd.isna(v) else v for v in out["oi"]]
    out["delta"] = out["delta"].astype(object).where(pd.notna(out["delta"]), None)
    out["delta_source"] = out["delta_source"].astype(object).where(pd.notna(out["delta_source"]), None)
    return out.reset_index(drop=True)


class BrokerData:
    def __init__(self, auth_token):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        from datetime import datetime, timezone
        from broker._shared.cn_common import _parse_window, normalize_fut_oa_symbol
        from broker.cnhistory.hist1m.read import BUCKET_MS, get_local_1m_bars, get_local_crypto_bars
        from broker.cnhistory.hist1m.sync_1m import backfill_1m_range
        ex = str(exchange or "").strip().upper()
        if is_crypto_exchange(ex):
            from broker._shared.contract_store import native_perp_symbol
            symbol = native_perp_symbol(symbol)
            iv = "1d" if interval == "D" else interval
            if iv not in BUCKET_MS and interval not in ("W", "M"):
                raise ValueError(f"Unsupported CRYPTO interval: {interval}")
            s_utc = int(datetime.strptime(str(start_date)[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() * 1000)
            e_utc = int(datetime.strptime(str(end_date)[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() * 1000) + 86_399_999
            backfill_1m_range(symbol, s_utc, e_utc)
            df = get_local_crypto_bars(symbol, s_utc, e_utc, iv)
            if df is None or df.empty:
                raise ValueError(f"No CRYPTO history data for {exchange}:{symbol}")
            return _normalize(df)
        if ex in FUT_EXCHANGES:
            symbol = normalize_fut_oa_symbol(symbol, ex)
        start_ms = _parse_window(start_date) * 1000
        end_ms = _parse_window(end_date, end=True) * 1000 + 999
        local_iv = "1d" if interval == "D" else interval
        if interval not in TIMEFRAME_MAP:
            raise ValueError(f"Unsupported cnhistory interval: {interval}")
        if local_iv in BUCKET_MS:
            import time as _time
            bar_ms = BUCKET_MS[local_iv]
            closed_end = min(end_ms, int(_time.time() * 1000) - bar_ms)
            local = get_local_1m_bars(symbol, exchange, start_ms, end_ms, local_iv)
            if not local.empty and _covers_window(local["timestamp"].tolist(), bar_ms // 1000, start_ms // 1000, closed_end // 1000):
                return _normalize(local)
            fetched = _normalize(get_cached_history(symbol, exchange, interval, start_date, end_date))
            merged = pd.concat([local, fetched], ignore_index=True) if not local.empty else fetched
            merged = merged.drop_duplicates(subset=["timestamp"]).sort_values("timestamp").reset_index(drop=True)
            if merged.empty or (closed_end >= start_ms and not _covers_window(merged["timestamp"].tolist(), bar_ms // 1000, start_ms // 1000, closed_end // 1000)):
                raise ValueError(f"Incomplete cnhistory history for {exchange}:{symbol} {start_date}..{end_date} {interval}")
            return _normalize(merged)
        return _normalize(get_cached_history(symbol, exchange, interval, start_date, end_date))
    def get_quotes(self, symbol, exchange):
        snap = fetch_snapshots([(symbol, exchange)]).get((symbol, exchange.upper()))
        if not snap:
            raise ValueError(f"No quote returned for {exchange}:{symbol}")
        return {k: snap.get(k) for k in QUOTE_KEYS}

    def get_multiquotes(self, symbols):
        pairs = [(s["symbol"], s["exchange"]) for s in symbols]
        snaps = fetch_snapshots(pairs)
        out = []
        for s, e in pairs:
            snap = snaps.get((s, e.upper()))
            if snap:
                out.append({"symbol": s, "exchange": e, "data": {k: snap.get(k) for k in QUOTE_KEYS}})
            else:
                out.append({"symbol": s, "exchange": e, "error": "No quote returned"})
        return out

    def get_depth(self, symbol, exchange):
        snap = fetch_snapshots([(symbol, exchange)]).get((symbol, exchange.upper()))
        if not snap:
            raise ValueError(f"No depth returned for {exchange}:{symbol}")
        return depth_from_quote(snap, snap.get("bids"), snap.get("asks"))
