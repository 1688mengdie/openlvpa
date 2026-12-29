import bisect
import sqlite3
import time
from pathlib import Path

GATE_SRC = "gate_rt"
METRICS_SRC = "binance_metrics_5m"
GATE_MAX_AGE_MS = 5 * 60 * 1000
GATE_MIN_POINTS = 20
GATE_MIN_DENSITY = 0.3
GATE_DENSITY_SPAN_MS = 60 * 60 * 1000

SCHEMA = (
    "CREATE TABLE IF NOT EXISTS oi_points(symbol TEXT, ts_ms INTEGER, open_interest REAL, src TEXT, "
    "PRIMARY KEY(symbol, ts_ms)) WITHOUT ROWID",
    "CREATE TABLE IF NOT EXISTS oi_cursor(symbol TEXT PRIMARY KEY, last_ts_ms INTEGER, updated_at INTEGER) WITHOUT ROWID",
    "CREATE TABLE IF NOT EXISTS oi_dates(symbol TEXT, ds TEXT, status TEXT, updated_at INTEGER, "
    "PRIMARY KEY(symbol, ds)) WITHOUT ROWID",
)


def open_db(root, readonly=False):
    path = Path(root) / "crypto_oi.db"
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


def upsert_points(conn, rows):
    clean = []
    for r in rows:
        if r[2] is None or float(r[2]) <= 0:
            continue
        clean.append((str(r[0]).upper(), int(r[1]), float(r[2]), str(r[3])))
    now_s = int(time.time())
    for i in range(0, len(clean), 1000):
        batch = clean[i:i + 1000]
        cur_map = {}
        for sym, ts_ms, _oi, src in batch:
            if src == METRICS_SRC and ts_ms > cur_map.get(sym, 0):
                cur_map[sym] = ts_ms
        with conn:
            conn.executemany(
                "INSERT OR IGNORE INTO oi_points(symbol, ts_ms, open_interest, src) VALUES (?,?,?,?)",
                batch,
            )
            conn.executemany(
                "INSERT INTO oi_cursor(symbol, last_ts_ms, updated_at) VALUES (?,?,?) "
                "ON CONFLICT(symbol) DO UPDATE SET last_ts_ms=MAX(oi_cursor.last_ts_ms, excluded.last_ts_ms), "
                "updated_at=excluded.updated_at",
                [(sym, ts_ms, now_s) for sym, ts_ms in cur_map.items()],
            )
    return len(clean)


def set_cursor(conn, symbol, last_ts_ms):
    with conn:
        conn.execute(
            "INSERT INTO oi_cursor(symbol, last_ts_ms, updated_at) VALUES (?,?,?) "
            "ON CONFLICT(symbol) DO UPDATE SET last_ts_ms=MAX(oi_cursor.last_ts_ms, excluded.last_ts_ms), "
            "updated_at=excluded.updated_at",
            (str(symbol).upper(), int(last_ts_ms), int(time.time())),
        )


def date_statuses(conn, symbol):
    rows = conn.execute("SELECT ds, status, updated_at FROM oi_dates WHERE symbol=?", (symbol,)).fetchall()
    return {r[0]: (r[1], r[2]) for r in rows}


def mark_date(conn, symbol, ds, status):
    with conn:
        conn.execute(
            "INSERT OR REPLACE INTO oi_dates(symbol, ds, status, updated_at) VALUES (?,?,?,?)",
            (str(symbol).upper(), ds, status, int(time.time())),
        )


def fill_bars_with_source(symbol, rows, max_age_ms=15 * 60 * 1000, root=None, win_start_ms=None, win_end_ms=None):
    out = [tuple(r[:8]) for r in rows]
    if not out:
        return out, None
    idx = [i for i, r in enumerate(out) if r[7] is None or float(r[7]) <= 0]
    if not idx:
        return out, None
    if root is None:
        from . import store
        root = store.default_dir()
    conn = open_db(root, readonly=True)
    if conn is None:
        return out, None
    sym = str(symbol).strip().upper()
    closes = [int(out[i][0]) + 60_000 for i in idx]
    now_ms = int(time.time() * 1000)
    win_lo = max(min(closes), int(win_start_ms)) if win_start_ms is not None else min(closes)
    win_hi = min(now_ms, int(win_end_ms)) if win_end_ms is not None else min(max(closes), now_ms)
    if win_hi < win_lo:
        win_lo = min(closes)
        win_hi = min(max(closes), now_ms)
    span_lo = max(win_lo, win_hi - GATE_DENSITY_SPAN_MS)
    chosen = None
    try:
        gate_n, gate_max = conn.execute(
            "SELECT COUNT(*), MAX(ts_ms) FROM oi_points WHERE symbol=? AND ts_ms>=? AND ts_ms<=? AND src=?",
            (sym, span_lo, win_hi, GATE_SRC),
        ).fetchone()
        expected = max(1.0, (win_hi - span_lo) / 60_000.0)
        if (
            gate_max is not None
            and win_hi - int(gate_max) <= GATE_MAX_AGE_MS
            and int(gate_n or 0) >= GATE_MIN_POINTS
            and int(gate_n) >= GATE_MIN_DENSITY * expected
        ):
            chosen = GATE_SRC
        else:
            chosen = METRICS_SRC
        lo = min(closes) - int(max_age_ms)
        pts = conn.execute(
            "SELECT ts_ms, open_interest FROM oi_points WHERE symbol=? AND ts_ms>=? AND ts_ms<=? AND src=? ORDER BY ts_ms",
            (sym, lo, max(closes), chosen),
        ).fetchall()
    except sqlite3.Error:
        return out, None
    finally:
        conn.close()
    if not pts:
        return out, None
    times = [p[0] for p in pts]
    vals = [float(p[1]) for p in pts]
    res = list(out)
    used = None
    for j, i in enumerate(idx):
        cm = closes[j]
        k = bisect.bisect_right(times, cm) - 1
        oi = None
        if k >= 0 and cm - times[k] <= max_age_ms and vals[k] > 0:
            oi = vals[k]
            used = chosen
        r = res[i]
        res[i] = (r[0], r[1], r[2], r[3], r[4], r[5], r[6], oi)
    return res, used


def fill_bar_oi(symbol, rows, max_age_ms=15 * 60 * 1000, root=None):
    out, _ = fill_bars_with_source(symbol, rows, max_age_ms=max_age_ms, root=root)
    return out
