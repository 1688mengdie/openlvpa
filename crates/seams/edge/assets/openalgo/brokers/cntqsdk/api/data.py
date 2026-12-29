import time
from datetime import datetime, timezone

import pandas as pd

from broker.cntqsdk.api.contract_map import INTERVAL_SECONDS, clean_float, to_tq_symbol
from broker.cntqsdk.api.tq_session import require_session

timeframe_map = INTERVAL_SECONDS


def _quote_dict(quote):
    return {
        "bid": clean_float(getattr(quote, "bid_price1", 0)),
        "ask": clean_float(getattr(quote, "ask_price1", 0)),
        "bid_qty": int(getattr(quote, "bid_volume1", 0) or 0),
        "ask_qty": int(getattr(quote, "ask_volume1", 0) or 0),
        "open": clean_float(getattr(quote, "open", 0)),
        "high": clean_float(getattr(quote, "highest", 0)),
        "low": clean_float(getattr(quote, "lowest", 0)),
        "ltp": clean_float(getattr(quote, "last_price", 0)),
        "prev_close": clean_float(getattr(quote, "pre_close", 0)) or clean_float(getattr(quote, "pre_settlement", 0)),
        "volume": int(clean_float(getattr(quote, "volume", 0))),
        "oi": int(clean_float(getattr(quote, "open_interest", 0))),
        "open_interest": int(clean_float(getattr(quote, "open_interest", 0))),
        "amount": clean_float(getattr(quote, "amount", 0)),
        "bid_price1": clean_float(getattr(quote, "bid_price1", 0)),
        "ask_price1": clean_float(getattr(quote, "ask_price1", 0)),
        "upper_circuit": clean_float(getattr(quote, "upper_limit", 0)),
        "lower_circuit": clean_float(getattr(quote, "lower_limit", 0)),
    }


def fetch_tq_quote(auth_token, symbol, exchange):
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
        cols = ["timestamp", "open", "high", "low", "close", "volume", "oi", "open_interest", "amount"]
        if interval not in INTERVAL_SECONDS:
            return pd.DataFrame(columns=cols)
        secs = INTERVAL_SECONDS[interval]
        start_ts = int(datetime.fromisoformat(str(start_date)[:10]).replace(tzinfo=timezone.utc).timestamp())
        end_ts = int(datetime.fromisoformat(str(end_date)[:10]).replace(tzinfo=timezone.utc).timestamp()) + 86400 - 1
        span = max(1, (end_ts - start_ts) // secs + 5)
        count = min(10000, max(50, span))
        session = require_session(self.auth_token)
        tq_symbol = to_tq_symbol(symbol, exchange)

        def _fetch():
            api = session.api
            df = api.get_kline_serial(tq_symbol, secs, data_length=count)
            api.wait_update(deadline=time.time() + 2)
            return df.copy()

        df = session.call(_fetch)
        if df is None or df.empty or "datetime" not in df.columns:
            return pd.DataFrame(columns=cols)
        oi_s = df["close_oi"].map(clean_float) if "close_oi" in df.columns else pd.Series(0.0, index=df.index)
        vol_s = df["volume"].map(clean_float)
        amount_s = df["amount"].map(clean_float) if "amount" in df.columns else vol_s * (df["high"].map(clean_float) + df["low"].map(clean_float) + df["close"].map(clean_float)) / 3
        out = pd.DataFrame({
            "timestamp": (df["datetime"].astype("int64") // 10**9).astype("int64"),
            "open": df["open"].map(clean_float),
            "high": df["high"].map(clean_float),
            "low": df["low"].map(clean_float),
            "close": df["close"].map(clean_float),
            "volume": vol_s.astype("int64"),
            "oi": oi_s.astype("int64"),
            "open_interest": oi_s.astype("int64"),
            "amount": amount_s,
        })
        out = out[out["open"] > 0]
        out = out[(out["timestamp"] >= start_ts) & (out["timestamp"] <= end_ts)]
        return out[cols].reset_index(drop=True)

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
            bids = [{"price": clean_float(getattr(q, f"bid_price{i}", 0)), "quantity": int(getattr(q, f"bid_volume{i}", 0) or 0), "orders": 0} for i in range(1, 6)]
            asks = [{"price": clean_float(getattr(q, f"ask_price{i}", 0)), "quantity": int(getattr(q, f"ask_volume{i}", 0) or 0), "orders": 0} for i in range(1, 6)]
            snap = _quote_dict(q)
            return {
                "bids": bids, "asks": asks,
                "high": snap["high"], "low": snap["low"], "ltp": snap["ltp"],
                "ltq": 0, "open": snap["open"], "prev_close": snap["prev_close"],
                "volume": snap["volume"], "oi": snap["oi"],
                "totalbuyqty": sum(b["quantity"] for b in bids),
                "totalsellqty": sum(a["quantity"] for a in asks),
            }

        return session.call(_fetch)
