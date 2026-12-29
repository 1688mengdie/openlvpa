import os
import sqlite3
from pathlib import Path

SCHEMA = (
    "CREATE TABLE IF NOT EXISTS bars("
    "symbol TEXT NOT NULL, exchange TEXT NOT NULL, ts INTEGER NOT NULL, "
    "open REAL, high REAL, low REAL, close REAL, volume REAL, "
    "taker_buy_volume REAL, open_interest REAL, "
    "PRIMARY KEY(symbol, exchange, ts)) WITHOUT ROWID",
    "CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT)",
)


def default_dir():
    env = os.environ.get("OPENALGO_1M_DIR")
    if env:
        return Path(env)
    db_url = os.environ.get("DATABASE_URL", "")
    if db_url.startswith("sqlite:///"):
        db_file = Path(db_url[len("sqlite:///"):])
        if db_file.name:
            return db_file.parent / "history_1m"
    return Path(__file__).resolve().parents[4] / "data" / "history_1m"


def open_db(root, kind, readonly=False):
    path = Path(root) / f"{kind}_1m.db"
    if readonly:
        if not path.is_file():
            return None
        conn = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True, timeout=10)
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


def insert_bars(conn, rows):
    with conn:
        cur = conn.executemany(
            "INSERT INTO bars(symbol, exchange, ts, open, high, low, close, volume, taker_buy_volume, open_interest) "
            "VALUES (?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(symbol, exchange, ts) DO UPDATE SET open_interest = excluded.open_interest "
            "WHERE bars.open_interest IS NULL AND excluded.open_interest IS NOT NULL",
            rows,
        )
        return cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0


def insert_bars_ignore(conn, rows):
    with conn:
        cur = conn.executemany(
            "INSERT OR IGNORE INTO bars(symbol, exchange, ts, open, high, low, close, volume, taker_buy_volume, open_interest) "
            "VALUES (?,?,?,?,?,?,?,?,?,?)",
            rows,
        )
        return cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0


def meta_get(conn, key):
    row = conn.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
    return row[0] if row else None


def meta_set(conn, key, value):
    with conn:
        conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?,?)", (key, str(value)))
