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
        session = require_session(self.auth_token)
        tq_symbol = to_tq_symbol(symbol, exchange)
        start_ns = start_ts * 10**9
        end_ns = end_ts * 10**9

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
                        chart = api._data.get("charts", {}).get(chart_id, {})
                        state = chart.get("state") or {}
                        if chart.get("ready", False) and all(state.get(k) == v for k, v in pack.items()):
                            ready = True
                            break
                        if not api.wait_update(deadline=deadline):
                            raise TqTimeoutError(f"获取 {tq_symbol} ({secs}s) K线超时，请检查客户端及网络是否正常")
                    if not ready:
                        raise TqTimeoutError(f"获取 {tq_symbol} ({secs}s) K线超时，请检查客户端及网络是否正常")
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
                                "open": clean_float(item.get("open")),
                                "high": clean_float(item.get("high")),
                                "low": clean_float(item.get("low")),
                                "close": clean_float(item.get("close")),
                                "volume": clean_float(item.get("volume")),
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
