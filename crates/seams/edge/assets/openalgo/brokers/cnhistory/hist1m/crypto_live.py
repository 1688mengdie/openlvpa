import csv
import hashlib
import io
import json
import os
import shutil
import time
import urllib.error
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import oi_db, store

FAPI = "https://fapi.binance.com"
SPOT_API = "https://data-api.binance.vision"
METRICS_BASE = "https://data.binance.vision/data/futures/um/daily/metrics"
GATE_BASE = "https://api.gateio.ws/api/v4"
GATE_INTERVAL_S = int(os.environ.get("OPENALGO_GATE_INTERVAL_S", "60"))
OI_BACKFILL_DAYS = max(1, int(os.environ.get("OPENALGO_OI_BACKFILL_DAYS", "90")))
TAIL_RETRY_S = 20 * 60
OLD_RETRY_S = 6 * 3600
OLDEST_METRICS_DATE = datetime(2020, 1, 1, tzinfo=timezone.utc).date()
HEAD_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT", "ADAUSDT", "LINKUSDT"]
UA = "Mozilla/5.0 (compatible; OpenAlgo-CNHistory/1.0)"
_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_SYMS_CACHE = {"ts": 0.0, "list": []}
_GATE_STATE = {
    "last_success_ts": 0.0, "last_round_ts": 0.0, "last_attempt_ts": 0.0,
    "written": 0, "skipped": 0, "mapped": 0, "contracts_total": 0, "error": None,
}
_BACKFILL_STATE = {"last_check": {}, "cursor_idx": 0, "days_written": 0, "dates_done": 0, "dates_404": 0, "last_error": None}
_KLINE_STATE = {"kline_source": "fapi", "fapi_fails": 0, "last_success_ts": 0.0, "inserted": 0, "last_error": None}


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
    contract = sym[:-4] + "_USDT" if sym.endswith("USDT") and len(sym) > 4 else None
    if not contract:
        return None, None
    now_ms = int(time.time() * 1000)
    data = _json(f"{GATE_BASE}/futures/usdt/contracts/{contract}", timeout=10)
    oi = float(data["position_size"]) * float(data["quanto_multiplier"])
    if oi > 0:
        own = conn is None
        c = oi_db.open_db(root or store.default_dir()) if own else conn
        try:
            oi_db.upsert_points(c, [(sym, now_ms, oi, oi_db.GATE_SRC)])
        finally:
            if own:
                c.close()
    return now_ms, oi


def rt_round(root, conn, rotate_size=30, target_symbols=None):
    interval = max(60, min(120, GATE_INTERVAL_S))
    now_s = time.time()
    if _GATE_STATE["last_round_ts"] and now_s - _GATE_STATE["last_round_ts"] < interval:
        return 0
    _GATE_STATE["last_round_ts"] = now_s
    _GATE_STATE["last_attempt_ts"] = now_s
    try:
        arr = _json(f"{GATE_BASE}/futures/usdt/contracts", timeout=15)
    except RateLimitError as e:
        _GATE_STATE["error"] = f"rate_limited_retry_after_{e.retry_after}s"
        time.sleep(min(e.retry_after, 60.0))
        return 0
    except Exception as exc:
        _GATE_STATE["error"] = str(exc)[:200]
        raise
    targets = target_symbols
    if targets is None:
        targets = get_symbols(root)
    wanted = {s[:-4] + "_USDT": s for s in targets if isinstance(s, str) and s.endswith("USDT") and len(s) > 4}
    now_ms = int(time.time() * 1000)
    rows, skipped, mapped = [], 0, 0
    contracts_total = len(arr) if isinstance(arr, list) else 0
    for c in arr if isinstance(arr, list) else []:
        name = c.get("name") if isinstance(c, dict) else None
        sym = wanted.get(name) if name else None
        if sym is None:
            skipped += 1
            continue
        mapped += 1
        try:
            oi = float(c["position_size"]) * float(c["quanto_multiplier"])
            if oi > 0:
                rows.append((sym, now_ms, oi, oi_db.GATE_SRC))
            else:
                skipped += 1
        except Exception:
            skipped += 1
    written = oi_db.upsert_points(conn, rows) if rows else 0
    _GATE_STATE.update({
        "last_success_ts": now_s, "written": written, "skipped": skipped,
        "mapped": mapped, "contracts_total": contracts_total, "error": None,
    })
    return written


def _parse_metrics_ts_ms(text):
    s = str(text).strip()
    fmt = "%Y-%m-%d %H:%M:%S.%f" if "." in s else "%Y-%m-%d %H:%M:%S"
    dt = datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000)


def _fetch_metrics_day(sym, ds):
    url = f"{METRICS_BASE}/{sym}/{sym}-metrics-{ds}.zip"
    for attempt in range(3):
        try:
            expected = None
            try:
                txt = http_bytes(url + ".CHECKSUM", timeout=15).decode("utf-8", errors="replace")
                parts = txt.split()
                if parts and len(parts[0]) == 64 and all(ch in "0123456789abcdef" for ch in parts[0].lower()):
                    expected = parts[0].lower()
            except HttpError as e:
                if e.code == 404:
                    expected = None
            raw = http_bytes(url, timeout=15, max_bytes=8 * 1024 * 1024)
            if expected and hashlib.sha256(raw).hexdigest() != expected:
                if attempt < 2:
                    time.sleep(1.0)
                    continue
                raise RuntimeError(f"metrics checksum mismatch {sym} {ds}")
            pts = {}
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                names = [n for n in zf.namelist() if n.endswith(".csv")]
                if not names:
                    return "empty", []
                with zf.open(names[0]) as fh:
                    reader = csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8"))
                    for row in reader:
                        try:
                            ts_ms = _parse_metrics_ts_ms(row["create_time"])
                            val = float(row["sum_open_interest"])
                        except Exception:
                            continue
                        if val > 0:
                            pts[ts_ms] = val
            rows = [(sym, ts, pts[ts], oi_db.METRICS_SRC) for ts in sorted(pts)]
            return "done", rows
        except HttpError as e:
            if e.code == 404:
                return "missing_404", []
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
        except RateLimitError:
            raise
        except Exception:
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
    return "done", []


def backfill_oi_history(conn, symbol, log=None, days=None):
    sym = str(symbol).strip().upper()
    n_days = max(1, int(days or OI_BACKFILL_DAYS))
    today = datetime.now(timezone.utc).date()
    floor = OLDEST_METRICS_DATE
    candidates = []
    tail_min_ds = (today - timedelta(days=2)).strftime("%Y-%m-%d")
    for back in range(0, n_days):
        d = today - timedelta(days=back)
        if d >= floor:
            candidates.append(d.strftime("%Y-%m-%d"))
    candidates.reverse()
    states = oi_db.date_statuses(conn, sym)
    now_s = time.time()
    tail_fetch, old_fetch = [], []
    for ds in candidates:
        st = states.get(ds)
        if st is not None and st[0] == "done":
            continue
        age_s = now_s - int(st[1]) if st is not None else None
        if ds >= tail_min_ds:
            if age_s is None or age_s >= TAIL_RETRY_S:
                tail_fetch.append(ds)
        elif age_s is None or age_s >= OLD_RETRY_S:
            old_fetch.append(ds)
    old_fetch.sort(key=lambda ds: int(states[ds][1]) if states.get(ds) else 0)
    batch = (tail_fetch + old_fetch)[:16]
    if not batch:
        _BACKFILL_STATE["last_check"][sym] = now_s
        return 0
    written = 0
    done_n, miss_n = 0, 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda d: _fetch_metrics_day(sym, d), batch))
    for ds, (status, rows) in zip(batch, results):
        if status == "empty" and not rows:
            status = "missing_404" if ds >= today.isoformat() else "empty"
        if status == "done":
            if rows:
                written += oi_db.upsert_points(conn, rows)
            oi_db.mark_date(conn, sym, ds, "done")
            done_n += 1
        else:
            oi_db.mark_date(conn, sym, ds, status)
            miss_n += 1
    _BACKFILL_STATE["days_written"] += done_n
    _BACKFILL_STATE["dates_done"] += done_n
    _BACKFILL_STATE["dates_404"] += miss_n
    _BACKFILL_STATE["last_check"][sym] = now_s
    _BACKFILL_STATE["last_error"] = None
    row = conn.execute("SELECT MAX(ts_ms) FROM oi_points WHERE symbol=? AND src=?", (sym, oi_db.METRICS_SRC)).fetchone()
    if row and row[0]:
        oi_db.set_cursor(conn, sym, int(row[0]))
    return written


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


def pick_backfill_symbols(symbols, rest_n=6):
    rest = [s for s in symbols if s not in HEAD_SYMBOLS]
    slice_syms = []
    if rest:
        n = min(int(rest_n), len(rest))
        start = _BACKFILL_STATE["cursor_idx"] % len(rest)
        slice_syms = [rest[(start + i) % len(rest)] for i in range(n)]
        _BACKFILL_STATE["cursor_idx"] = (start + int(rest_n)) % len(rest)
    return list(dict.fromkeys(HEAD_SYMBOLS[:3] + slice_syms))


def _fetch_klines(base_url, sym, start_ms, limit, timeout):
    url = f"{base_url}/fapi/v1/klines" if base_url == FAPI else f"{base_url}/api/v3/klines"
    return _json(f"{url}?symbol={sym}&interval=1m&limit={limit}&startTime={start_ms}", timeout=timeout)


def _catchup_symbol(conn, sym, base_url, now_ms, max_pages, page_limit, timeout):
    row = conn.execute(
        "SELECT ts FROM bars WHERE symbol=? AND exchange='BINANCE' ORDER BY ts DESC LIMIT 1",
        (sym,),
    ).fetchone()
    cur_ms = (int(row[0]) + 60_000) if row else (now_ms - 3 * 86_400_000)
    ins = 0
    pages = 0
    while pages < max(1, int(max_pages)) and cur_ms < now_ms - 60_000:
        raw = _fetch_klines(base_url, sym, cur_ms, page_limit, timeout)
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
            ins += store.insert_bars_ignore(conn, batch[i:i + 4000])
        new_cur = last_open + 60_000
        if new_cur <= cur_ms:
            break
        cur_ms = new_cur
        pages += 1
        if len(raw) < page_limit:
            break
    return ins


def catchup_crypto_1m(root, symbols, max_pages=4):
    root = Path(root)
    if not disk_ok(root):
        return {"paused_low_disk": True, "free_gb": round(free_gb(root), 3), "inserted": 0, "kline_source": _KLINE_STATE["kline_source"]}
    conn = store.open_db(root, "crypto")
    now_ms = int(time.time() * 1000)
    total_ins = 0
    paused = False
    source = FAPI
    skipped_fapi = []
    try:
        for raw_sym in symbols:
            if not disk_ok(root):
                paused = True
                break
            sym = str(raw_sym).strip().upper()
            if source == FAPI:
                try:
                    total_ins += _catchup_symbol(conn, sym, FAPI, now_ms, max_pages, 1500, 5)
                    _KLINE_STATE["fapi_fails"] = 0
                    _KLINE_STATE.update({
                        "kline_source": "fapi", "last_success_ts": time.time(), "inserted": total_ins, "last_error": None,
                    })
                    continue
                except RateLimitError:
                    raise
                except Exception as exc:
                    _KLINE_STATE["fapi_fails"] += 1
                    _KLINE_STATE["last_error"] = f"fapi {sym}: {str(exc)[:120]}"
                    skipped_fapi.append(sym)
                    if _KLINE_STATE["fapi_fails"] < 2:
                        continue
                    source = SPOT_API
                    skipped_fapi.pop()
            try:
                total_ins += _catchup_symbol(conn, sym, SPOT_API, now_ms, max_pages, 1000, 10)
                _KLINE_STATE.update({
                    "kline_source": "binance_data_api_spot_fallback",
                    "last_success_ts": time.time(), "inserted": total_ins,
                })
                if _KLINE_STATE["fapi_fails"] < 2:
                    _KLINE_STATE["last_error"] = None
            except RateLimitError:
                raise
            except Exception as exc:
                _KLINE_STATE["last_error"] = f"spot {sym}: {str(exc)[:120]}"
        if source == SPOT_API and skipped_fapi:
            for sym in skipped_fapi:
                if not disk_ok(root):
                    paused = True
                    break
                try:
                    total_ins += _catchup_symbol(conn, sym, SPOT_API, now_ms, max_pages, 1000, 10)
                    _KLINE_STATE.update({
                        "kline_source": "binance_data_api_spot_fallback", "last_success_ts": time.time(), "inserted": total_ins,
                    })
                except RateLimitError:
                    raise
                except Exception as exc:
                    _KLINE_STATE["last_error"] = f"spot {sym}: {str(exc)[:120]}"
    finally:
        conn.close()
    return {
        "paused_low_disk": paused, "free_gb": round(free_gb(root), 3), "inserted": total_ins,
        "kline_source": _KLINE_STATE["kline_source"],
    }


def source_status():
    gate = dict(_GATE_STATE)
    gate["interval_s"] = max(60, min(120, GATE_INTERVAL_S))
    gate["last_success_iso"] = datetime.fromtimestamp(gate["last_success_ts"], tz=timezone.utc).isoformat() if gate["last_success_ts"] else None
    kline = dict(_KLINE_STATE)
    kline["last_success_iso"] = datetime.fromtimestamp(kline["last_success_ts"], tz=timezone.utc).isoformat() if kline["last_success_ts"] else None
    backfill = {k: v for k, v in _BACKFILL_STATE.items() if k != "last_check"}
    backfill["backfill_days"] = OI_BACKFILL_DAYS
    return {"gate": gate, "backfill": backfill, "kline": kline, "kline_source": kline["kline_source"]}
