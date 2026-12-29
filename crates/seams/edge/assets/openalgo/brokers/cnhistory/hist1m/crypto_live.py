import json
import os
import shutil
import time
import urllib.error
import urllib.request
from pathlib import Path

from . import oi_db, store

FAPI = "https://fapi.binance.com"
HEAD_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT", "ADAUSDT", "LINKUSDT"]
UA = "Mozilla/5.0 (compatible; OpenAlgo-CNHistory/1.0)"
_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_SYMS_CACHE = {"ts": 0.0, "list": []}
_RT_STATE = {"idx": 0}
_OI_BF_STATE = {"idx": 0}


class RateLimitError(Exception):
    def __init__(self, retry_after=30.0):
        super().__init__(f"rate limited, retry after {retry_after}s")
        self.retry_after = float(retry_after)


class HttpError(Exception):
    def __init__(self, code, body=""):
        super().__init__(f"HTTP {code}: {str(body)[:200]}")
        self.code = int(code)


def min_free_gb_value(min_free_gb=None):
    if min_free_gb is not None:
        return float(min_free_gb)
    try:
        return float(os.environ.get("OPENALGO_MIN_FREE_GB", "20"))
    except ValueError:
        return 20.0


def free_gb(path):
    p = Path(path)
    probe = p if p.exists() else p.parent
    return shutil.disk_usage(str(probe)).free / (1 << 30)


def disk_ok(path, min_free_gb=None):
    return free_gb(path) >= min_free_gb_value(min_free_gb)


def http_open(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        return _OPENER.open(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        body = e.read(512).decode("utf-8", errors="replace")
        if e.code in (418, 429):
            ra = e.headers.get("Retry-After") if e.headers else None
            try:
                wait = float(ra) if ra else (60.0 if e.code == 418 else 30.0)
            except Exception:
                wait = 60.0 if e.code == 418 else 30.0
            raise RateLimitError(wait) from e
        raise HttpError(e.code, body) from e


def http_bytes(url, timeout=15, max_bytes=None):
    with http_open(url, timeout=timeout) as resp:
        chunks, total = [], 0
        while True:
            chunk = resp.read(8 * 1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if max_bytes and total > max_bytes:
                raise HttpError(413, "download exceeds byte budget")
            chunks.append(chunk)
        return b"".join(chunks)


def _json(url, timeout=15):
    return json.loads(http_bytes(url, timeout=timeout).decode("utf-8"))


def fetch_rt_oi(symbol, conn=None, root=None):
    sym = str(symbol).strip().upper()
    now_ms = int(time.time() * 1000)
    data = _json(f"{FAPI}/fapi/v1/openInterest?symbol={sym}")
    oi = float(data["openInterest"])
    ts_ms = int(data.get("time") or now_ms)
    if oi > 0:
        own = conn is None
        c = oi_db.open_db(root or store.default_dir()) if own else conn
        try:
            oi_db.upsert_points(c, [(sym, ts_ms, oi, "rt_snapshot")])
        finally:
            if own:
                c.close()
    return ts_ms, oi


def backfill_oi_history(conn, symbol, log=None, max_windows=8):
    sym = str(symbol).strip().upper()
    row = conn.execute("SELECT last_ts_ms FROM oi_cursor WHERE symbol=?", (sym,)).fetchone()
    now_ms = int(time.time() * 1000)
    cursor = int(row[0]) if row and row[0] else now_ms - 28 * 86_400_000
    first = not (row and row[0])
    for _ in range(max(1, int(max_windows))):
        start_ms = cursor if first else cursor + 1
        if start_ms >= now_ms - 60_000:
            break
        end_ms = min(start_ms + 500 * 300_000 - 1, now_ms)
        url = f"{FAPI}/futures/data/openInterestHist?symbol={sym}&period=5m&limit=500&startTime={start_ms}&endTime={end_ms}"
        try:
            arr = _json(url)
        except RateLimitError:
            raise
        except HttpError as e:
            if e.code in (400, 401):
                if log:
                    log(f"oi backfill skip {sym}: {e}")
                oi_db.set_cursor(conn, sym, now_ms - 300_000)
                break
            raise
        finally:
            time.sleep(0.2)
        if not isinstance(arr, list) or not arr:
            break
        rows = []
        for it in arr:
            try:
                ts_ms = int(it["timestamp"])
                val = float(it["sumOpenInterest"])
            except Exception:
                continue
            if val > 0:
                rows.append((sym, ts_ms, val, "oi_hist_5m"))
        if rows:
            oi_db.upsert_points(conn, rows)
        mx = max(int(it["timestamp"]) for it in arr)
        if mx <= cursor:
            break
        cursor = mx
        first = False
    return cursor


def get_symbols(root):
    now = time.time()
    if _SYMS_CACHE["list"] and now - _SYMS_CACHE["ts"] < 3600:
        return list(_SYMS_CACHE["list"])
    found = []
    conn = store.open_db(root, "crypto", readonly=True)
    if conn is not None:
        try:
            found = [r[0] for r in conn.execute("SELECT symbol FROM bars WHERE exchange='BINANCE' GROUP BY symbol").fetchall()]
        except Exception:
            found = []
        finally:
            conn.close()
    syms = list(HEAD_SYMBOLS) + sorted(s for s in found if s and s not in HEAD_SYMBOLS)
    _SYMS_CACHE["ts"] = now
    _SYMS_CACHE["list"] = syms
    return list(syms)


def rt_round(root, conn, rotate_size=30):
    all_syms = get_symbols(root)
    rest = [s for s in all_syms if s not in HEAD_SYMBOLS]
    slice_syms = []
    if rest:
        n = min(int(rotate_size), len(rest))
        start = _RT_STATE["idx"] % len(rest)
        slice_syms = [rest[(start + i) % len(rest)] for i in range(n)]
        _RT_STATE["idx"] = (start + int(rotate_size)) % len(rest)
    targets = list(dict.fromkeys(HEAD_SYMBOLS + slice_syms))
    ok = 0
    for sym in targets:
        try:
            fetch_rt_oi(sym, conn=conn, root=root)
            ok += 1
        except RateLimitError:
            raise
        except Exception:
            pass
        time.sleep(0.12)
    return ok


def pick_backfill_symbols(symbols, rest_n=4):
    rest = [s for s in symbols if s not in HEAD_SYMBOLS]
    slice_syms = []
    if rest:
        n = min(int(rest_n), len(rest))
        start = _OI_BF_STATE["idx"] % len(rest)
        slice_syms = [rest[(start + i) % len(rest)] for i in range(n)]
        _OI_BF_STATE["idx"] = (start + int(rest_n)) % len(rest)
    return list(dict.fromkeys(HEAD_SYMBOLS[:2] + slice_syms))


def catchup_crypto_1m(root, symbols, max_pages=4):
    root = Path(root)
    if not disk_ok(root):
        return {"paused_low_disk": True, "free_gb": round(free_gb(root), 3), "inserted": 0}
    conn = store.open_db(root, "crypto")
    now_ms = int(time.time() * 1000)
    total_ins = 0
    paused = False
    try:
        for raw_sym in symbols:
            if not disk_ok(root):
                paused = True
                break
            sym = str(raw_sym).strip().upper()
            row = conn.execute(
                "SELECT ts FROM bars WHERE symbol=? AND exchange='BINANCE' ORDER BY ts DESC LIMIT 1",
                (sym,),
            ).fetchone()
            cur_ms = (int(row[0]) + 60_000) if row else (now_ms - 3 * 86_400_000)
            pages = 0
            while pages < max(1, int(max_pages)) and cur_ms < now_ms - 60_000:
                url = f"{FAPI}/fapi/v1/klines?symbol={sym}&interval=1m&limit=1500&startTime={cur_ms}"
                raw = _json(url)
                time.sleep(0.12)
                if not isinstance(raw, list) or not raw:
                    break
                batch = []
                last_open = cur_ms
                for k in raw:
                    ts = int(k[0])
                    if ts > 10 ** 14:
                        ts //= 1000
                    if ts > last_open:
                        last_open = ts
                    if ts >= cur_ms and int(k[6]) < now_ms:
                        batch.append((
                            sym, "BINANCE", ts, float(k[1]), float(k[2]), float(k[3]),
                            float(k[4]), float(k[5]), float(k[9]), None,
                        ))
                for i in range(0, len(batch), 4000):
                    total_ins += store.insert_bars_ignore(conn, batch[i:i + 4000])
                new_cur = last_open + 60_000
                if new_cur <= cur_ms:
                    break
                cur_ms = new_cur
                pages += 1
                if len(raw) < 1500:
                    break
    finally:
        conn.close()
    return {"paused_low_disk": paused, "free_gb": round(free_gb(root), 3), "inserted": total_ins}
