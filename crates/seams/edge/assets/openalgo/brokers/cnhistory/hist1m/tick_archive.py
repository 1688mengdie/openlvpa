import copy
import csv
import hashlib
import io
import re
import sqlite3
import threading
import time
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import crypto_live

SCHEMA = (
    "CREATE TABLE IF NOT EXISTS trades(trade_id INTEGER, ts_ms INTEGER, price REAL, qty REAL, is_buyer_maker INTEGER, "
    "PRIMARY KEY(trade_id)) WITHOUT ROWID",
    "CREATE INDEX IF NOT EXISTS idx_trades_ts ON trades(ts_ms)",
    "CREATE TABLE IF NOT EXISTS days(ds TEXT PRIMARY KEY, rows INTEGER, done_at INTEGER) WITHOUT ROWID",
)
SH_TZ = timezone(timedelta(hours=8))
SYM_RE = re.compile(r"^[A-Z0-9]{2,30}$")
TICK_BASE = "https://data.binance.vision/data/futures/um/daily/aggTrades"
_JOBS = {}
_JOBS_LOCK = threading.Lock()
_RUNNING = {}


def open_db(root, symbol, readonly=False):
    path = Path(root) / "crypto_ticks" / f"{str(symbol).upper()}.db"
    if readonly:
        if not path.is_file():
            return None
        conn = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True, timeout=30)
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(path), timeout=30)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        for stmt in SCHEMA:
            conn.execute(stmt)
        conn.commit()
    conn.execute("PRAGMA busy_timeout=30000")
    return conn


def _dates(start_date, end_date):
    d0 = datetime.strptime(str(start_date), "%Y-%m-%d").date()
    d1 = datetime.strptime(str(end_date), "%Y-%m-%d").date()
    if d1 < d0:
        raise ValueError("end_date before start_date")
    if (d1 - d0).days > 366:
        raise ValueError("date range too large (max 366 days per job)")
    out, cur = [], d0
    while cur <= d1:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


def _iso_sh(ms):
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).astimezone(SH_TZ).isoformat() if ms else None


def _expected_sha(url):
    try:
        txt = crypto_live.http_bytes(url + ".CHECKSUM", timeout=15).decode("utf-8", errors="replace")
        parts = txt.split()
        if parts and re.fullmatch(r"[0-9a-fA-F]{64}", parts[0]):
            return parts[0].lower()
        return None
    except crypto_live.RateLimitError:
        raise
    except Exception:
        return None


def _fetch_zip(url, root, min_free_gb):
    budget = max(1, int((crypto_live.free_gb(root) - crypto_live.min_free_gb_value(min_free_gb)) * (1 << 30)))
    budget = min(budget, 4 << 30)
    with crypto_live.http_open(url, timeout=60) as resp:
        clen = int(resp.headers.get("Content-Length") or 0)
        if clen and clen > budget:
            raise crypto_live.HttpError(507, f"Content-Length {clen} exceeds reserve budget {budget}")
        chunks, total = [], 0
        while True:
            chunk = resp.read(8 * 1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > budget:
                raise crypto_live.HttpError(507, "zip exceeds disk reserve budget")
            chunks.append(chunk)
        return b"".join(chunks)


def _flush_trades(conn, buf):
    if not buf:
        return 0
    with conn:
        cur = conn.executemany(
            "INSERT OR IGNORE INTO trades(trade_id, ts_ms, price, qty, is_buyer_maker) VALUES (?,?,?,?,?)",
            buf,
        )
    return cur.rowcount if cur.rowcount and cur.rowcount > 0 else len(buf)


def _process_day(conn, sym, ds, root, min_free_gb):
    url = f"{TICK_BASE}/{sym}/{sym}-aggTrades-{ds}.zip"
    expected = _expected_sha(url)
    raw = _fetch_zip(url, root, min_free_gb)
    digest = hashlib.sha256(raw).hexdigest()
    if expected and digest != expected:
        time.sleep(1.0)
        raw = _fetch_zip(url, root, min_free_gb)
        digest = hashlib.sha256(raw).hexdigest()
        if digest != expected:
            raise RuntimeError(f"sha256 mismatch for {sym} {ds}")
    checksum_state = "sha256_ok" if expected else "unverified"
    now_s = int(time.time())
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        names = [n for n in zf.namelist() if n.endswith(".csv")]
        if not names:
            raise RuntimeError(f"no csv in zip for {sym} {ds}")
        total_ins, buf = 0, []
        with zf.open(names[0]) as fh:
            for r in csv.reader(io.TextIOWrapper(fh, encoding="utf-8")):
                if not r or not r[0].strip().isdigit():
                    continue
                ts_ms = int(r[5])
                if ts_ms > 10 ** 14:
                    ts_ms //= 1000
                buf.append((int(r[0]), ts_ms, float(r[1]), float(r[2]), 1 if str(r[6]).lower() in ("true", "1") else 0))
                if len(buf) >= 5000:
                    total_ins += _flush_trades(conn, buf)
                    buf = []
            total_ins += _flush_trades(conn, buf)
    with conn:
        conn.execute("INSERT OR REPLACE INTO days(ds, rows, done_at) VALUES (?,?,?)", (ds, total_ins, now_s))
    return "done", total_ins, checksum_state


def _job_patch(job_id, fn):
    with _JOBS_LOCK:
        if job_id in _JOBS:
            fn(_JOBS[job_id])


def download_ticks(root, symbols, start_date, end_date, min_free_gb=None, status_cb=None, job_id=None):
    root = Path(root)
    job_id = job_id or f"tick-{int(time.time() * 1000)}"
    dates = _dates(start_date, end_date)
    syms = [str(s).strip().upper() for s in symbols if str(s).strip()]
    today_utc = datetime.now(timezone.utc).date().isoformat()
    now_s = int(time.time())
    with _JOBS_LOCK:
        _JOBS[job_id] = {
            "job_id": job_id, "state": "running", "symbols": syms,
            "start_date": start_date, "end_date": end_date,
            "completed": {s: [] for s in syms}, "skipped_today": [],
            "skipped_404": {s: [] for s in syms}, "already_done": {s: 0 for s in syms},
            "rows_written": {s: 0 for s in syms}, "checksums": {}, "errors": {},
            "note": "is_buyer_maker=1 means buyer is maker (active sell); 0 means active buy",
            "started_at": now_s, "updated_at": now_s,
        }
    state_out = {"job_id": job_id, "state": "done"}

    def emit():
        snap = tick_status(root, None)
        if status_cb:
            try:
                status_cb(snap)
            except Exception:
                pass

    try:
        for sym in syms:
            if not SYM_RE.fullmatch(sym):
                _job_patch(job_id, lambda j, s=sym: j["errors"].setdefault(s, []).append("invalid symbol"))
                continue
            conn = open_db(root, sym)
            try:
                for ds in dates:
                    if ds >= today_utc:
                        _job_patch(job_id, lambda j, s=sym, d=ds: j["skipped_today"].append(f"{s}:{d}"))
                        continue
                    exists = conn.execute("SELECT rows FROM days WHERE ds=?", (ds,)).fetchone()
                    if exists is not None:
                        _job_patch(job_id, lambda j, s=sym: j["already_done"].__setitem__(s, j["already_done"][s] + 1))
                        continue
                    if not crypto_live.disk_ok(root, min_free_gb):
                        state_out["state"] = "paused_low_disk"
                        state_out["free_gb"] = round(crypto_live.free_gb(root), 3)
                        _job_patch(job_id, lambda j: j.update({"state": "paused_low_disk", "free_gb": state_out["free_gb"]}))
                        return state_out
                    ok_day = False
                    for attempt in range(3):
                        try:
                            st, rows, cs = _process_day(conn, sym, ds, root, min_free_gb)
                            ok_day = True

                            def _mark(j, s=sym, d=ds, st=st, rows=rows, cs=cs):
                                if st == "done":
                                    j["completed"][s].append(d)
                                    j["rows_written"][s] += rows
                                    j["checksums"][f"{s}:{d}"] = cs
                                else:
                                    j["skipped_404"][s].append(d)
                                    j["checksums"][f"{s}:{d}"] = "none_404"

                            _job_patch(job_id, _mark)
                            break
                        except crypto_live.RateLimitError as e:
                            time.sleep(min(e.retry_after, 120))
                        except crypto_live.HttpError as e:
                            if e.code == 404:
                                with conn:
                                    conn.execute("INSERT OR REPLACE INTO days(ds, rows, done_at) VALUES (?,?,?)", (ds, 0, int(time.time())))
                                _job_patch(job_id, lambda j, s=sym, d=ds: j["skipped_404"][s].append(d))
                                ok_day = True
                                break
                            if attempt == 2:
                                _job_patch(job_id, lambda j, s=sym, d=ds, msg=str(e): j["errors"].setdefault(s, []).append(f"{d}: {msg}"))
                            time.sleep(2 * (attempt + 1))
                        except Exception as exc:
                            if attempt == 2:
                                _job_patch(job_id, lambda j, s=sym, d=ds, msg=str(exc): j["errors"].setdefault(s, []).append(f"{d}: {msg}"))
                            time.sleep(2 * (attempt + 1))
                    _job_patch(job_id, lambda j: j.__setitem__("updated_at", int(time.time())))
                    if not ok_day:
                        continue
                emit()
            finally:
                conn.close()
    except Exception as exc:
        state_out["state"] = "error"
        state_out["error"] = str(exc)
        _job_patch(job_id, lambda j: j.update({"state": "error", "error": str(exc), "finished_at": int(time.time())}))
        return state_out
    _job_patch(job_id, lambda j: j.update({"state": state_out["state"], "finished_at": int(time.time()), "updated_at": int(time.time())}))
    emit()
    return state_out


def submit(root, symbols, start_date, end_date, min_free_gb=None):
    syms = sorted({str(s).strip().upper() for s in symbols if str(s).strip()})
    if not syms:
        raise ValueError("symbols is required")
    for s in syms:
        if not SYM_RE.fullmatch(s):
            raise ValueError(f"invalid symbol: {s}")
    _dates(start_date, end_date)
    key = (tuple(syms), str(start_date), str(end_date))
    with _JOBS_LOCK:
        if key in _RUNNING and _JOBS.get(_RUNNING[key], {}).get("state") == "running":
            return {"started": False, "state": "already_running", "job_id": _RUNNING[key], "symbols": syms}
        job_id = f"tick-{int(time.time() * 1000)}"
        _RUNNING[key] = job_id

    def _runner():
        try:
            download_ticks(root, syms, start_date, end_date, min_free_gb=min_free_gb, job_id=job_id)
        except Exception as exc:
            _job_patch(job_id, lambda j: j.update({"state": "error", "error": str(exc), "finished_at": int(time.time())}))
        finally:
            with _JOBS_LOCK:
                if _RUNNING.get(key) == job_id:
                    _RUNNING.pop(key, None)

    threading.Thread(target=_runner, daemon=True).start()
    return {"started": True, "job_id": job_id, "state": "running", "symbols": syms}


def tick_status(root, symbol=None):
    root = Path(root)
    with _JOBS_LOCK:
        jobs = copy.deepcopy(_JOBS)
    out = {
        "disk_free_gb": round(crypto_live.free_gb(root), 3),
        "min_free_gb": crypto_live.min_free_gb_value(),
        "jobs": jobs,
        "ticks": {},
    }
    if symbol:
        sym = str(symbol).strip().upper()
        conn = open_db(root, sym, readonly=True)
        if conn is not None:
            try:
                n, mn, mx = conn.execute("SELECT COUNT(*), MIN(ts_ms), MAX(ts_ms) FROM trades").fetchone()
                days_done = conn.execute("SELECT COUNT(*) FROM days WHERE rows > 0").fetchone()[0]
                out["ticks"][sym] = {
                    "rows": n or 0, "first_ts_ms": mn, "last_ts_ms": mx,
                    "first_iso_sh": _iso_sh(mn), "last_iso_sh": _iso_sh(mx), "days_done": days_done,
                }
            finally:
                conn.close()
        else:
            out["ticks"][sym] = {"rows": 0, "first_ts_ms": None, "last_ts_ms": None, "first_iso_sh": None, "last_iso_sh": None, "days_done": 0}
    return out
