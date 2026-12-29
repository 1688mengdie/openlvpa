import importlib
import sqlite3
import threading
import time
from datetime import date, datetime, time as dtime
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pandas as pd
import requests

from websocket_proxy.base_adapter import BaseBrokerWebSocketAdapter

COLUMNS = ["timestamp", "open", "high", "low", "close", "volume", "oi"]
DB_PATH = Path(__file__).resolve().parents[3] / "db" / "cnhistory_klines.db"
_WRITE_LOCK = threading.Lock()
SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenLVPA/1.0"})
QUOTE_KEYS = ("bid", "ask", "open", "high", "low", "ltp", "prev_close", "volume", "oi")


def http_get(url, params=None, headers=None):
    resp = SESSION.get(url, params=params, headers=headers, timeout=(5, 15))
    resp.raise_for_status()
    return resp


def _ts(value, end=False):
    if isinstance(value, (int, float)):
        return int(value)
    s = str(value)[:10]
    d = datetime.strptime(s, "%Y-%m-%d").date()
    dt = datetime.combine(d, dtime(23, 59, 59) if end else dtime(0, 0, 0), tzinfo=ZoneInfo("Asia/Shanghai"))
    return int(dt.timestamp())


def _conn():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15)
    conn.execute("PRAGMA busy_timeout=15000")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS feed_klines ("
        "ns TEXT NOT NULL, symbol TEXT NOT NULL, exchange TEXT NOT NULL, interval TEXT NOT NULL, "
        "ts INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, "
        "close REAL NOT NULL, volume REAL NOT NULL, oi REAL NOT NULL DEFAULT 0, "
        "PRIMARY KEY (ns, symbol, exchange, interval, ts))"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS feed_ranges ("
        "ns TEXT NOT NULL, symbol TEXT NOT NULL, exchange TEXT NOT NULL, interval TEXT NOT NULL, "
        "start_ts INTEGER NOT NULL, end_ts INTEGER NOT NULL, "
        "PRIMARY KEY (ns, symbol, exchange, interval, start_ts, end_ts))"
    )
    conn.commit()
    return conn


def _local(conn, ns, symbol, exchange, interval, start_ts, end_ts):
    rows = conn.execute(
        "SELECT ts, open, high, low, close, volume, oi FROM feed_klines "
        "WHERE ns=? AND symbol=? AND exchange=? AND interval=? AND ts>=? AND ts<=? ORDER BY ts",
        (ns, symbol, exchange, interval, start_ts, end_ts),
    ).fetchall()
    return pd.DataFrame(rows, columns=COLUMNS)


def _covered(conn, ns, symbol, exchange, interval, start_ts, end_ts):
    rows = conn.execute(
        "SELECT start_ts, end_ts FROM feed_ranges WHERE ns=? AND symbol=? AND exchange=? AND interval=? "
        "AND start_ts<=? AND end_ts>=? ORDER BY start_ts",
        (ns, symbol, exchange, interval, start_ts, end_ts),
    ).fetchall()
    cur = start_ts
    for s, e in rows:
        if e < cur:
            continue
        if s > cur:
            return False
        cur = max(cur, e + 1)
        if cur > end_ts:
            return True
    return cur > end_ts


def _normalize(bars):
    df = bars.copy() if isinstance(bars, pd.DataFrame) else pd.DataFrame(list(bars), columns=COLUMNS)
    if df.empty:
        return pd.DataFrame(columns=COLUMNS)
    for col in COLUMNS:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df = df.dropna(subset=["close"]).drop_duplicates(subset=["timestamp"]).sort_values("timestamp")
    df["timestamp"] = df["timestamp"].astype(int)
    df["high"] = df[["high", "low", "close", "open"]].max(axis=1)
    df["low"] = df[["high", "low", "close", "open"]].min(axis=1)
    df["open"] = df["open"].clip(lower=df["low"], upper=df["high"])
    return df[COLUMNS].reset_index(drop=True)


def cached_history(ns, symbol, exchange, interval, start_date, end_date, fetch_fn):
    start_ts, end_ts = _ts(start_date), _ts(end_date, end=True)
    exchange = exchange.upper()
    with _WRITE_LOCK:
        conn = _conn()
        try:
            covered = _covered(conn, ns, symbol, exchange, interval, start_ts, end_ts)
            local = _local(conn, ns, symbol, exchange, interval, start_ts, end_ts)
        finally:
            conn.close()
    if covered:
        return local
    try:
        bars = _normalize(fetch_fn(start_date, end_date))
        if not bars.empty:
            lo, hi = int(bars["timestamp"].min()), int(bars["timestamp"].max())
            with _WRITE_LOCK:
                conn = _conn()
                try:
                    conn.executemany(
                        "INSERT OR REPLACE INTO feed_klines (ns,symbol,exchange,interval,ts,open,high,low,close,volume,oi) "
                        "VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                        [(ns, symbol, exchange, interval, *[float(v) if i > 0 else int(v) for i, v in enumerate(r)]) for r in bars.itertuples(index=False, name=None)],
                    )
                    old_ranges = conn.execute(
                        "SELECT start_ts, end_ts FROM feed_ranges WHERE ns=? AND symbol=? AND exchange=? AND interval=? ORDER BY start_ts",
                        (ns, symbol, exchange, interval),
                    ).fetchall()
                    merged_ranges = []
                    for s, e in sorted(old_ranges + [(lo, hi)]):
                        if merged_ranges and s <= merged_ranges[-1][1] + 1:
                            merged_ranges[-1][1] = max(merged_ranges[-1][1], e)
                        else:
                            merged_ranges.append([s, e])
                    conn.execute(
                        "DELETE FROM feed_ranges WHERE ns=? AND symbol=? AND exchange=? AND interval=?",
                        (ns, symbol, exchange, interval),
                    )
                    conn.executemany(
                        "INSERT OR REPLACE INTO feed_ranges (ns,symbol,exchange,interval,start_ts,end_ts) VALUES (?,?,?,?,?,?)",
                        [(ns, symbol, exchange, interval, s, e) for s, e in merged_ranges],
                    )
                    conn.commit()
                finally:
                    conn.close()
        if not local.empty or bars.empty:
            merged = _normalize(pd.concat([local, bars], ignore_index=True)) if not bars.empty else local
            return merged[(merged["timestamp"] >= start_ts) & (merged["timestamp"] <= end_ts)].reset_index(drop=True) if not merged.empty else merged
        conn = _conn()
        try:
            return _local(conn, ns, symbol, exchange, interval, start_ts, end_ts)
        finally:
            conn.close()
    except Exception:
        if covered and not local.empty:
            return local
        raise


def make_quote(ltp, open_=0, high=0, low=0, prev_close=0, volume=0, oi=0, bid=0, ask=0):
    q = {
        "ltp": float(ltp or 0), "open": float(open_ or 0), "high": float(high or 0), "low": float(low or 0),
        "prev_close": float(prev_close or 0), "volume": float(volume or 0), "oi": float(oi or 0),
        "bid": float(bid or 0), "ask": float(ask or 0),
    }
    return {k: q[k] for k in QUOTE_KEYS}


def depth_from_quote(q, bids=None, asks=None):
    bids = list(bids or [])[:5]
    asks = list(asks or [])[:5]
    if not bids or not asks or not any(float(b.get("price") or 0) > 0 for b in bids) or not any(float(a.get("price") or 0) > 0 for a in asks):
        raise ValueError("Market depth is not supported by this market-data source")
    norm = lambda rows: ([{"price": float(r.get("price") or 0), "quantity": float(r.get("quantity") or 0)} for r in rows] + [{"price": 0.0, "quantity": 0.0}] * 5)[:5]
    bids, asks = norm(bids), norm(asks)
    return {
        "bids": bids, "asks": asks,
        "high": q.get("high", 0), "low": q.get("low", 0), "ltp": q.get("ltp", 0),
        "open": q.get("open", 0), "prev_close": q.get("prev_close", 0),
        "volume": q.get("volume", 0), "oi": q.get("oi", 0),
        "totalbuyqty": sum(b["quantity"] for b in bids),
        "totalsellqty": sum(a["quantity"] for a in asks),
    }


def multiquotes(fetch_quote, symbols):
    out = []
    for item in symbols:
        s, e = item["symbol"], item["exchange"]
        try:
            out.append({"symbol": s, "exchange": e, "data": fetch_quote(s, e)})
        except Exception as exc:
            out.append({"symbol": s, "exchange": e, "error": str(exc)})
    return out


def get_margin_data(auth_token):
    raise RuntimeError("This market-data source has no funds account; margin query is not supported")


def make_order_api(broker_id, label):
    msg = f"{label} ({broker_id}) is a public market-data broker; counter order trading is not supported by this source"

    def _unsupported_order(data, auth):
        return SimpleNamespace(status=400), {"status": "error", "message": msg}, None

    def _unsupported_pair(*args):
        return {"status": "error", "message": msg}, 400

    def _cancel_all(order_data, auth_token):
        orders = (order_data or {}).get("orders", []) if isinstance(order_data, dict) else []
        return [], [{"orderid": o.get("orderid"), "message": msg} for o in orders]

    def _close_all(*args, **kwargs):
        return {"status": "error", "message": msg}, 400

    def _book(auth_token):
        return {"status": "error", "message": msg}

    def _holdings(auth_token):
        return {"status": "error", "message": msg}

    return {
        "place_order_api": _unsupported_order, "place_smartorder_api": _unsupported_order,
        "cancel_order": _unsupported_pair, "modify_order": _unsupported_pair,
        "cancel_all_orders_api": _cancel_all, "close_all_positions": _close_all,
        "get_order_book": _book, "get_positions": _book, "get_trade_book": _book, "get_holdings": _holdings,
    }


_MODE_NAMES = {1: "LTP", 2: "QUOTE", 3: "DEPTH"}


def make_ws_adapter(broker_id, fetch_quote):
    class _PollAdapter(BaseBrokerWebSocketAdapter):
        def __init__(self, use_shared_zmq=False, shared_publisher=None):
            super().__init__(use_shared_zmq=use_shared_zmq, shared_publisher=shared_publisher)
            self.auth_token = None
            self.subscriptions = {}
            self._lock = threading.Lock()
            self._stop_event = threading.Event()
            self._thread = None
            self._poll_interval = 3.0

        def initialize(self, broker_name, user_id, auth_data=None):
            self.broker_name = broker_name
            self.user_id = user_id
            self.auth_token = (auth_data or {}).get("auth_token") or ""
            return self._create_success_response("Initialized")

        def connect(self):
            self._start_thread()
            return self._create_success_response("Connected")

        def disconnect(self):
            self._stop_event.set()
            thread = self._thread
            if thread and thread.is_alive() and thread is not threading.current_thread():
                thread.join(timeout=5)
            self._thread = None
            with self._lock:
                self.subscriptions.clear()
            self.cleanup_zmq()
            return self._create_success_response("Disconnected")

        def subscribe(self, symbol, exchange, mode=2, depth_level=5):
            mode = int(mode)
            if mode not in _MODE_NAMES:
                return self._create_error_response("INVALID_MODE", "Mode must be 1, 2 or 3")
            with self._lock:
                self.subscriptions[(symbol, exchange, mode)] = depth_level
            self._start_thread()
            return self._create_success_response("Subscribed")

        def unsubscribe(self, symbol, exchange, mode=2):
            with self._lock:
                self.subscriptions.pop((symbol, exchange, int(mode)), None)
            return self._create_success_response("Unsubscribed")

        def _start_thread(self):
            with self._lock:
                if self._thread is None or not self._thread.is_alive():
                    self._stop_event.clear()
                    self._thread = threading.Thread(target=self._poll_loop, daemon=True, name=f"{broker_id}-poll")
                    self._thread.start()

        def _poll_loop(self):
            while not self._stop_event.is_set():
                with self._lock:
                    subs = list(self.subscriptions)
                for symbol, exchange, mode in subs:
                    try:
                        raw = fetch_quote(symbol, exchange)
                    except Exception as exc:
                        self.logger.warning(f"{broker_id} quote poll failed: {exc}")
                        continue
                    now_ms = int(time.time() * 1000)
                    data = {
                        "symbol": symbol, "exchange": exchange, "mode": mode, "timestamp": now_ms,
                        "ltp": raw["ltp"], "volume": raw["volume"], "open": raw["open"],
                        "high": raw["high"], "low": raw["low"], "close": raw["prev_close"],
                    }
                    if raw.get("oi") is not None:
                        data["oi"] = raw["oi"]
                    if mode == 3:
                        try:
                            mod = importlib.import_module(f"broker.{broker_id}.api.data")
                            d = mod.BrokerData(getattr(self, "auth_token", None)).get_depth(symbol, exchange)
                            data["depth"] = {
                                "buy": [{"price": b["price"], "quantity": b["quantity"]} for b in (d.get("bids") or [])[:5]],
                                "sell": [{"price": a["price"], "quantity": a["quantity"]} for a in (d.get("asks") or [])[:5]],
                            }
                            if not data["depth"]["buy"] or not data["depth"]["sell"]:
                                raise ValueError("empty depth")
                        except Exception as exc:
                            self.logger.warning(f"{broker_id} depth poll failed {symbol}:{exchange}: {exc}")
                            continue
                    self.publish_market_data(f"{exchange}_{symbol}_{_MODE_NAMES[mode]}", data)
                self._stop_event.wait(self._poll_interval)

    _PollAdapter.__name__ = f"{broker_id.capitalize()}WebSocketAdapter"
    return _PollAdapter
