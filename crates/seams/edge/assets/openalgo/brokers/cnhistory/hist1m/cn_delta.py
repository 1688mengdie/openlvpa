"""盘口价差法估算 Delta：price>=ask1>0 记主动买，price<=bid1>0 记主动卖，价差内按 prev_price 涨跌方向归类，平盘买卖各半。"""

import os
import sqlite3
import sys
import threading
import time
from pathlib import Path

from . import read, store

TQ_EXCHANGES = ("SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX")
SCHEMA = (
    "CREATE TABLE IF NOT EXISTS bars("
    "symbol TEXT NOT NULL, exchange TEXT NOT NULL, ts INTEGER NOT NULL, "
    "buy REAL NOT NULL, sell REAL NOT NULL, "
    "PRIMARY KEY(symbol, exchange, ts)) WITHOUT ROWID",
)
SH_OFFSET_MS = 8 * 3_600_000
TICK_BACKFILL_LEN = 10000
KLINE_CACHE_TTL = 15

_LOCK = threading.RLock()
_DB_INIT = set()
_SUBSCRIBED = set()
_TQ_TO_CANON = {}
_BACKFILLED = set()
_BACKFILL_LOCK = threading.Lock()
_KLINE_CACHE = {}
_LAST_SIDE = {}
_LIVE_PENDING = {}
_LIVE_LOCK = threading.Lock()
_MARKET = None
_LOOP_STARTED = False


def _contract_map():
    from broker.cntqsdk.api.contract_map import from_tq_symbol, to_tq_symbol
    return to_tq_symbol, from_tq_symbol


def resolve_contract(symbol, exchange=None):
    to_tq_symbol, from_tq_symbol = _contract_map()
    tq_symbol = to_tq_symbol(symbol, exchange)
    canon_sym, canon_ex = from_tq_symbol(tq_symbol)
    return tq_symbol, canon_sym, canon_ex


def is_futures_request(symbol, exchange=None):
    ex = str(exchange or "").strip().upper()
    if ex in TQ_EXCHANGES:
        return True
    if ex in ("CRYPTO", "BINANCE", "OKX", "BYBIT"):
        return False
    try:
        resolve_contract(symbol, exchange)
        return True
    except Exception:
        return False


def _db_file(root=None):
    base = Path(root) if root is not None else store.default_dir()
    return base / "cn_delta_est.db"


def _conn(root=None, create=False):
    key = str(_db_file(root))
    if create and key not in _DB_INIT:
        with _LOCK:
            if key not in _DB_INIT:
                p = _db_file(root)
                p.parent.mkdir(parents=True, exist_ok=True)
                c = sqlite3.connect(str(p), timeout=5)
                c.execute("PRAGMA journal_mode=WAL")
                c.execute("PRAGMA busy_timeout=5000")
                for stmt in SCHEMA:
                    c.execute(stmt)
                c.commit()
                c.close()
                _DB_INIT.add(key)
    if not create and not _db_file(root).is_file():
        return None
    c = sqlite3.connect(str(_db_file(root)), timeout=5)
    c.execute("PRAGMA busy_timeout=5000")
    return c


def classify(dv, price, prev_price, bid1, ask1):
    if price >= ask1 > 0:
        return dv, 0.0
    if price <= bid1 > 0:
        return 0.0, dv
    if prev_price is not None:
        if price > prev_price:
            return dv, 0.0
        if price < prev_price:
            return 0.0, dv
    return dv / 2.0, dv / 2.0


def _valid_num(v):
    try:
        f = float(v)
        return f if f == f and f > 0 else None
    except (TypeError, ValueError):
        return None


def _upsert(rows, root=None):
    if not rows:
        return
    conn = _conn(root, create=True)
    try:
        with conn:
            conn.executemany(
                "INSERT INTO bars(symbol, exchange, ts, buy, sell) VALUES (?,?,?,?,?) "
                "ON CONFLICT(symbol, exchange, ts) DO UPDATE SET buy = buy + excluded.buy, sell = sell + excluded.sell",
                rows,
            )
    finally:
        conn.close()


def _upsert_backfill(rows, root=None):
    if not rows:
        return
    conn = _conn(root, create=True)
    try:
        with conn:
            conn.executemany(
                "INSERT INTO bars(symbol, exchange, ts, buy, sell) VALUES (?,?,?,?,?) "
                "ON CONFLICT(symbol, exchange, ts) DO UPDATE SET buy = excluded.buy, sell = excluded.sell",
                rows,
            )
    finally:
        conn.close()


def read_buckets(symbol, exchange, start_ms=None, end_ms=None, interval="1m", root=None):
    canon_sym, canon_ex = None, None
    try:
        _, canon_sym, canon_ex = resolve_contract(symbol, exchange)
    except Exception:
        canon_sym, canon_ex = str(symbol).upper(), str(exchange or "").upper()
    conn = _conn(root, create=False)
    if conn is None:
        return {}
    clauses = ["symbol=?", "exchange=?"]
    params = [canon_sym, canon_ex]
    if start_ms is not None:
        clauses.append("ts>=?")
        params.append(int(start_ms))
    if end_ms is not None:
        clauses.append("ts<=?")
        params.append(int(end_ms))
    try:
        rows = conn.execute(
            f"SELECT ts, buy, sell FROM bars WHERE {' AND '.join(clauses)}", params
        ).fetchall()
    except sqlite3.Error:
        rows = []
    finally:
        conn.close()
    step = read.BUCKET_MS.get(interval, 60_000)
    out = {}
    first_bucket = ((int(start_ms) + SH_OFFSET_MS) // step * step - SH_OFFSET_MS) if start_ms is not None else None
    for ts, b, s in rows:
        bt = (int(ts) + SH_OFFSET_MS) // step * step - SH_OFFSET_MS
        if first_bucket is not None and bt < first_bucket:
            continue
        cur = out.get(bt)
        out[bt] = (b + cur[0], s + cur[1]) if cur else (float(b), float(s))
    return out


def _dotenv_tq(key):
    env_val = (os.environ.get(key) or "").strip()
    if env_val:
        return env_val
    app_dir = Path(__file__).resolve().parents[3]
    for p in (app_dir / ".env", app_dir.parent / "data" / ".env"):
        try:
            lines = p.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
        for line in lines:
            s = line.strip()
            if s.startswith("export "):
                s = s[7:].strip()
            k, sep, v = s.partition("=")
            if sep and k.strip() == key:
                return v.strip().strip('"').strip("'")
    return ""


class _Market:
    def __init__(self):
        self.api = None
        self.lock = threading.RLock()
        self.quotes = {}
        self.last_vol = {}
        self.prev_price = {}

    def ensure_api(self):
        if self.api is not None:
            return self.api
        user, pwd = _dotenv_tq("TQ_USERNAME"), _dotenv_tq("TQ_PASSWORD")
        if not user or not pwd:
            return None
        tqdeps = Path(__file__).resolve().parents[3] / "tqdeps"
        if tqdeps.is_dir() and str(tqdeps) not in sys.path:
            sys.path.append(str(tqdeps))
        try:
            from tqsdk import TqApi, TqAuth
        except Exception:
            return None
        api = TqApi(auth=TqAuth(user, pwd), disable_print=True)
        self.api = api
        return api

    def close(self):
        with self.lock:
            api, self.api = self.api, None
            self.quotes.clear()
            self.last_vol.clear()
            self.prev_price.clear()
        if api is not None:
            try:
                api.close()
            except Exception:
                pass


def _get_market():
    global _MARKET
    with _LOCK:
        if _MARKET is None:
            _MARKET = _Market()
        return _MARKET


def _accumulate_quote(m, tq_symbol, quote):
    vol = _valid_num(getattr(quote, "volume", None))
    price = _valid_num(getattr(quote, "last_price", None))
    bid1 = _valid_num(getattr(quote, "bid_price1", None)) or 0.0
    ask1 = _valid_num(getattr(quote, "ask_price1", None)) or 0.0
    if price is None:
        if bid1 > 0 and ask1 > 0:
            price = (bid1 + ask1) / 2.0
        else:
            return
    prev_vol = m.last_vol.get(tq_symbol)
    prev_price = m.prev_price.get(tq_symbol)
    m.prev_price[tq_symbol] = price
    m.last_vol[tq_symbol] = vol
    if prev_vol is None or vol is None:
        return
    dv = vol - prev_vol
    if dv <= 0:
        return
    buy, sell = classify(dv, price, prev_price, bid1, ask1)
    if buy == 0 and sell == 0:
        return
    canon = _TQ_TO_CANON.get(tq_symbol)
    if not canon:
        return
    sym, ex = canon
    bt = int(time.time() * 1000) // 60_000 * 60_000
    with _LIVE_LOCK:
        cur = _LIVE_PENDING.get((sym, ex, bt))
        _LIVE_PENDING[(sym, ex, bt)] = (buy + cur[0], sell + cur[1]) if cur else (buy, sell)


def _flush_live():
    with _get_market().lock:
        with _LIVE_LOCK:
            items = list(_LIVE_PENDING.items())
            if not items:
                return
            try:
                _upsert([(k[0], k[1], k[2], v[0], v[1]) for k, v in items])
            except Exception:
                return
            for k, v in items:
                cur = _LIVE_PENDING.get(k)
                if cur is None or cur == v:
                    _LIVE_PENDING.pop(k, None)
                else:
                    _LIVE_PENDING[k] = (cur[0] - v[0], cur[1] - v[1])


def _loop():
    backoff = 5.0
    last_flush = time.time()
    m = _get_market()
    while True:
        try:
            with m.lock:
                api = m.ensure_api()
                if api is None:
                    time.sleep(30)
                    continue
                api.wait_update(deadline=time.time() + 0.5)
                for tq_symbol in list(_SUBSCRIBED):
                    q = m.quotes.get(tq_symbol)
                    if q is None:
                        q = api.get_quote(tq_symbol)
                        m.quotes[tq_symbol] = q
                    _accumulate_quote(m, tq_symbol, q)
            backoff = 5.0
        except Exception:
            m.close()
            time.sleep(backoff)
            backoff = min(60.0, backoff * 2)
            continue
        now = time.time()
        if now - last_flush >= 2.0:
            _flush_live()
            last_flush = now
        time.sleep(0.2)


def _ensure_loop():
    global _LOOP_STARTED
    with _LOCK:
        if _LOOP_STARTED:
            return
        _LOOP_STARTED = True
        threading.Thread(target=_loop, daemon=True, name="cn-delta-live").start()


def subscribe(symbol, exchange=None):
    try:
        tq_symbol, canon_sym, canon_ex = resolve_contract(symbol, exchange)
    except Exception:
        return None
    _SUBSCRIBED.add(tq_symbol)
    _TQ_TO_CANON[tq_symbol] = (canon_sym, canon_ex)
    _ensure_loop()
    return tq_symbol, canon_sym, canon_ex


def backfill_ticks(tq_symbol, canon_sym, canon_ex, data_length=TICK_BACKFILL_LEN, root=None):
    m = _get_market()
    with m.lock:
        api = m.ensure_api()
        if api is None:
            return False
        df = api.get_tick_serial(tq_symbol, data_length=int(data_length))
        m.quotes.setdefault(tq_symbol, api.get_quote(tq_symbol))
        if df is None or df.empty or "datetime" not in df.columns:
            return False
        buckets = {}
        prev_vol = prev_price = None
        last_vol = None
        for row in df.itertuples():
            ts_ns = getattr(row, "datetime", None)
            if ts_ns is None or ts_ns != ts_ns:
                continue
            ts_ms = int(ts_ns) // 1_000_000
            vol = _valid_num(getattr(row, "volume", None))
            lp = _valid_num(getattr(row, "last_price", None))
            bid1 = _valid_num(getattr(row, "bid_price1", None)) or 0.0
            ask1 = _valid_num(getattr(row, "ask_price1", None)) or 0.0
            if vol is not None:
                if prev_vol is not None and lp is not None:
                    dv = vol - prev_vol
                    if dv > 0:
                        buy, sell = classify(dv, lp, prev_price, bid1, ask1)
                        bt = (ts_ms + SH_OFFSET_MS) // 60_000 * 60_000 - SH_OFFSET_MS
                        cur = buckets.get(bt)
                        buckets[bt] = (buy + cur[0], sell + cur[1]) if cur else (buy, sell)
                prev_vol = vol
                last_vol = vol
            if lp is not None:
                prev_price = lp
        with _LIVE_LOCK:
            for k in list(_LIVE_PENDING):
                if k[0] == canon_sym and k[1] == canon_ex:
                    _LIVE_PENDING.pop(k, None)
        if last_vol is not None:
            m.last_vol[tq_symbol] = last_vol
            m.prev_price[tq_symbol] = prev_price
        _upsert_backfill([(canon_sym, canon_ex, bt, b, s) for bt, (b, s) in buckets.items()], root=root)
        return True


def ensure_backfill(symbol, exchange=None, timeout=8.0, root=None):
    sub = subscribe(symbol, exchange)
    if sub is None:
        return False
    tq_symbol, canon_sym, canon_ex = sub
    with _BACKFILL_LOCK:
        if tq_symbol in _BACKFILLED:
            return False
        result = {}

        def _run():
            try:
                result["ok"] = backfill_ticks(tq_symbol, canon_sym, canon_ex, root=root)
            except Exception:
                result["ok"] = False

        t = threading.Thread(target=_run, daemon=True)
        t.start()
        t.join(timeout=max(0.5, float(timeout)))
        ok = not t.is_alive() and bool(result.get("ok"))
        if ok:
            _BACKFILLED.add(tq_symbol)
        return ok


def fetch_klines_1m(tq_symbol, start_ms=None, end_ms=None, limit=5000):
    now = time.time()
    key = (tq_symbol, int(now // KLINE_CACHE_TTL))
    cached = _KLINE_CACHE.get(key)
    if cached is not None:
        return _filter_rows(cached, start_ms, end_ms, limit)
    for old_key in list(_KLINE_CACHE):
        if old_key[1] < key[1] - 1:
            _KLINE_CACHE.pop(old_key, None)
    out = {}

    def _run():
        m = _get_market()
        try:
            with m.lock:
                api = m.ensure_api()
                if api is None:
                    return
                df = api.get_kline_serial(tq_symbol, 60, data_length=6000)
                api.wait_update(deadline=time.time() + 2.0)
            rows = []
            if df is not None and not df.empty and "datetime" in df.columns:
                for r in df.itertuples():
                    ts_ns = getattr(r, "datetime", 0) or 0
                    o = float(getattr(r, "open", 0) or 0)
                    if not ts_ns or o <= 0:
                        continue
                    oi = float(getattr(r, "close_oi", 0) or 0)
                    rows.append((int(ts_ns) // 1_000_000, o, float(r.high), float(r.low), float(r.close), float(r.volume or 0), None, oi))
            out["rows"] = rows
        except Exception:
            out["rows"] = []

    t = threading.Thread(target=_run, daemon=True)
    t.start()
    t.join(timeout=8.0)
    rows = out.get("rows", [])
    if rows:
        _KLINE_CACHE[key] = rows
    return _filter_rows(rows, start_ms, end_ms, limit)


def _filter_rows(rows, start_ms, end_ms, limit):
    out = [r for r in rows if (start_ms is None or r[0] >= int(start_ms)) and (end_ms is None or r[0] <= int(end_ms))]
    return out[-int(limit):] if limit else out
