from datetime import datetime, timedelta, timezone

import pandas as pd

from broker.cngm.api import gm_session
from broker.cngm.api.auth_api import parse_auth_token
from broker.cngm.api.contract_map import INTERVAL_MAP, clean_float, from_gm_symbol, to_gm_symbol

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


def _quote_dict(tick):
    quotes = tick.get("quotes") or []
    q0 = quotes[0] if quotes else {}
    return {
        "bid": clean_float(q0.get("bid_p")),
        "ask": clean_float(q0.get("ask_p")),
        "bid_qty": int(q0.get("bid_v") or 0),
        "ask_qty": int(q0.get("ask_v") or 0),
        "open": clean_float(tick.get("open")),
        "high": clean_float(tick.get("high")),
        "low": clean_float(tick.get("low")),
        "ltp": clean_float(tick.get("price")),
        "prev_close": clean_float(tick.get("pre_close")),
        "volume": int(clean_float(tick.get("cum_volume"))),
        "oi": int(clean_float(tick.get("cum_position"))),
        "open_interest": int(clean_float(tick.get("cum_position"))),
        "amount": clean_float(tick.get("cum_amount")),
        "bid_price1": clean_float(q0.get("bid_p")),
        "ask_price1": clean_float(q0.get("ask_p")),
        "upper_circuit": 0.0,
        "lower_circuit": 0.0,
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
        cols = ["timestamp", "open", "high", "low", "close", "volume", "oi", "open_interest", "amount"]
        if interval not in INTERVAL_MAP:
            return pd.DataFrame(columns=cols)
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
            ts = _bar_ts(b.get("eob") or b.get("bob"))
            o = clean_float(b.get("open"))
            if o <= 0 or ts < start_ts or ts > end_ts:
                continue
            oi_val = int(clean_float(b.get("position")))
            rows.append({
                "timestamp": ts, "open": o, "high": clean_float(b.get("high")),
                "low": clean_float(b.get("low")), "close": clean_float(b.get("close")),
                "volume": int(clean_float(b.get("volume"))), "oi": oi_val,
                "open_interest": oi_val, "amount": clean_float(b.get("amount")),
            })
        return pd.DataFrame(rows, columns=cols).astype({"timestamp": "int64", "volume": "int64", "oi": "int64", "open_interest": "int64"}) if rows else pd.DataFrame(columns=cols)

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
        for i in range(5):
            q = quotes[i] if i < len(quotes) else {}
            bids.append({"price": clean_float(q.get("bid_p")), "quantity": int(q.get("bid_v") or 0), "orders": 0})
            asks.append({"price": clean_float(q.get("ask_p")), "quantity": int(q.get("ask_v") or 0), "orders": 0})
        snap = _quote_dict(tick)
        return {
            "bids": bids, "asks": asks,
            "high": snap["high"], "low": snap["low"], "ltp": snap["ltp"],
            "ltq": 0, "open": snap["open"], "prev_close": snap["prev_close"],
            "volume": snap["volume"], "oi": snap["oi"],
            "totalbuyqty": sum(b["quantity"] for b in bids),
            "totalsellqty": sum(a["quantity"] for a in asks),
        }


__all__ = ["BrokerData", "timeframe_map", "from_gm_symbol"]
