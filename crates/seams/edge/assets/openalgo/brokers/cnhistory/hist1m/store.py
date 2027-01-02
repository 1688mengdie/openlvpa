import os
import sqlite3
from pathlib import Path

CRYPTO_EXCHANGE = "CRYPTO"

SCHEMA = (
    "CREATE TABLE IF NOT EXISTS bars("
    "symbol TEXT NOT NULL, exchange TEXT NOT NULL, ts INTEGER NOT NULL, "
    "open REAL, high REAL, low REAL, close REAL, volume REAL, "
    "taker_buy_volume REAL, open_interest REAL, "
    "PRIMARY KEY(symbol, exchange, ts)) WITHOUT ROWID",
    "CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT)",
    "CREATE TABLE IF NOT EXISTS agg_trades(symbol TEXT NOT NULL, trade_id INTEGER NOT NULL, ts INTEGER NOT NULL, price REAL, qty REAL, is_buyer_maker INTEGER, PRIMARY KEY(symbol, trade_id)) WITHOUT ROWID",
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


def _migrate_legacy_crypto_exchange(conn):
    if not conn.execute("SELECT 1 FROM bars WHERE exchange='BINANCE' LIMIT 1").fetchone():
        return
    legacy = conn.execute(
        "SELECT symbol, ts, open, high, low, close, volume, taker_buy_volume, open_interest FROM bars WHERE exchange='BINANCE'"
    ).fetchall()
    payload = [(sym, CRYPTO_EXCHANGE, ts, o, h, l, c, v, tb, oi) for sym, ts, o, h, l, c, v, tb, oi in legacy]
    with conn:
        conn.executemany(
            "INSERT INTO bars(symbol, exchange, ts, open, high, low, close, volume, taker_buy_volume, open_interest) "
            "VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(symbol, exchange, ts) DO UPDATE SET "
            "open=COALESCE(excluded.open, bars.open), high=MAX(COALESCE(excluded.high, bars.high), COALESCE(bars.high, excluded.high)), "
            "low=MIN(COALESCE(excluded.low, bars.low), COALESCE(bars.low, excluded.low)), close=COALESCE(excluded.close, bars.close), "
            "volume=COALESCE(excluded.volume, bars.volume), "
            "taker_buy_volume=COALESCE(excluded.taker_buy_volume, bars.taker_buy_volume), "
            "open_interest=COALESCE(excluded.open_interest, bars.open_interest)",
            payload,
        )
        conn.execute("DELETE FROM bars WHERE exchange='BINANCE'")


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
        if kind == "crypto":
            _migrate_legacy_crypto_exchange(conn)
    conn.execute("PRAGMA busy_timeout=30000")
    return conn


def insert_bars(conn, rows):
    with conn:
        cur = conn.executemany(
            "INSERT INTO bars(symbol, exchange, ts, open, high, low, close, volume, taker_buy_volume, open_interest) "
            "VALUES (?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(symbol, exchange, ts) DO UPDATE SET "
            "open=excluded.open, high=excluded.high, low=excluded.low, close=excluded.close, volume=excluded.volume, "
            "taker_buy_volume=COALESCE(excluded.taker_buy_volume, bars.taker_buy_volume), "
            "open_interest=COALESCE(excluded.open_interest, bars.open_interest)",
            rows,
        )
        return cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0


def meta_get(conn, key):
    row = conn.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
    return row[0] if row else None


def meta_set(conn, key, value):
    with conn:
        conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?,?)", (key, str(value)))
