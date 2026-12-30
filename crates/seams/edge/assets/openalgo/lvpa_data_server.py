import argparse
import hmac
import json
import logging
import os
import shutil
import sqlite3
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import math
import re
from datetime import datetime

PRIORITY = {"cnquotes": 0, "pytdx": 1, "cnhistory": 9}
PUBLIC_BROKERS = {"cnquotes", "pytdx", "cnhistory", "baostock", "yfinance", "stooq", "twelvedata", "finnhub", "moex"}
TOKEN_BROKERS = {"cntqsdk", "cngm"}
POST_ROUTES = {
    "/lvpa-data/search": "search",
    "/lvpa-data/history": "history",
    "/lvpa-data/quotes": "quotes",
    "/lvpa-data/depth": "depth",
    "/lvpa-data/multiquotes": "multiquotes",
    "/lvpa-data/symbol": "symbol",
}


class ApiError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = str(message)


def _plugin_exchanges():
    out = {}
    base = APP_DIR / "broker"
    if not base.is_dir():
        base = Path(__file__).resolve().parent / "brokers"
    for p in base.glob("*/plugin.json"):
        data = json.loads(p.read_text(encoding="utf-8"))
        out[p.parent.name] = {str(x).upper() for x in data.get("supported_exchanges") or []}
    return out


def _auth_context(body):
    from database.auth_db import get_auth_token_broker, verify_api_key
    apikey = str(body.get("apikey") or "").strip()
    if not apikey:
        return None, None, None
    user_id = verify_api_key(apikey)
    if not user_id:
        raise ApiError(403, "Invalid openalgo apikey")
    token, feed_token, active_broker = get_auth_token_broker(apikey, include_feed_token=True)
    if not token:
        return None, None, None
    return token, feed_token, active_broker


def _subprocess_usable(broker, active_broker, token):
    if broker in PUBLIC_BROKERS:
        return True
    # cntqsdk tokens are handles into Flask-process memory (_SESSIONS), not usable in this subprocess.
    if broker == "cntqsdk":
        return False
    return bool(token) and active_broker == broker


def _pick_broker(exchange, body):
    ex = str(exchange or "").strip().upper()
    ex_map = _plugin_exchanges()
    token, feed_token, active_broker = _auth_context(body)
    explicit = str(body.get("broker") or "").strip().lower()
    if explicit:
        if ex not in ex_map.get(explicit, set()):
            raise ApiError(400, f"Exchange {ex} is not supported by broker {explicit}")
        if not _subprocess_usable(explicit, active_broker, token):
            if explicit == "cntqsdk":
                raise ApiError(400, "Broker cntqsdk session lives in the OpenAlgo backend process; use another broker for data service queries")
            raise ApiError(401, f"Broker {explicit} is not the active session or token is unavailable")
        return (explicit, None, None) if explicit in PUBLIC_BROKERS else (explicit, token, feed_token)
    candidates = sorted(
        (b for b, exs in ex_map.items() if ex in exs and _subprocess_usable(b, active_broker, token)),
        key=lambda b: (0 if b == active_broker else 1, PRIORITY.get(b, 5), b),
    )
    if candidates:
        b = candidates[0]
        return (b, None, None) if b in PUBLIC_BROKERS else (b, token, feed_token)
    supported = sorted(b for b, exs in ex_map.items() if ex in exs)
    if supported:
        raise ApiError(401, f"No usable session token in data service for brokers supporting {ex}: {', '.join(supported)}")
    raise ApiError(400, f"Exchange {ex} is not supported by any broker")


def _handler(broker, token=None, feed_token=None, user_id=None):
    import importlib
    module = importlib.import_module(f"broker.{broker}.api.data")
    init = module.BrokerData.__init__
    argc = init.__code__.co_argcount if hasattr(init, "__code__") else 2
    if argc > 3:
        return module.BrokerData(token, feed_token, user_id)
    if argc > 2:
        return module.BrokerData(token, feed_token)
    return module.BrokerData(token)


def _clean_records(df):
    out = []
    for rec in df.to_dict(orient="records"):
        row = {}
        for k, v in rec.items():
            if v is None or (isinstance(v, float) and math.isnan(v)):
                row[k] = None
            else:
                row[k] = v.item() if hasattr(v, "item") else v
        out.append(row)
    return out


def _require_symbol_exchange(body):
    symbol = str(body.get("symbol") or "").strip()
    exchange = str(body.get("exchange") or "").strip().upper()
    if not symbol or not exchange:
        raise ValueError("Symbol and exchange are required")
    return symbol, exchange


def _query_symbols_db(query, exchange=None, limit=500):
    from sqlalchemy import and_, or_
    from database.symbol import SymToken, db_session
    terms = [t.strip() for t in str(query or "").split() if t.strip()]
    q = db_session.query(SymToken)
    if exchange:
        q = q.filter(SymToken.exchange == exchange)
    conds = []
    for term in terms:
        like = f"%{term}%"
        cols = [
            SymToken.symbol.ilike(like),
            SymToken.brsymbol.ilike(like),
            SymToken.name.ilike(like),
            SymToken.token.ilike(like),
        ]
        if term.isdigit():
            cols.append(SymToken.token == term)
            cols.append(SymToken.strike == float(term))
        conds.append(or_(*cols))
    if conds:
        q = q.filter(and_(*conds))
    try:
        rows = q.limit(limit).all()
        db_session.expunge_all()
        return rows
    finally:
        db_session.remove()


def _symbol_fields(r, include_id=False):
    from database.qty_freeze_db import get_freeze_qty_for_option
    d = {
        "symbol": r.symbol, "brsymbol": r.brsymbol, "name": r.name,
        "exchange": r.exchange, "brexchange": r.brexchange, "token": r.token,
        "expiry": r.expiry, "strike": r.strike, "lotsize": r.lotsize,
        "instrumenttype": r.instrumenttype, "tick_size": r.tick_size,
        "freeze_qty": get_freeze_qty_for_option(r.symbol, r.exchange),
    }
    if include_id:
        d = {"id": r.id, **d}
    return d


def query_search(body):
    query = str(body.get("query") or "").strip()
    if not query:
        raise ValueError("Query parameter is required")
    _auth_context(body)
    exchange = str(body.get("exchange") or "").strip().upper() or None
    rows = _query_symbols_db(query, exchange)
    data = [_symbol_fields(r) for r in rows]
    return 200, {
        "status": "success",
        "message": f"Found {len(data)} matching symbols" if data else "No matching symbols found",
        "data": data,
    }


def query_history(body):
    symbol, exchange = _require_symbol_exchange(body)
    interval = str(body.get("interval") or "").strip()
    start_date = str(body.get("start_date") or "").strip()
    end_date = str(body.get("end_date") or "").strip()
    from utils.constants import SUPPORTED_INTERVALS
    if interval not in SUPPORTED_INTERVALS:
        raise ValueError(f"Unsupported interval: {interval}")
    for label, val in (("start_date", start_date), ("end_date", end_date)):
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", val):
            raise ValueError(f"{label} must be YYYY-MM-DD")
        datetime.strptime(val, "%Y-%m-%d")
    if start_date > end_date:
        raise ValueError("start_date must not be after end_date")
    bname, token, feed_token = _pick_broker(exchange, body)
    import importlib
    import pandas as pd
    handler = _handler(bname, token, feed_token)
    tf_map = getattr(handler, "timeframe_map", None) or getattr(importlib.import_module(f"broker.{bname}.api.data"), "timeframe_map", None)
    if tf_map and interval not in tf_map:
        raise ValueError(f"Unsupported interval {interval} for broker {bname}")
    df = handler.get_history(symbol, exchange, interval, start_date, end_date)
    if not isinstance(df, pd.DataFrame):
        raise ApiError(502, "Invalid history data format")
    if df.empty:
        raise ApiError(404, f"No history data for {symbol}:{exchange} interval {interval} from {bname}")
    if "oi" not in df.columns:
        df["oi"] = 0
    if "timestamp" in df.columns:
        df["timestamp"] = df["timestamp"].astype("int64")
    return 200, {"status": "success", "data": _clean_records(df)}


def query_quotes_or_depth(kind, body):
    symbol, exchange = _require_symbol_exchange(body)
    bname, token, feed_token = _pick_broker(exchange, body)
    handler = _handler(bname, token, feed_token)
    data = handler.get_quotes(symbol, exchange) if kind == "quotes" else handler.get_depth(symbol, exchange)
    if data is None:
        raise ApiError(500, f"Failed to fetch {kind}")
    return 200, {"status": "success", "data": data}


def query_multiquotes(body):
    items = body.get("symbols")
    if not isinstance(items, list) or not items or not all(
        isinstance(it, dict) and str(it.get("symbol") or "").strip() and str(it.get("exchange") or "").strip()
        for it in items
    ):
        raise ValueError("symbols must be a non-empty list of {symbol, exchange}")
    _auth_context(body)
    results = []
    for it in items:
        s = str(it["symbol"]).strip()
        e = str(it["exchange"]).strip().upper()
        try:
            bname, token, feed_token = _pick_broker(e, {**body, "broker": it.get("broker") or body.get("broker")})
            handler = _handler(bname, token, feed_token)
            quote = handler.get_quotes(s, e)
            if quote is None:
                raise RuntimeError("Failed to fetch quotes")
            results.append({"symbol": s, "exchange": e, "data": quote})
        except Exception as exc:
            results.append({"symbol": s, "exchange": e, "error": str(exc)})
    return 200, {"status": "success", "results": results}


def query_symbol_info(body):
    symbol, exchange = _require_symbol_exchange(body)
    _auth_context(body)
    from database.symbol import SymToken, db_session
    try:
        row = db_session.query(SymToken).filter(SymToken.symbol == symbol, SymToken.exchange == exchange).first()
        info = _symbol_fields(row, include_id=True) if row is not None else None
    finally:
        db_session.remove()
    if row is None:
        raise ApiError(404, f"Symbol {symbol} not found in exchange {exchange}")
    return 200, {"status": "success", "data": info}


POST_HANDLERS = {
    "search": query_search,
    "history": query_history,
    "quotes": lambda body: query_quotes_or_depth("quotes", body),
    "depth": lambda body: query_quotes_or_depth("depth", body),
    "multiquotes": query_multiquotes,
    "symbol": query_symbol_info,
}


TOKEN = ""
APP_DIR = None
DATA_DIR = None
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
FAPI = "https://fapi.binance.com"
SPOT_API = "https://data-api.binance.vision"
INSERT_SQL = (
    "INSERT OR IGNORE INTO bars(symbol, exchange, ts, open, high, low, close, volume, taker_buy_volume, open_interest) "
    "VALUES (?,?,?,?,?,?,?,?,?,?)"
)
LOG = logging.getLogger("lvpa_data")


def min_free_gb():
    try:
        return float(os.environ.get("OPENALGO_MIN_FREE_GB", "20"))
    except ValueError:
        return 20.0


def disk_ok(path):
    probe = Path(path)
    while not probe.exists() and probe.parent != probe:
        probe = probe.parent
    return shutil.disk_usage(str(probe)).free >= min_free_gb() * (1 << 30)


def read_oi(symbol, exchange, interval, start_sec, end_sec, include_unclosed=False):
    from broker.cnhistory.hist1m import read
    step_ms = read.BUCKET_MS.get(interval, 60_000)
    step_sec = step_ms // 1000
    now_sec = int(time.time())
    out = {}
    is_crypto = str(exchange or "").upper() in ("CRYPTO", "BINANCE") or symbol.upper().endswith(("USDT", "USDC"))
    if is_crypto:
        candidates = [DATA_DIR / "crypto_oi.db", APP_DIR / "data" / "crypto_oi.db", APP_DIR.parent / "data" / "crypto_oi.db"]
        db = next((p for p in candidates if p.is_file()), None)
        if db is not None:
            conn = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True, timeout=10)
            try:
                rows = conn.execute(
                    "SELECT ts_ms, open_interest FROM oi_points WHERE symbol=? AND ts_ms>=? AND ts_ms<=? ORDER BY ts_ms",
                    (symbol.upper(), start_sec * 1000, end_sec * 1000),
                ).fetchall()
            finally:
                conn.close()
            buckets = {}
            for ts_ms, oi in rows:
                if oi is not None and float(oi) > 0:
                    bsec = int(ts_ms) // 1000 // step_sec * step_sec
                    buckets[bsec] = float(oi)
            out.update(buckets)
    for kind in (("crypto",) if is_crypto else ("cn_futures",)):
        db = DATA_DIR / f"{kind}_1m.db"
        if not db.is_file():
            continue
        conn = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True, timeout=10)
        try:
            ex = str(exchange).strip().upper() if exchange and str(exchange).upper() not in ("CRYPTO", "FUTURES") else None
            sql = "SELECT ts, open_interest FROM bars WHERE symbol=? AND open_interest IS NOT NULL AND open_interest>0 AND ts>=? AND ts<=?"
            params = [symbol.upper(), start_sec * 1000, end_sec * 1000]
            if ex:
                sql += " AND exchange=?"
                params.append(ex)
            rows = conn.execute(sql, params).fetchall()
        finally:
            conn.close()
        for ts, oi in rows:
            sec = int(ts) // 1000
            bsec = (sec // step_sec * step_sec) if is_crypto else (((int(ts) + read.SH_OFFSET_MS) // step_ms * step_ms - read.SH_OFFSET_MS) // 1000)
            if 0 < float(oi):
                out[int(bsec)] = float(oi)
    if not out and not is_crypto:
        for db in (APP_DIR / "db" / "cnhistory_klines.db",):
            if not db.is_file():
                continue
            conn = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True, timeout=10)
            ex = str(exchange).strip().upper() if exchange else ""
            sql = "SELECT ts, oi FROM feed_klines WHERE symbol=? AND interval=? AND oi>0 AND ts>=? AND ts<=?"
            params = [symbol, interval, start_sec, end_sec]
            if ex:
                sql += " AND exchange=?"
                params.append(ex)
            try:
                rows = conn.execute(sql + " ORDER BY ts", params).fetchall()
            except sqlite3.Error:
                rows = []
            finally:
                conn.close()
            for ts, oi in rows:
                if oi:
                    out[int(ts)] = float(oi)
    return [{"timestamp": int(k), "oi": out[k]} for k in sorted(out) if include_unclosed or int(k) + step_sec <= now_sec]


def query_orderflow(symbol, exchange, interval, start, end, limit, include_unclosed=False):
    from broker._shared import delta_est
    from broker.cnhistory.hist1m import read
    step_ms = read.BUCKET_MS.get(interval)
    if not step_ms:
        raise ValueError("LVPA_DATA_BAD_INTERVAL")
    end_ms = read.parse_ts_ms(end, is_end=True) or int(time.time() * 1000)
    start_ms = read.parse_ts_ms(start)
    lim = min(max(int(limit or 5000), 1), 50_000)
    ex_key = str(exchange or "").upper()
    kinds = ("crypto",) if ex_key == "CRYPTO" else (("cn_futures",) if ex_key in ("SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE") else ("crypto", "cn_futures"))
    for kind in kinds:
        rows, ex_used = read.query_bars(DATA_DIR / f"{kind}_1m.db", symbol, exchange, start_ms, end_ms, interval, lim, include_unclosed)
        if not rows:
            continue
        real_ex = exchange if exchange and str(exchange).upper() not in ("CRYPTO", "FUTURES") else ex_used
        est_map = {} if kind == "crypto" else delta_est.read_buckets(symbol, real_ex or exchange, start_ms, end_ms, interval, DATA_DIR)
        bars, sources = [], set()
        for ts, o, h, l, c, v, tb, _oi in rows:
            delta, src = None, None
            if tb is not None and v is not None:
                delta = 2.0 * float(tb) - float(v)
                src = "taker_buy_volume"
            elif kind != "crypto" and int(ts) in est_map:
                eb, es = est_map[int(ts)]
                delta = float(eb) - float(es)
                src = "quote_rule_estimated"
            if src:
                sources.add(src)
            bars.append({
                "ts": int(ts), "volume": v, "delta": delta, "delta_source": src,
            })
        return {
            "status": "success", "symbol": symbol, "exchange": ex_used or exchange or "",
            "interval": interval, "bars": bars,
            "delta_source": next(iter(sources)) if len(sources) == 1 else ("mixed" if sources else "unavailable"),
        }
    return {"status": "success", "symbol": symbol, "exchange": exchange or "", "interval": interval, "bars": [], "delta_source": "unavailable"}


def fetch_klines(base_url, path, sym, start_ms, limit):
    url = f"{base_url}{path}?symbol={sym}&interval=1m&limit={limit}&startTime={start_ms}"
    req = urllib.request.Request(url, headers={"User-Agent": "OpenLVPA-Data/1.0"})
    with OPENER.open(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def sync_crypto_once(store):
    db = DATA_DIR / "crypto_1m.db"
    conn = store.open_db(DATA_DIR, "crypto")
    try:
        syms = [r[0] for r in conn.execute("SELECT DISTINCT symbol FROM bars").fetchall()]
    finally:
        conn.close()
    now_ms = int(time.time() * 1000)
    for sym in syms:
        if not disk_ok(DATA_DIR):
            return
        row_conn = store.open_db(DATA_DIR, "crypto", readonly=True)
        try:
            row = row_conn.execute("SELECT MAX(ts) FROM bars WHERE symbol=?", (sym,)).fetchone() if row_conn else None
        finally:
            if row_conn:
                row_conn.close()
        cur_ms = (int(row[0]) + 60_000) if row and row[0] else (now_ms - 3 * 86_400_000)
        for _ in range(3):
            if cur_ms >= now_ms - 60_000 or not disk_ok(DATA_DIR):
                break
            try:
                raw = fetch_klines(FAPI, "/fapi/v1/klines", sym, cur_ms, 1500)
            except Exception as exc:
                LOG.warning("fapi klines %s failed, fallback data-api: %s", sym, exc)
                try:
                    raw = fetch_klines(SPOT_API, "/api/v3/klines", sym, cur_ms, 1000)
                except Exception:
                    LOG.exception("data-api klines fallback failed for %s", sym)
                    break
            if not isinstance(raw, list) or not raw:
                break
            batch = []
            last_open = cur_ms
            for k in raw:
                ts = int(k[0])
                close_ts = int(k[6])
                if ts >= now_ms - 60_000 or close_ts >= now_ms:
                    continue
                last_open = max(last_open, ts)
                batch.append((sym, "BINANCE", ts, float(k[1]), float(k[2]), float(k[3]), float(k[4]), float(k[5]), float(k[9]), None))
            if batch:
                conn = store.open_db(DATA_DIR, "crypto")
                try:
                    with conn:
                        conn.executemany(INSERT_SQL, batch)
                finally:
                    conn.close()
            next_ms = (last_open + 60_000)
            if next_ms <= cur_ms:
                break
            cur_ms = next_ms
            time.sleep(0.15)


def sync_futures_once(store, download):
    db = DATA_DIR / "cn_futures_1m.db"
    conn = store.open_db(DATA_DIR, "cn_futures", readonly=True)
    if conn is None:
        return
    try:
        syms = [r[0] for r in conn.execute("SELECT DISTINCT symbol FROM bars").fetchall()]
    finally:
        conn.close()
    now_ms = int(time.time() * 1000)
    for sym in syms:
        if not disk_ok(DATA_DIR):
            return
        try:
            rows = [r for r in download._fetch_sina_fut1m(sym) if int(r[2]) + 60_000 <= now_ms]
        except Exception:
            LOG.exception("sina futures 1m failed for %s", sym)
            continue
        if rows:
            conn = store.open_db(DATA_DIR, "cn_futures")
            try:
                with conn:
                    conn.executemany(INSERT_SQL, rows)
            finally:
                conn.close()


def sync_loop():
    time.sleep(30)
    while True:
        try:
            sys.path.insert(0, str(APP_DIR))
            from broker.cnhistory.hist1m import download, store
            if disk_ok(DATA_DIR):
                sync_crypto_once(store)
                sync_futures_once(store, download)
        except Exception:
            LOG.exception("1m background sync round failed")
        time.sleep(60)


def _include_unclosed(q):
    raw = str(q.get("include_unclosed", "false")).strip().lower()
    if raw not in ("true", "false"):
        raise ValueError("LVPA_DATA_INVALID_INCLUDE_UNCLOSED")
    return raw == "true"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        return

    def _send(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _auth_ok(self):
        if hmac.compare_digest(self.headers.get("X-LVPA-Data-Token", ""), TOKEN):
            return True
        self._send(401, {"status": "error", "code": "LVPA_DATA_UNAUTHORIZED", "message": "LVPA_DATA_UNAUTHORIZED"})
        return False

    def do_POST(self):
        from urllib.parse import urlparse
        if not self._auth_ok():
            return
        kind = POST_ROUTES.get(urlparse(self.path).path)
        if not kind:
            self._send(404, {"status": "error", "message": "LVPA_DATA_NOT_FOUND"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length > 0 else b""
            body = json.loads(raw.decode("utf-8")) if raw.strip() else {}
            if not isinstance(body, dict):
                raise ValueError("JSON body must be an object")
            code, payload = POST_HANDLERS[kind](body)
            self._send(code, payload)
        except ApiError as exc:
            self._send(exc.code, {"status": "error", "message": str(exc)})
        except ValueError as exc:
            self._send(400, {"status": "error", "message": str(exc)})
        except Exception as exc:
            LOG.exception("data POST %s failed", self.path)
            self._send(502, {"status": "error", "message": str(exc)})

    def do_GET(self):
        from urllib.parse import parse_qs, urlparse
        if not self._auth_ok():
            return
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items() if v}
        try:
            if u.path == "/lvpa-data/ping":
                self._send(200, {"status": "ok", "service": "lvpa_data"})
            elif u.path == "/lvpa-data/orderflow":
                symbol = (q.get("symbol") or "").strip()
                if not symbol:
                    self._send(400, {"status": "error", "code": "LVPA_DATA_SYMBOL_REQUIRED", "message": "LVPA_DATA_SYMBOL_REQUIRED"})
                    return
                self._send(200, query_orderflow(
                    symbol, q.get("exchange"), q.get("interval", "1m"),
                    q.get("start"), q.get("end"), q.get("limit", 5000),
                    _include_unclosed(q),
                ))
            elif u.path == "/lvpa-data/oi":
                symbol = (q.get("symbol") or "").strip()
                if not symbol:
                    self._send(400, {"status": "error", "code": "LVPA_DATA_SYMBOL_REQUIRED", "message": "LVPA_DATA_SYMBOL_REQUIRED"})
                    return
                start_sec = int(float(q.get("start") or (time.time() - 86400)))
                end_sec = int(float(q.get("end") or time.time()))
                self._send(200, {"status": "success", "data": read_oi(symbol, q.get("exchange"), q.get("interval", "1m"), start_sec, end_sec, _include_unclosed(q))})
            else:
                self._send(404, {"status": "error", "code": "LVPA_DATA_NOT_FOUND", "message": "LVPA_DATA_NOT_FOUND"})
        except ValueError as exc:
            LOG.warning("bad request: %s", exc)
            self._send(400, {"status": "error", "code": "LVPA_DATA_BAD_REQUEST", "message": "LVPA_DATA_BAD_REQUEST"})
        except Exception:
            LOG.exception("request failed: %s", self.path)
            self._send(500, {"status": "error", "code": "LVPA_DATA_INTERNAL_ERROR", "message": "LVPA_DATA_INTERNAL_ERROR"})


def main():
    global TOKEN, APP_DIR, DATA_DIR
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--token", required=True)
    ap.add_argument("--app-dir", required=True)
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    TOKEN = args.token
    APP_DIR = Path(args.app_dir).resolve()
    os.chdir(APP_DIR)
    if str(APP_DIR) not in sys.path:
        sys.path.insert(0, str(APP_DIR))
    import dotenv
    dotenv.load_dotenv(APP_DIR / ".env")
    from broker.cnhistory.hist1m import store
    DATA_DIR = store.default_dir().resolve()
    threading.Thread(target=sync_loop, daemon=True, name="lvpa-1m-sync").start()
    httpd = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
