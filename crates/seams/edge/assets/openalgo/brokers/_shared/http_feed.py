import bisect
import os
import shutil
import sqlite3
import threading
import time
from datetime import date, datetime, time as dtime
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pandas as pd

from utils.httpx_client import get_httpx_client
from websocket_proxy.base_adapter import BaseBrokerWebSocketAdapter

COLUMNS = ["timestamp", "open", "high", "low", "close", "volume", "oi"]
DB_DIR = Path(__file__).resolve().parents[2] / "db"
_WRITE_LOCK = threading.Lock()
QUOTE_KEYS = ("bid", "ask", "open", "high", "low", "ltp", "prev_close", "volume", "oi")
_INTERVAL_SEC = {"1m": 60, "2m": 120, "3m": 180, "5m": 300, "10m": 600, "15m": 900, "20m": 1200, "30m": 1800, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "6h": 21600, "12h": 43200, "D": 86400, "1d": 86400, "W": 604800, "M": 2592000}


def http_get(url, params=None, headers=None):
    resp = get_httpx_client().get(url, params=params, headers=headers, timeout=15.0)
    resp.raise_for_status()
    return resp


def _ts(value, end=False):
    if isinstance(value, (int, float)):
        return int(value)
    s = str(value)[:10]
    d = datetime.strptime(s, "%Y-%m-%d").date()
    dt = datetime.combine(d, dtime(23, 59, 59) if end else dtime(0, 0, 0), tzinfo=ZoneInfo("Asia/Shanghai"))
    return int(dt.timestamp())


def _db_path(ns):
    return DB_DIR / f"{ns}_klines.db"


def disk_ok(db_path):
    p = Path(db_path)
    target = p if p.exists() else p.parent
    try:
        free = shutil.disk_usage(target).free
    except OSError:
        return False
    return free >= float(os.environ.get("OPENALGO_MIN_FREE_GB", "20")) * (1 << 30)


def _conn(ns):
    db_path = _db_path(ns)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=15)
    conn.execute("PRAGMA busy_timeout=15000")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS feed_klines ("
        "ns TEXT NOT NULL, symbol TEXT NOT NULL, exchange TEXT NOT NULL, interval TEXT NOT NULL, "
        "ts INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, "
        "close REAL NOT NULL, volume REAL NOT NULL, oi REAL, "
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
    row = conn.execute(
        "SELECT MIN(ts), MAX(ts) FROM feed_klines WHERE ns=? AND symbol=? AND exchange=? AND interval=? AND ts>=? AND ts<=?",
        (ns, symbol, exchange, interval, start_ts, end_ts),
    ).fetchone()
    if not row or row[0] is None:
        return False
    ranges = conn.execute(
        "SELECT start_ts, end_ts FROM feed_ranges WHERE ns=? AND symbol=? AND exchange=? AND interval=? "
        "ORDER BY start_ts",
        (ns, symbol, exchange, interval),
    ).fetchall()
    cur = start_ts
    for s, e in ranges:
        if s > cur:
            return False
        cur = max(cur, e + 1)
        if cur > end_ts:
            return True
    return False


def _interval_sec(interval):
    return _INTERVAL_SEC.get(str(interval), 60)


def _merge_feed_ranges(conn, ns, symbol, exchange, interval, start_ts, end_ts):
    if int(start_ts) > int(end_ts):
        return
    rows = conn.execute(
        "SELECT start_ts, end_ts FROM feed_ranges WHERE ns=? AND symbol=? AND exchange=? AND interval=? ORDER BY start_ts",
        (ns, symbol, exchange, interval),
    ).fetchall()
    merged = []
    for s, e in list(rows) + [(int(start_ts), int(end_ts))]:
        if merged and s <= merged[-1][1] + 1:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    conn.execute(
        "DELETE FROM feed_ranges WHERE ns=? AND symbol=? AND exchange=? AND interval=?",
        (ns, symbol, exchange, interval),
    )
    conn.executemany(
        "INSERT INTO feed_ranges (ns,symbol,exchange,interval,start_ts,end_ts) VALUES (?,?,?,?,?,?)",
        [(ns, symbol, exchange, interval, s, e) for s, e in merged],
    )


def _normalize(bars):
    df = bars.copy() if isinstance(bars, pd.DataFrame) else pd.DataFrame(list(bars), columns=COLUMNS)
    if df.empty:
        return pd.DataFrame(columns=COLUMNS)
    for col in COLUMNS:
        if col != "oi":
            df[col] = pd.to_numeric(df[col], errors="coerce")
    df = df.dropna(subset=["close"]).drop_duplicates(subset=["timestamp"]).sort_values("timestamp")
    df["timestamp"] = df["timestamp"].astype(int)
    df["high"] = df[["high", "low", "close", "open"]].max(axis=1)
    df["low"] = df[["high", "low", "close", "open"]].min(axis=1)
    df["open"] = df["open"].clip(lower=df["low"], upper=df["high"])
    df["oi"] = pd.Series([None if pd.isna(v) else float(v) for v in df["oi"]], index=df.index, dtype=object)
    return df[COLUMNS].reset_index(drop=True)


def cached_history(ns, symbol, exchange, interval, start_date, end_date, fetch_fn):
    start_ts, end_ts = _ts(start_date), _ts(end_date, end=True)
    exchange = exchange.upper()
    step = _interval_sec(interval)
    with _WRITE_LOCK:
        conn = _conn(ns)
        try:
            covered = _covered(conn, ns, symbol, exchange, interval, start_ts, end_ts)
            if covered and end_ts < int(time.time()) - step:
                return _local(conn, ns, symbol, exchange, interval, start_ts, end_ts)
        finally:
            conn.close()
    bars = _normalize(fetch_fn(start_date, end_date))
    with _WRITE_LOCK:
        conn = _conn(ns)
        try:
            if not bars.empty and disk_ok(_db_path(ns)):
                conn.executemany(
                    "INSERT INTO feed_klines (ns,symbol,exchange,interval,ts,open,high,low,close,volume,oi) "
                    "VALUES (?,?,?,?,?,?,?,?,?,?,?) "
                    "ON CONFLICT(ns,symbol,exchange,interval,ts) DO UPDATE SET "
                    "open=excluded.open,high=excluded.high,low=excluded.low,close=excluded.close,volume=excluded.volume,"
                    "oi=COALESCE(excluded.oi,feed_klines.oi)",
                    [(ns, symbol, exchange, interval, int(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5]), (None if r[6] is None or r[6] != r[6] else float(r[6]))) for r in bars.itertuples(index=False, name=None)],
                )
                r_end = min(end_ts, int(bars["timestamp"].max()) + step - 1)
                _merge_feed_ranges(conn, ns, symbol, exchange, interval, max(start_ts, int(bars["timestamp"].min())), r_end)
            conn.commit()
            local = _local(conn, ns, symbol, exchange, interval, start_ts, end_ts)
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
    if bars.empty and not local.empty:
        return local
    return local


def align_oi(oi_map, timestamps, tolerance=300):
    keys = sorted(oi_map)
    vals = [oi_map[k] for k in keys]
    out = {}
    for t in timestamps:
        t = int(t)
        idx = bisect.bisect_right(keys, t) - 1
        if idx >= 0 and t - keys[idx] <= tolerance:
            out[t] = vals[idx]
    return out


def merge_oi(df, oi_map, tolerance=None):
    if df is None or df.empty:
        return df
    out = df.copy()
    if tolerance is not None:
        oi_map = align_oi(oi_map or {}, out["timestamp"], tolerance=tolerance)
    cur_col = out["oi"] if "oi" in out.columns else pd.Series([None] * len(out), index=out.index)
    vals = []
    for t, cur in zip(out["timestamp"], cur_col):
        v = (oi_map or {}).get(int(t))
        if v is None or v != v:
            v = cur if cur is not None and cur == cur else None
        vals.append(None if v is None else float(v))
    out["oi"] = pd.Series(vals, index=out.index, dtype=object)
    return out


def persist_oi(ns, symbol, exchange, interval, df):
    if df is None or df.empty or "oi" not in df.columns:
        return
    db_path = _db_path(ns)
    if not db_path.is_file() or not disk_ok(db_path):
        return
    rows = [
        (float(r[1]), ns, symbol, exchange.upper(), interval, int(r[0]))
        for r in df[["timestamp", "oi"]].itertuples(index=False, name=None)
        if r[1] is not None and r[1] == r[1]
    ]
    if not rows:
        return
    with _WRITE_LOCK:
        conn = _conn(ns)
        try:
            conn.executemany(
                "UPDATE feed_klines SET oi=? WHERE ns=? AND symbol=? AND exchange=? AND interval=? AND ts=?",
                rows,
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def make_quote(ltp, open_=0, high=0, low=0, prev_close=0, volume=0, oi=None, bid=0, ask=0):
    q = {
        "ltp": float(ltp or 0), "open": float(open_ or 0), "high": float(high or 0), "low": float(low or 0),
        "prev_close": float(prev_close or 0), "volume": float(volume or 0), "oi": (float(oi) if oi is not None else None),
        "bid": float(bid or 0), "ask": float(ask or 0),
    }
    return {k: q[k] for k in QUOTE_KEYS}


def depth_from_quote(q, bids=None, asks=None):
    def norm(rows):
        out = []
        for r in list(rows or []):
            p = float(r.get("price") or 0)
            if p > 0:
                out.append({"price": p, "quantity": float(r.get("quantity") or 0)})
            if len(out) >= 5:
                break
        return out
    bids, asks = norm(bids), norm(asks)
    if not bids and not asks:
        raise ValueError("Market depth is not supported by this market-data source")
    return {
        "bids": bids, "asks": asks,
        "high": q.get("high"), "low": q.get("low"), "ltp": q.get("ltp"),
        "open": q.get("open"), "prev_close": q.get("prev_close"),
        "volume": q.get("volume"), "oi": q.get("oi"),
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
        raise RuntimeError(msg)

    def _close_all(*args, **kwargs):
        return {"status": "error", "message": msg}, 400

    def _book(auth_token):
        return {"status": "error", "message": msg}

    return {
        "place_order_api": _unsupported_order, "place_smartorder_api": _unsupported_order,
        "cancel_order": _unsupported_pair, "modify_order": _unsupported_pair,
        "cancel_all_orders_api": _cancel_all, "close_all_positions": _close_all,
        "get_order_book": _book, "get_positions": _book, "get_trade_book": _book, "get_holdings": _book,
    }


_MODE_NAMES = {1: "LTP", 2: "QUOTE", 3: "DEPTH"}


def make_ws_adapter(broker_id, fetch_quote, fetch_depth=None):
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
            if mode == 3 and fetch_depth is None:
                return self._create_error_response("DEPTH_UNSUPPORTED", f"{broker_id} does not support market depth")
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
                        book = fetch_depth(symbol, exchange) if (mode == 3 and fetch_depth is not None) else None
                    except Exception as exc:
                        self.logger.warning(f"{broker_id} quote/depth poll failed: {exc}")
                        continue
                    data = {
                        "symbol": symbol, "exchange": exchange, "mode": mode, "timestamp": int(time.time() * 1000),
                        "ltp": raw["ltp"], "volume": raw["volume"], "open": raw["open"],
                        "high": raw["high"], "low": raw["low"], "close": raw["prev_close"],
                    }
                    if mode == 3:
                        data["oi"] = raw.get("oi")
                        data["depth"] = {"buy": book["bids"], "sell": book["asks"]}
                        data["total_buy_quantity"] = book.get("totalbuyqty", 0)
                        data["total_sell_quantity"] = book.get("totalsellqty", 0)
                    self.publish_market_data(f"{exchange}_{symbol}_{_MODE_NAMES[mode]}", data)
                self._stop_event.wait(self._poll_interval)

    _PollAdapter.__name__ = f"{broker_id.capitalize()}WebSocketAdapter"
    return _PollAdapter