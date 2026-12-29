from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd
import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

BASE = "http://iss.moex.com/iss/engines/stock/markets/shares/boards/TQBR"
TZ_SH = ZoneInfo("Asia/Shanghai")


def http_json(path, params=None):
    r = requests.get(f"{BASE}{path}", params=params, timeout=(5, 15), verify=False)
    r.raise_for_status()
    return r.json()


def block_rows(j, key):
    blk = j.get(key) or {}
    cols = blk.get("columns") or []
    return [dict(zip(cols, row)) for row in (blk.get("data") or [])]


def _ts(s):
    return int(datetime.strptime(str(s)[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ_SH).timestamp())


def candles_df(symbol, interval, start_date, end_date):
    iv = {"1m": 1, "5m": 10, "10m": 10, "15m": 10, "30m": 60, "1h": 60, "D": 24}.get(interval)
    if iv is None:
        raise ValueError(f"Unsupported moex interval: {interval}")
    j = http_json(f"/securities/{str(symbol).upper()}/candles.json",
                  {"from": str(start_date)[:10], "till": str(end_date)[:10], "interval": iv})
    out = [(_ts(r["begin"]), float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"]), float(r.get("volume") or 0), 0.0)
           for r in block_rows(j, "candles")]
    return pd.DataFrame(out, columns=["timestamp", "open", "high", "low", "close", "volume", "oi"])
