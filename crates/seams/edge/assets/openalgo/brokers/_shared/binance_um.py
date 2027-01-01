import os
import time
from datetime import datetime, timezone

import requests

FAPI_BASES = ("https://fapi.binance.com", "https://www.binance.com")
ARCHIVE_UM = "https://data.binance.vision/data/futures/um"
ARCHIVE_UM_MIRRORS = (
    ARCHIVE_UM,
    "https://s3.ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um",
)
OI_PERIODS = ("5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d")
SESSION = requests.Session()
SESSION.trust_env = bool(os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy") or os.environ.get("HTTP_PROXY") or os.environ.get("http_proxy"))
SESSION.headers.update({"User-Agent": "OpenLVPA-BinanceUM/1.0"})
logger = __import__("logging").getLogger(__name__)


def fapi_get(path, params=None, timeout=10):
    last_err = None
    for base in FAPI_BASES:
        try:
            r = SESSION.get(base + path, params=params, timeout=timeout)
            r.raise_for_status()
            return r.json()
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Binance UM endpoint {path} unreachable: {last_err}")


def _zip_day(base_url, category, filename):
    import csv
    import io
    import zipfile
    url = f"{base_url.rstrip('/')}/daily/{category}/{filename}.zip"
    last_err = None
    for mirror_root in ([base_url] if base_url != ARCHIVE_UM else ARCHIVE_UM_MIRRORS):
        alt = url.replace(base_url, mirror_root.rstrip('/'), 1)
        try:
            r = SESSION.get(alt, timeout=30)
            if r.status_code == 404:
                continue
            r.raise_for_status()
            rows = []
            with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
                with zf.open(zf.namelist()[0]) as fh:
                    reader = csv.reader(io.TextIOWrapper(fh, encoding="utf-8"))
                    header = None
                    for row in reader:
                        if not row:
                            continue
                        if header is None:
                            if not row[0].lstrip('-').isdigit():
                                header = row
                                continue
                            header = None
                        rows.append(row)
            return rows
        except Exception as exc:
            last_err = exc
            continue
    if last_err is not None:
        raise RuntimeError(f"Binance archive request failed for {filename}: {last_err}")
    return []


def _metrics_ts_ms(raw):
    s = str(raw or "").strip()
    if s.isdigit():
        v = int(s)
        if v > 10**14:
            return v // 1000
        if v < 10**11:
            return v * 1000
        return v
    return int(datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp() * 1000)


def archive_metrics_day(symbol, day_ms):
    ds = datetime.fromtimestamp(int(day_ms) / 1000, tz=timezone.utc).strftime("%Y-%m-%d")
    fname = f"{symbol}-metrics-{ds}"
    rows = _zip_day(ARCHIVE_UM, "metrics", fname)
    if not rows:
        return {}
    out = {}
    for r in rows:
        try:
            ts = _metrics_ts_ms(r[0])
            if r[2] not in ("", None):
                out[ts] = float(r[2])
        except (ValueError, IndexError):
            continue
    return out


def fetch_oi_history(symbol, start_ms, end_ms, period="5m"):
    if period not in OI_PERIODS:
        return {}
    from broker._shared.contract_store import native_perp_symbol

    sym = native_perp_symbol(symbol)
    out = {}
    cur = int(start_ms)
    range_end = min(int(end_ms), int(time.time() * 1000))
    try:
        for _ in range(10_000):
            if cur > range_end:
                break
            data = fapi_get("/futures/data/openInterestHist", {
                "symbol": sym, "period": period, "startTime": cur, "endTime": range_end, "limit": 500,
            })
            if not isinstance(data, list) or not data:
                break
            for x in data:
                if x.get("sumOpenInterest") is not None:
                    t = int(x["timestamp"])
                    if int(start_ms) <= t <= range_end:
                        out[t] = float(x["sumOpenInterest"])
            nxt = int(data[-1]["timestamp"]) + 1
            if nxt <= cur:
                break
            cur = nxt
            if len(data) < 500:
                break
    except Exception as exc:
        logger.warning("openInterestHist REST unavailable for %s, trying archive: %s", sym, exc)
    day_s = (int(start_ms) // 86_400_000) * 86_400_000
    days = 0
    while day_s <= range_end:
        if days >= 3650:
            raise ValueError(f"OI archive range too long for {sym}")
        days += 1
        day_e = min(day_s + 86_400_000 - 1, range_end)
        seg_s = max(day_s, int(start_ms))
        bucket_ms = {"5m": 300_000, "15m": 900_000, "30m": 1_800_000, "1h": 3_600_000, "2h": 7_200_000, "4h": 14_400_000, "6h": 21_600_000, "12h": 43_200_000, "1d": 86_400_000}[period]
        expected = max(1, (day_e - seg_s + 1) // bucket_ms)
        cnt = sum(1 for t in out if seg_s <= t <= day_e)
        if cnt * 10 < expected * 7:
            day_map = archive_metrics_day(sym, day_s)
            if day_map:
                for k, v in day_map.items():
                    if int(start_ms) <= k <= range_end:
                        out.setdefault(k, v)
        day_s += 86_400_000
    return out
