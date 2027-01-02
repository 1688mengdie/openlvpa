from datetime import datetime, timedelta, timezone

import pandas as pd

from broker.cngm.api import gm_session
from broker.cngm.api.auth_api import parse_auth_token
from broker.cngm.api.contract_map import INTERVAL_MAP, from_gm_symbol, to_gm_symbol


def _opt_float(value):
    try:
        f = float(value)
        return None if f != f or f in (float("inf"), float("-inf")) else f
    except (TypeError, ValueError):
        return None


BJ_TZ = timezone(timedelta(hours=8))
timeframe_map = INTERVAL_MAP


def _bar_ts(value):
    if isinstance(value, datetime):
        dt = value
    else:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=BJ_TZ)
    return int(dt.timestamp())


def _bar_open_ts(bar, interval):
    bob = bar.get("bob")
    if bob is not None and str(bob) != "":
        return _bar_ts(bob)
    eob = bar.get("eob")
    if eob is None:
        return None
    freq = INTERVAL_MAP[interval]
    secs = 86400 if freq == "1d" else int(freq[:-1])
    return _bar_ts(eob) - secs


def _quote_ts(tick):
    created = tick.get("created_at")
    if created is None or str(created) == "":
        return None
    try:
        return _bar_ts(created) * 1000
    except Exception:
        return None


def _quote_dict(tick):
    quotes = tick.get("quotes") or []
    q0 = quotes[0] if quotes else {}
    vol = _opt_float(tick.get("cum_volume"))
    return {
        "bid": _opt_float(q0.get("bid_p")),
        "ask": _opt_float(q0.get("ask_p")),
        "open": _opt_float(tick.get("open")),
        "high": _opt_float(tick.get("high")),
        "low": _opt_float(tick.get("low")),
        "ltp": _opt_float(tick.get("price")),
        "prev_close": _opt_float(tick.get("pre_close")),
        "volume": None if vol is None else int(vol),
        "oi": _opt_float(tick.get("cum_position")),
        "timestamp": _quote_ts(tick),
    }


class BrokerData:
    def __init__(self, auth_token):
        self.auth_token = auth_token
        self.token, self.account_id = parse_auth_token(auth_token)
        self.timeframe_map = INTERVAL_MAP

    def _call(self, op, **kwargs):
        return gm_session.call(op, kwargs, token=self.token, account_id=self.account_id, timeout=60)

    def _tick(self, symbol, exchange):
        gm_symbol = to_gm_symbol(symbol, exchange)
        ticks = self._call("current", symbols=gm_symbol) or []
        if not ticks:
            raise RuntimeError(f"No GM quote returned for {gm_symbol}")
        return ticks[0]

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        cols = ["timestamp", "open", "high", "low", "close", "volume", "oi"]
        if interval not in INTERVAL_MAP:
            raise ValueError(f"Unsupported cngm interval: {interval}")
        s_dt = datetime.fromisoformat(str(start_date))
        e_raw = str(end_date)
        e_dt = datetime.fromisoformat(e_raw)
        if len(e_raw.strip()) <= 10:
            e_dt = e_dt.replace(hour=23, minute=59, second=59)
        start_ts = int((s_dt if s_dt.tzinfo else s_dt.replace(tzinfo=BJ_TZ)).timestamp())
        end_ts = int((e_dt if e_dt.tzinfo else e_dt.replace(tzinfo=BJ_TZ)).timestamp())
        bars = self._call(
            "history",
            symbol=to_gm_symbol(symbol, exchange),
            frequency=INTERVAL_MAP[interval],
            start_time=s_dt.strftime("%Y-%m-%d %H:%M:%S"),
            end_time=e_dt.strftime("%Y-%m-%d %H:%M:%S"),
            adjust=0,
            df=False,
        ) or []
        rows = []
        for b in bars:
            ts = _bar_open_ts(b, interval)
            o = _opt_float(b.get("open"))
            if ts is None or o is None or o <= 0 or ts < start_ts or ts > end_ts:
                continue
            vol = _opt_float(b.get("volume"))
            rows.append({
                "timestamp": ts, "open": o,
                "high": _opt_float(b.get("high")),
                "low": _opt_float(b.get("low")),
                "close": _opt_float(b.get("close")),
                "volume": None if vol is None else int(vol),
                "oi": _opt_float(b.get("position")),
            })
        if not rows:
            return pd.DataFrame(columns=cols)
        out = pd.DataFrame(rows, columns=cols).astype({"timestamp": "int64"})
        for col in ("high", "low", "close"):
            out[col] = pd.Series(out[col], index=out.index, dtype=float)
        out["volume"] = pd.Series(out["volume"], index=out.index, dtype="Int64")
        out["oi"] = pd.Series(list(out["oi"]), index=out.index, dtype=object)
        return out

    def get_quotes(self, symbol, exchange):
        return _quote_dict(self._tick(symbol, exchange))

    def get_multiquotes(self, symbols):
        items = list(symbols or [])
        if not items:
            return []
        gm_syms = [to_gm_symbol(it["symbol"], it["exchange"]) for it in items]
        try:
            ticks = self._call("current", symbols=",".join(gm_syms)) or []
            by_symbol = {str(t.get("symbol")): t for t in ticks}
        except Exception:
            by_symbol = None
        out = []
        for it, gs in zip(items, gm_syms):
            s, e = it.get("symbol"), it.get("exchange")
            try:
                tick = by_symbol.get(gs) if by_symbol is not None else None
                if tick is None:
                    tick = self._tick(s, e)
                out.append({"symbol": s, "exchange": e, "data": _quote_dict(tick)})
            except Exception as exc:
                out.append({"symbol": s, "exchange": e, "error": str(exc)})
        return out

    def get_depth(self, symbol, exchange):
        tick = self._tick(symbol, exchange)
        quotes = tick.get("quotes") or []
        bids = []
        asks = []
        buy_qtys, sell_qtys = [], []
        for i in range(5):
            q = quotes[i] if i < len(quotes) else {}
            bp = _opt_float(q.get("bid_p"))
            ap = _opt_float(q.get("ask_p"))
            bv = _opt_float(q.get("bid_v"))
            av = _opt_float(q.get("ask_v"))
            bids.append({"price": bp, "quantity": None if bv is None else int(bv)})
            asks.append({"price": ap, "quantity": None if av is None else int(av)})
            if bp:
                buy_qtys.append(bv or 0.0)
            if ap:
                sell_qtys.append(av or 0.0)
        snap = _quote_dict(tick)
        return {
            "bids": bids, "asks": asks,
            "high": snap["high"], "low": snap["low"], "ltp": snap["ltp"],
            "open": snap["open"], "prev_close": snap["prev_close"],
            "volume": snap["volume"], "oi": snap["oi"],
            "totalbuyqty": sum(buy_qtys) if buy_qtys else None,
            "totalsellqty": sum(sell_qtys) if sell_qtys else None,
        }


__all__ = ["BrokerData", "timeframe_map", "from_gm_symbol"]
