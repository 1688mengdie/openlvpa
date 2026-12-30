from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd
from utils.httpx_client import get_httpx_client

BASE = "https://iss.moex.com/iss"
TZ_MSK = ZoneInfo("Europe/Moscow")

TIMEFRAME_MAP = {"1m": 1, "2m": 2, "3m": 3, "5m": 5, "10m": 10, "15m": 15, "30m": 30, "1h": 60, "D": 24, "W": 7, "M": 31}
ISS_BASE_INTERVAL = {"1m": (1, None), "2m": (1, "2min"), "3m": (1, "3min"), "5m": (5, None), "10m": (10, None),
                     "15m": (5, "15min"), "30m": (10, "30min"), "1h": (60, None), "D": (24, None), "W": (7, None), "M": (31, None)}
_BOARD_CACHE = {}


def http_json(path, params=None):
    r = get_httpx_client().get(f"{BASE}{path}" if path.startswith("/") else path, params=params, timeout=15)
    r.raise_for_status()
    return r.json()


def block_rows(j, key):
    blk = j.get(key) or {}
    cols = blk.get("columns") or []
    return [dict(zip(cols, row)) for row in (blk.get("data") or [])]


def board_for(symbol):
    sym = str(symbol).upper()
    if sym not in _BOARD_CACHE:
        j = http_json(f"/securities/{sym}.json", {"iss.only": "boards"})
        rows = block_rows(j, "boards")
        primary = [r for r in rows if int(r.get("is_primary") or 0) == 1]
        chosen = (primary or rows or [{}])[0].get("boardid")
        if not chosen:
            raise ValueError(f"MOEX ISS returned no trading board for {sym}")
        _BOARD_CACHE[sym] = str(chosen)
    return _BOARD_CACHE[sym]


def board_json(suffix, params=None, symbol=None):
    url = f"{BASE}/engines/stock/markets/shares/boards/{board_for(symbol)}{suffix}" if symbol else f"{BASE}{suffix}"
    r = get_httpx_client().get(url, params=params, timeout=15)
    r.raise_for_status()
    return r.json()


def _ts(s):
    return int(datetime.strptime(str(s)[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ_MSK).timestamp())


def candles_df(symbol, interval, start_date, end_date):
    if interval not in ISS_BASE_INTERVAL:
        raise ValueError(f"Unsupported moex interval: {interval}")
    iv, rule = ISS_BASE_INTERVAL[interval]
    j = board_json(f"/securities/{str(symbol).upper()}/candles.json",
                   {"from": str(start_date)[:10], "till": str(end_date)[:10], "interval": iv}, symbol=symbol)
    out = [(_ts(r["begin"]), float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"]), float(r.get("volume") or 0), 0.0)
           for r in block_rows(j, "candles")]
    df = pd.DataFrame(out, columns=["timestamp", "open", "high", "low", "close", "volume", "oi"])
    if rule and not df.empty:
        idx = pd.to_datetime(df["timestamp"], unit="s", utc=True).dt.tz_convert("Europe/Moscow")
        res = df.set_index(idx).resample(rule, closed="left", label="left").agg(
            {"open": "first", "high": "max", "low": "min", "close": "last", "volume": "sum", "oi": "last"}
        ).dropna(subset=["open"])
        res["timestamp"] = [int(t.timestamp()) for t in res.index]
        df = res.reset_index(drop=True)[["timestamp", "open", "high", "low", "close", "volume", "oi"]]
    if not df.empty:
        s_ts = int(pd.Timestamp(str(start_date)[:10], tz="Europe/Moscow").timestamp())
        e_ts = int(pd.Timestamp(str(end_date)[:10], tz="Europe/Moscow").timestamp()) + 86399
        df = df[(df["timestamp"] >= s_ts) & (df["timestamp"] <= e_ts)]
    return df.reset_index(drop=True)
