from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd
import requests

BASE = "https://iss.moex.com/iss"
BOARD_BASE = f"{BASE}/engines/stock/markets/shares/boards/TQBR"
TZ_MSK = ZoneInfo("Europe/Moscow")

TIMEFRAME_MAP = {
    "1m": 1, "2m": 2, "3m": 3, "5m": 5, "10m": 10, "15m": 15,
    "30m": 30, "1h": 60, "D": 24, "W": 7, "M": 31,
}


def http_json(path, params=None):
    r = requests.get(f"{BASE}{path}" if path.startswith("/") else path, params=params, timeout=(5, 15))
    r.raise_for_status()
    return r.json()


def board_json(suffix, params=None):
    r = requests.get(f"{BOARD_BASE}{suffix}", params=params, timeout=(5, 15))
    r.raise_for_status()
    return r.json()


def block_rows(j, key):
    blk = j.get(key) or {}
    cols = blk.get("columns") or []
    return [dict(zip(cols, row)) for row in (blk.get("data") or [])]


def _ts(s):
    return int(datetime.strptime(str(s)[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ_MSK).timestamp())


def candles_df(symbol, interval, start_date, end_date):
    iv = TIMEFRAME_MAP.get(interval)
    if iv is None:
        raise ValueError(f"Unsupported moex interval: {interval}")
    j = board_json(f"/securities/{str(symbol).upper()}/candles.json",
                   {"from": str(start_date)[:10], "till": str(end_date)[:10], "interval": iv})
    out = [(_ts(r["begin"]), float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"]), float(r.get("volume") or 0), 0.0)
           for r in block_rows(j, "candles")]
    return pd.DataFrame(out, columns=["timestamp", "open", "high", "low", "close", "volume", "oi"])
