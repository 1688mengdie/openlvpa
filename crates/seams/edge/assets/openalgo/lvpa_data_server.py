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
        self._send(404, {"status": "error", "code": "LVPA_DATA_NOT_FOUND", "message": "LVPA_DATA_NOT_FOUND"})

    def do_GET(self):
        from urllib.parse import parse_qs, urlparse
        if not self._auth_ok():
            return
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items() if v}
        try:
            if u.path == "/lvpa-data/orderflow":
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
    import dotenv
    dotenv.load_dotenv(APP_DIR / ".env")
    sys.path.insert(0, str(APP_DIR))
    from broker.cnhistory.hist1m import store
    DATA_DIR = store.default_dir().resolve()
    threading.Thread(target=sync_loop, daemon=True, name="lvpa-1m-sync").start()
    httpd = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
