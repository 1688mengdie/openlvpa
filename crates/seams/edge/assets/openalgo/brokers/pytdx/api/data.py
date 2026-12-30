from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd
from broker.pytdx.api.http_feed import COLUMNS, QUOTE_KEYS, cached_history, depth_from_quote
from broker.pytdx.api.tdx_client import call

TIMEFRAME_MAP = {"D": 4, "1m": 8, "5m": 0, "15m": 1, "30m": 2, "1h": 3}
timeframe_map = TIMEFRAME_MAP
TZ_SH = ZoneInfo("Asia/Shanghai")


def _market(exchange):
    ex = str(exchange).upper()
    if ex not in ("SH", "SZ"):
        raise ValueError(f"Unsupported pytdx exchange: {exchange}")
    return 1 if ex == "SH" else 0


def _row(item):
    dt = datetime(int(item["year"]), int(item["month"]), int(item["day"]),
                  int(item.get("hour", 0)), int(item.get("minute", 0)), tzinfo=TZ_SH)
    return (int(dt.timestamp()), float(item["open"]), float(item["high"]), float(item["low"]),
            float(item["close"]), float(item.get("vol") or item.get("volume") or 0), 0.0)


def fetch_bars(symbol, exchange, interval, start_date, end_date):
    cat = TIMEFRAME_MAP.get(interval)
    if cat is None:
        raise ValueError(f"Unsupported pytdx interval: {interval}")
    ex = str(exchange).upper()
    market = _market(ex)
    sym = str(symbol).strip().split(".")[-1]
    is_index = (ex == "SH" and sym.startswith("000")) or (ex == "SZ" and sym.startswith("399"))

    def load():
        out = {}
        for page in range(8):
            chunk = call(lambda api, m=market, s=sym, st=page * 800: (api.get_index_bars if is_index else api.get_security_bars)(cat, m, s, st, 800)) or []
            if not chunk:
                break
            for it in chunk:
                try:
                    r = _row(it)
                    out[r[0]] = r
                except (KeyError, TypeError, ValueError):
                    continue
            oldest = min(r[0] for r in out.values()) if out else None
            if len(chunk) < 800 or oldest is None or datetime.fromtimestamp(oldest, TZ_SH).strftime("%Y-%m-%d") <= str(start_date)[:10]:
                break
        rows = sorted(out.values(), key=lambda r: r[0])
        return pd.DataFrame(rows, columns=COLUMNS)

    return cached_history("pytdx", sym, exchange, interval, start_date, end_date, lambda s, e: load())


def _map_quote(q):
    bids = [{"price": float(q.get(f"bid{i}", 0) or 0), "quantity": float(q.get(f"bid_vol{i}", 0) or 0)} for i in range(1, 6)]
    asks = [{"price": float(q.get(f"ask{i}", 0) or 0), "quantity": float(q.get(f"ask_vol{i}", 0) or 0)} for i in range(1, 6)]
    return {
        "ltp": float(q.get("price", 0) or 0), "open": float(q.get("open", 0) or 0),
        "high": float(q.get("high", 0) or 0), "low": float(q.get("low", 0) or 0),
        "prev_close": float(q.get("last_close", 0) or 0), "volume": float(q.get("vol", 0) or 0), "oi": 0.0,
        "bid": bids[0]["price"], "ask": asks[0]["price"],
        "bid_qty": bids[0]["quantity"], "ask_qty": asks[0]["quantity"],
        "bids": bids, "asks": asks,
    }


def _raw_quotes(pairs):
    mkt_pairs = [(_market(e), str(s).strip().split(".")[-1]) for s, e in pairs]
    raw = call(lambda api: api.get_security_quotes(mkt_pairs)) or []
    by_code = {str(r.get("code")): _map_quote(r) for r in raw if isinstance(r, dict)}
    return {pairs[i]: by_code.get(p[1]) for i, p in enumerate(mkt_pairs)}


def fetch_quote(symbol, exchange):
    sym = str(symbol).strip().split(".")[-1]
    q = _raw_quotes([(sym, exchange.upper())]).get((sym, exchange.upper()))
    if not q or q["ltp"] <= 0:
        raise ValueError(f"pytdx returned no quote for {sym}.{exchange}")
    return q


class BrokerData:
    def __init__(self, auth_token=None):
        self.auth_token = auth_token
        self.timeframe_map = TIMEFRAME_MAP

    def get_history(self, symbol, exchange, interval, start_date, end_date):
        return fetch_bars(symbol, exchange, interval, start_date, end_date)

    def get_quotes(self, symbol, exchange):
        q = fetch_quote(symbol, exchange)
        return {k: q.get(k, 0) for k in QUOTE_KEYS}

    def get_multiquotes(self, symbols):
        pairs = [(str(it["symbol"]).strip().split(".")[-1], str(it["exchange"]).upper()) for it in symbols]
        raw = _raw_quotes(pairs)
        out = []
        for it, p in zip(symbols, pairs):
            q = raw.get(p)
            if q and q["ltp"] > 0:
                out.append({"symbol": it["symbol"], "exchange": it["exchange"], "data": {k: q.get(k, 0) for k in QUOTE_KEYS}})
            else:
                out.append({"symbol": it["symbol"], "exchange": it["exchange"], "error": f"pytdx returned no quote for {p[0]}"})
        return out

    def get_depth(self, symbol, exchange):
        q = fetch_quote(symbol, exchange)
        return depth_from_quote(q, q["bids"], q["asks"])
