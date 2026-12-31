import math
import time
from datetime import datetime, timedelta, timezone

SH_TZ = timezone(timedelta(hours=8))

import pandas as pd

from broker._shared import delta_est
from broker.cntqsdk.api.contract_map import INTERVAL_SECONDS, clean_float, to_tq_symbol
from broker.cntqsdk.api.tq_session import require_session, watch


def _oi_float(value):
    try:
        f = float(value)
        return f if not math.isnan(f) and not math.isinf(f) else None
    except (TypeError, ValueError):
        return None

timeframe_map = INTERVAL_SECONDS


def _quote_dict(quote):
    return {
        "bid": clean_float(getattr(quote, "bid_price1", 0)),
        "ask": clean_float(getattr(quote, "ask_price1", 0)),
        "open": clean_float(getattr(quote, "open", 0)),
        "high": clean_float(getattr(quote, "highest", 0)),
        "low": clean_float(getattr(quote, "lowest", 0)),
        "ltp": clean_float(getattr(quote, "last_price", 0)),
        "prev_close": clean_float(getattr(quote, "pre_close", 0)) or clean_float(getattr(quote, "pre_settlement", 0)),
        "volume": int(clean_float(getattr(quote, "volume", 0))),
        "oi": _oi_float(getattr(quote, "open_interest", None)),
    }


def fetch_tq_quote(auth_token, symbol, exchange):
    watch(symbol, exchange)
    session = require_session(auth_token)
    tq_symbol = to_tq_symbol(symbol, exchange)

    def _fetch():
        api = session.api
        api.wait_update(deadline=time.time() + 0.3)
        quote = api.get_quote(tq_symbol)
        deadline = time.time() + 5
        while clean_float(getattr(quote, "last_price", 0)) == 0 and time.time() < deadline:
            api.wait_update(deadline=time.time() + 0.3)
        return _quote_dict(quote)

    return session.call(_fetch)


class BrokerData:
    def __init__(self, auth_token):
        self.auth_token = auth_token
        self.timeframe_map = INTERVAL_SECONDS

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        watch(symbol, exchange)
        cols = ["timestamp", "open", "high", "low", "close", "volume", "oi", "delta", "delta_source"]
        if interval not in INTERVAL_SECONDS:
            raise ValueError(f"Unsupported cntqsdk interval: {interval}")
        secs = INTERVAL_SECONDS[interval]
        start_ts = int(datetime.fromisoformat(str(start_date)[:10]).replace(tzinfo=SH_TZ).timestamp())
        end_ts = int(datetime.fromisoformat(str(end_date)[:10]).replace(tzinfo=SH_TZ).timestamp()) + 86400 - 1
        span = max(1, (end_ts - start_ts) // secs + 5)
        session = require_session(self.auth_token)
        tq_symbol = to_tq_symbol(symbol, exchange)

        def _fetch():
            # get_kline_serial always pages back from the latest bar (max 10000 per call).
            # Grow data_length so older windows are reached; bounded by tqsdk free-window caps.
            api = session.api
            target = min(50_000, max(200, span))
            df = api.get_kline_serial(tq_symbol, secs, data_length=target)
            api.wait_update(deadline=time.time() + 2)
            for size in (10_000, 20_000, 50_000):
                if df is None or df.empty or "datetime" not in df.columns:
                    break
                oldest = int(df["datetime"].astype("int64").iloc[0] // 10**9)
                if oldest <= start_ts or size >= target:
                    break
                next_len = min(50_000, max(size, target))
                df = api.get_kline_serial(tq_symbol, secs, data_length=next_len)
                api.wait_update(deadline=time.time() + 2)
                if next_len == size:
                    break
            return df.copy() if df is not None else None

        df = session.call(_fetch)
        if df is None or df.empty or "datetime" not in df.columns:
            return pd.DataFrame(columns=cols)
        oi_s = df["close_oi"].map(_oi_float) if "close_oi" in df.columns else pd.Series([None] * len(df), index=df.index)
        vol_s = df["volume"].map(clean_float)
        out = pd.DataFrame({
            "timestamp": (df["datetime"].astype("int64") // 10**9).astype("int64"),
            "open": df["open"].map(clean_float),
            "high": df["high"].map(clean_float),
            "low": df["low"].map(clean_float),
            "close": df["close"].map(clean_float),
            "volume": vol_s.astype("int64"),
            "oi": oi_s,
        })
        out = out[out["open"] > 0]
        out = out[(out["timestamp"] >= start_ts) & (out["timestamp"] <= end_ts)].reset_index(drop=True)
        buckets = delta_est.read_buckets(symbol, exchange, start_ts * 1000, end_ts * 1000, interval)
        step_ms = secs * 1000
        deltas, sources = [], []
        for ts in out["timestamp"]:
            bt = (int(ts) * 1000 + delta_est.SH_OFFSET_MS) // step_ms * step_ms - delta_est.SH_OFFSET_MS
            seg = buckets.get(bt)
            deltas.append(float(seg[0] - seg[1]) if seg is not None else None)
            sources.append("quote_rule_estimated" if seg is not None else None)
        out["oi"] = pd.Series([None if v is None or (isinstance(v, float) and math.isnan(v)) else v for v in out["oi"]], index=out.index, dtype=object)
        out["delta"] = pd.Series(deltas, index=out.index, dtype=object)
        out["delta_source"] = pd.Series(sources, index=out.index, dtype=object)
        return out[cols]

    def get_quotes(self, symbol, exchange):
        return fetch_tq_quote(self.auth_token, symbol, exchange)

    def get_multiquotes(self, symbols):
        out = []
        for item in symbols or []:
            s, e = item.get("symbol"), item.get("exchange")
            try:
                out.append({"symbol": s, "exchange": e, "data": fetch_tq_quote(self.auth_token, s, e)})
            except Exception as exc:
                out.append({"symbol": s, "exchange": e, "error": str(exc)})
        return out

    def get_depth(self, symbol, exchange):
        session = require_session(self.auth_token)
        tq_symbol = to_tq_symbol(symbol, exchange)

        def _fetch():
            api = session.api
            api.wait_update(deadline=time.time() + 0.3)
            q = api.get_quote(tq_symbol)
            bids = [{"price": clean_float(getattr(q, f"bid_price{i}", 0)), "quantity": int(getattr(q, f"bid_volume{i}", 0) or 0)} for i in range(1, 6)]
            asks = [{"price": clean_float(getattr(q, f"ask_price{i}", 0)), "quantity": int(getattr(q, f"ask_volume{i}", 0) or 0)} for i in range(1, 6)]
            snap = _quote_dict(q)
            return {
                "bids": bids, "asks": asks,
                "high": snap["high"], "low": snap["low"], "ltp": snap["ltp"],
                "open": snap["open"], "prev_close": snap["prev_close"],
                "volume": snap["volume"], "oi": snap["oi"],
                "totalbuyqty": sum(b["quantity"] for b in bids),
                "totalsellqty": sum(a["quantity"] for a in asks),
            }

        return session.call(_fetch)
