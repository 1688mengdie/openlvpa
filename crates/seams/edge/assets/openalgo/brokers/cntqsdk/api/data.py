import math
import time
import uuid
from datetime import datetime, timedelta, timezone

SH_TZ = timezone(timedelta(hours=8))

import pandas as pd

from broker._shared import delta_est
from broker.cntqsdk.api.contract_map import INTERVAL_SECONDS, clean_float, to_tq_symbol
from broker.cntqsdk.api.tq_session import require_session, watch
from tqsdk.exceptions import TqTimeoutError


def _oi_float(value):
    try:
        f = float(value)
        return f if not math.isnan(f) and not math.isinf(f) else None
    except (TypeError, ValueError):
        return None


def _quote_ts_ms(quote):
    raw = getattr(quote, "datetime", None)
    if not raw:
        return None
    if isinstance(raw, (int, float)):
        v = float(raw)
        if math.isnan(v) or math.isinf(v) or v <= 0:
            return None
        return int(v // 10**6) if v > 10**15 else int(v * 1000)
    try:
        dt = datetime.fromisoformat(str(raw).strip())
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=SH_TZ)
        return int(dt.timestamp() * 1000)
    except ValueError:
        return None


timeframe_map = INTERVAL_SECONDS


def _quote_dict(quote):
    prev_close = _oi_float(getattr(quote, "pre_close", None))
    if prev_close is None:
        prev_close = _oi_float(getattr(quote, "pre_settlement", None))
    return {
        "bid": _oi_float(getattr(quote, "bid_price1", None)),
        "ask": _oi_float(getattr(quote, "ask_price1", None)),
        "open": _oi_float(getattr(quote, "open", None)),
        "high": _oi_float(getattr(quote, "highest", None)),
        "low": _oi_float(getattr(quote, "lowest", None)),
        "ltp": _oi_float(getattr(quote, "last_price", None)),
        "prev_close": prev_close,
        "volume": _oi_float(getattr(quote, "volume", None)),
        "oi": _oi_float(getattr(quote, "open_interest", None)),
        "timestamp": _quote_ts_ms(quote),
    }


def fetch_tq_quote(auth_token, symbol, exchange):
    watch(symbol, exchange)
    session = require_session(auth_token)
    tq_symbol = to_tq_symbol(symbol, exchange)

    def _fetch():
        api = session.api
        quote = api.get_quote(tq_symbol)
        deadline = time.time() + 5
        while time.time() < deadline:
            if _oi_float(getattr(quote, "last_price", None)):
                return _quote_dict(quote)
            api.wait_update(deadline=min(deadline, time.time() + 0.3))
        if _oi_float(getattr(quote, "last_price", None)):
            return _quote_dict(quote)
        raise TqTimeoutError(f"Timed out waiting for TqSdk quote of {tq_symbol}")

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
        session = require_session(self.auth_token)
        tq_symbol = to_tq_symbol(symbol, exchange)
        start_ns = start_ts * 10**9
        end_ns = end_ts * 10**9

        def _is_ready(api, chart_id, pack):
            chart = api._data.get("charts", {}).get(chart_id, {})
            state = chart.get("state") or {}
            return bool(chart.get("ready", False)) and all(state.get(k) == v for k, v in pack.items())

        def _fetch():
            api = session.api
            api.get_quote(tq_symbol)
            api._auth._has_md_grants(tq_symbol)
            dur_ns = secs * 10**9
            chart_id = uuid.uuid4().hex
            cursor_ns = min(end_ns, int(time.time() * 10**9))
            collected = {}
            last_view = 200
            try:
                for _ in range(10_000):
                    if cursor_ns <= start_ns:
                        break
                    remaining = (cursor_ns - start_ns) // 10**9
                    view_width = min(10_000, max(200, remaining // secs + 10))
                    last_view = view_width
                    pack = {
                        "aid": "set_chart",
                        "chart_id": chart_id,
                        "ins_list": tq_symbol,
                        "duration": dur_ns,
                        "view_width": view_width,
                        "focus_datetime": int(cursor_ns),
                        "focus_position": view_width,
                    }
                    api._send_pack(pack)
                    deadline = time.time() + 10
                    ready = False
                    while time.time() < deadline:
                        if _is_ready(api, chart_id, pack):
                            ready = True
                            break
                        api.wait_update(deadline=deadline)
                    if not ready and _is_ready(api, chart_id, pack):
                        ready = True
                    if not ready:
                        raise TqTimeoutError(f"Timed out fetching TqSdk klines for {tq_symbol} ({secs}s)")
                    chart = api._data.get("charts", {}).get(chart_id, {})
                    left_id, right_id = int(chart.get("left_id", -1)), int(chart.get("right_id", -1))
                    data = api._data.get("klines", {}).get(tq_symbol, {}).get(str(dur_ns), {}).get("data", {})
                    dts = []
                    for kid in range(max(0, left_id), right_id + 1):
                        item = data.get(str(kid))
                        if not item:
                            continue
                        dt = int(item.get("datetime") or 0)
                        if dt <= 0 or dt > cursor_ns:
                            continue
                        dts.append(dt)
                        if start_ns <= dt <= end_ns:
                            collected[dt] = {
                                "datetime": dt,
                                "open": _oi_float(item.get("open")),
                                "high": _oi_float(item.get("high")),
                                "low": _oi_float(item.get("low")),
                                "close": _oi_float(item.get("close")),
                                "volume": _oi_float(item.get("volume")),
                                "close_oi": _oi_float(item.get("close_oi")),
                            }
                    if not dts:
                        break
                    min_dt = min(dts)
                    if min_dt >= cursor_ns or min_dt <= start_ns:
                        break
                    cursor_ns = min_dt
            finally:
                api._send_pack({
                    "aid": "set_chart",
                    "chart_id": chart_id,
                    "ins_list": "",
                    "duration": dur_ns,
                    "view_width": last_view,
                })
                api.wait_update(deadline=time.time() + 0.5)
            rows = [collected[k] for k in sorted(collected)]
            return pd.DataFrame(rows, columns=["datetime", "open", "high", "low", "close", "volume", "close_oi"])

        df = session.call(_fetch)
        if df is None or df.empty or "datetime" not in df.columns:
            return pd.DataFrame(columns=cols)
        oi_s = df["close_oi"].map(_oi_float) if "close_oi" in df.columns else pd.Series([None] * len(df), index=df.index)
        vol_s = df["volume"].map(_oi_float)
        out = pd.DataFrame({
            "timestamp": (df["datetime"].astype("int64") // 10**9).astype("int64"),
            "open": df["open"].map(_oi_float),
            "high": df["high"].map(_oi_float),
            "low": df["low"].map(_oi_float),
            "close": df["close"].map(_oi_float),
            "volume": vol_s,
            "oi": oi_s,
        })
        out = out[out["open"].notna() & (out["open"] > 0)]
        out = out[(out["timestamp"] >= start_ts) & (out["timestamp"] <= end_ts)].reset_index(drop=True)
        out["volume"] = out["volume"].astype("Int64")
        try:
            buckets = delta_est.read_buckets(symbol, exchange, start_ts * 1000, end_ts * 1000, interval)
        except ValueError:
            buckets = None
        step_ms = secs * 1000
        deltas, sources = [], []
        for ts in out["timestamp"]:
            bt = (int(ts) * 1000 + delta_est.SH_OFFSET_MS) // step_ms * step_ms - delta_est.SH_OFFSET_MS
            seg = buckets.get(bt) if buckets is not None else None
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
            q = api.get_quote(tq_symbol)
            deadline = time.time() + 5
            while time.time() < deadline and _oi_float(getattr(q, "bid_price1", None)) is None:
                api.wait_update(deadline=min(deadline, time.time() + 0.3))
            bids, asks = [], []
            for i in range(1, 6):
                bp = _oi_float(getattr(q, f"bid_price{i}", None))
                ap = _oi_float(getattr(q, f"ask_price{i}", None))
                bv = _oi_float(getattr(q, f"bid_volume{i}", None))
                av = _oi_float(getattr(q, f"ask_volume{i}", None))
                if bp is not None or bv is not None:
                    bids.append({"price": bp, "quantity": bv})
                if ap is not None or av is not None:
                    asks.append({"price": ap, "quantity": av})
            if not bids and not asks:
                raise TqTimeoutError(f"Timed out waiting for TqSdk depth of {tq_symbol}")
            snap = _quote_dict(q)
            buy_qtys = [b["quantity"] for b in bids if b["quantity"] is not None]
            sell_qtys = [a["quantity"] for a in asks if a["quantity"] is not None]
            return {
                "bids": bids, "asks": asks,
                "high": snap["high"], "low": snap["low"], "ltp": snap["ltp"],
                "open": snap["open"], "prev_close": snap["prev_close"],
                "volume": snap["volume"], "oi": snap["oi"],
                "totalbuyqty": sum(buy_qtys) if buy_qtys else None,
                "totalsellqty": sum(sell_qtys) if sell_qtys else None,
            }

        return session.call(_fetch)
