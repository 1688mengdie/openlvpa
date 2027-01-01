import logging
import time
from datetime import datetime, timezone

from utils.httpx_client import get_httpx_client

FAPI_BASES = ("https://fapi.binance.com",)
ARCHIVE_UM = "https://data.binance.vision/data/futures/um"
ARCHIVE_UM_MIRRORS = (
    ARCHIVE_UM,
    "https://s3.ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um",
)
OI_PERIODS = ("5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d")
OI_PERIOD_MAP = {"1m": "5m", "3m": "5m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1h", "2h": "2h", "4h": "4h", "6h": "6h", "12h": "12h", "D": "1d", "1d": "1d", "W": "1d", "M": "1d"}
OI_PERIOD_SECONDS = {"5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600, "12h": 43200, "1d": 86400}
BYBIT_BASES = ("https://api.bybit.com", "https://api.bytick.com")
OKX_BASES = ("https://www.okx.com",)
BYBIT_KLINE_IV = {
    "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30",
    "1h": "60", "2h": "120", "4h": "240", "6h": "360", "12h": "720",
    "1d": "D", "1w": "W",
}
BYBIT_OI_IV = {
    "5m": "5min", "15m": "15min", "30m": "30min", "1h": "1h",
    "2h": "1h", "4h": "4h", "6h": "4h", "12h": "4h", "1d": "1d",
}
FALLBACK_KLINE_SEC = {
    "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800,
    "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600, "12h": 43200,
    "1d": 86400, "1w": 604800,
}
logger = logging.getLogger(__name__)


def _http():
    return get_httpx_client()


def _status_code(exc):
    resp = getattr(exc, "response", None)
    return getattr(resp, "status_code", None)


def _is_source_outage(exc):
    code = _status_code(exc)
    if code is None:
        return True
    return code in (401, 403, 429, 451) or code >= 500


def _alt_json(urls, params=None, timeout=10):
    last_err = None
    for url in urls:
        try:
            r = _http().get(url, params=params, timeout=timeout)
            r.raise_for_status()
            return r.json()
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Fallback public source unavailable: {last_err}")


def _bybit_kline_rows(sym, params):
    iv = BYBIT_KLINE_IV.get(str(params.get("interval") or ""))
    if not iv:
        raise ValueError(f"Unsupported kline interval for fallback: {params.get('interval')}")
    now_ms = int(time.time() * 1000)
    start_ms = params.get("startTime")
    end_ms = params.get("endTime")
    limit = min(int(params.get("limit", 1000) or 1000), 1000)
    bar_ms = FALLBACK_KLINE_SEC.get(str(params.get("interval")), 60) * 1000
    if start_ms is None and end_ms is None:
        end_ms = now_ms
        start_ms = end_ms - limit * bar_ms
    q = {"category": "linear", "symbol": sym, "interval": iv, "limit": limit}
    if start_ms is not None:
        q["start"] = int(start_ms)
    if end_ms is not None:
        q["end"] = int(end_ms)
    last_err = None
    for base in BYBIT_BASES:
        try:
            r = _http().get(f"{base}/v5/market/kline", params=q, timeout=10)
            r.raise_for_status()
            payload = r.json()
            if payload.get("retCode") != 0:
                raise RuntimeError(f"Bybit kline retCode={payload.get('retCode')}: {payload.get('retMsg')}")
            items = list((payload.get("result") or {}).get("list") or [])
            items.sort(key=lambda x: int(x[0]))
            out = []
            for it in items:
                t = int(it[0])
                out.append([t, it[1], it[2], it[3], it[4], it[5], t + bar_ms - 1, it[6], 0, None, 0, "bybit"])
            return out
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Bybit kline fallback failed: {last_err}")


def _bybit_open_interest(sym):
    last_err = None
    for base in BYBIT_BASES:
        try:
            r = _http().get(f"{base}/v5/market/open-interest", params={"category": "linear", "symbol": sym, "intervalTime": "5min", "limit": 1}, timeout=10)
            r.raise_for_status()
            payload = r.json()
            items = (payload.get("result") or {}).get("list") or []
            if payload.get("retCode") == 0 and items and items[0].get("openInterest") not in (None, ""):
                return {"symbol": sym, "openInterest": str(items[0]["openInterest"]), "time": str(items[0].get("timestamp") or ""), "data_source": "bybit"}
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Bybit openInterest fallback failed: {last_err}")


def _okx_open_interest(sym):
    base_coin = sym[:-4] if sym.endswith("USDT") else sym
    payload = _alt_json([f"{b}/api/v5/public/open-interest" for b in OKX_BASES], {"instType": "SWAP", "instId": f"{base_coin}-USDT-SWAP"}, timeout=10)
    rows = payload.get("data") or []
    if str(payload.get("code")) != "0" or not rows or rows[0].get("oiCcy") in (None, ""):
        raise RuntimeError(f"OKX open-interest fallback failed: {payload.get('msg')}")
    return {"symbol": sym, "openInterest": str(rows[0]["oiCcy"]), "time": str(rows[0].get("ts") or ""), "data_source": "okx"}


def _fallback_oi_history(sym, start_ms, end_ms, period):
    iv = BYBIT_OI_IV.get(period)
    last_err = None
    if iv:
        out = {}
        cur = int(start_ms)
        end_limit = min(int(end_ms), int(time.time() * 1000))
        try:
            for _ in range(10_000):
                if cur > end_limit:
                    break
                q = {
                    "category": "linear", "symbol": sym, "intervalTime": iv,
                    "startTime": cur, "endTime": end_limit, "limit": 200,
                }
                payload = None
                for base in BYBIT_BASES:
                    try:
                        r = _http().get(f"{base}/v5/market/open-interest", params=q, timeout=10)
                        r.raise_for_status()
                        p = r.json()
                        if p.get("retCode") == 0:
                            payload = p
                            break
                    except Exception as exc:
                        last_err = exc
                if payload is None:
                    raise RuntimeError(f"Bybit OI unreachable: {last_err}")
                items = (payload.get("result") or {}).get("list") or []
                if not items:
                    break
                ts_list = [int(x["timestamp"]) for x in items if x.get("timestamp") is not None]
                for x in items:
                    if x.get("openInterest") in (None, "") or x.get("timestamp") is None:
                        continue
                    t = int(x["timestamp"])
                    if int(start_ms) <= t <= end_limit:
                        out[t] = float(x["openInterest"])
                if len(items) < 200 or not ts_list:
                    break
                nxt = max(ts_list) + 1
                if nxt <= cur:
                    break
                cur = nxt
            if out:
                return {t: out[t] for t in sorted(out)}, "bybit"
        except Exception as exc:
            last_err = exc
    okx_period = {"5m": "5m", "15m": "15m", "30m": "30m", "1h": "1H", "2h": "2H", "4h": "4H", "1d": "1D"}.get(period)
    if okx_period:
        base_coin = sym[:-4] if sym.endswith("USDT") else sym
        iid = f"{base_coin}-USDT-SWAP"
        out = {}
        after = min(int(end_ms), int(time.time() * 1000)) + 1
        try:
            for _ in range(10_000):
                payload = _alt_json(
                    [f"{b}/api/v5/rubik/stat/contracts/open-interest-history" for b in OKX_BASES],
                    {"instId": iid, "period": okx_period, "after": after, "limit": 100},
                    timeout=10,
                )
                if str(payload.get("code")) != "0":
                    raise RuntimeError(f"OKX OI code={payload.get('code')}: {payload.get('msg')}")
                rows = payload.get("data") or []
                if not rows:
                    break
                for row in rows:
                    t = int(row[0])
                    if int(start_ms) <= t <= int(end_ms) and len(row) > 2 and row[2] is not None:
                        out[t] = float(row[2])
                oldest = min(int(row[0]) for row in rows)
                if oldest <= int(start_ms) or len(rows) < 100:
                    break
                if oldest - 1 >= after:
                    break
                after = oldest - 1
            if out:
                return {t: out[t] for t in sorted(out)}, "okx"
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"All OI fallback sources unavailable for {sym}: {last_err}")


def _fapi_fallback(path, params):
    params = params or {}
    sym = str(params.get("symbol") or "").upper()
    if path == "/fapi/v1/klines" and sym:
        return _bybit_kline_rows(sym, params)
    if path == "/fapi/v1/openInterest" and sym:
        try:
            return _bybit_open_interest(sym)
        except Exception:
            return _okx_open_interest(sym)
    if path == "/fapi/v1/ticker/24hr":
        q = {"category": "linear"}
        if sym:
            q["symbol"] = sym
        last_err = None
        for base in BYBIT_BASES:
            try:
                r = _http().get(f"{base}/v5/market/tickers", params=q, timeout=10)
                r.raise_for_status()
                payload = r.json()
                if payload.get("retCode") != 0:
                    raise RuntimeError(f"Bybit tickers retCode={payload.get('retCode')}")
                out = []
                for it in (payload.get("result") or {}).get("list") or []:
                    prev_p = float(it.get("prevPrice24h") or it.get("lastPrice") or 0)
                    out.append({
                        "symbol": it.get("symbol"),
                        "lastPrice": str(it.get("lastPrice")),
                        "openPrice": str(prev_p),
                        "prevClosePrice": str(prev_p),
                        "highPrice": str(it.get("highPrice24h")),
                        "lowPrice": str(it.get("lowPrice24h")),
                        "volume": str(it.get("volume24h")),
                        "bidPrice": str(it.get("bid1Price")),
                        "askPrice": str(it.get("ask1Price")),
                        "data_source": "bybit",
                    })
                if out:
                    return out if not sym else out[0]
            except Exception as exc:
                last_err = exc
        raise RuntimeError(f"Bybit ticker fallback failed: {last_err}")
    if path == "/fapi/v1/depth" and sym:
        last_err = None
        for base in BYBIT_BASES:
            try:
                r = _http().get(f"{base}/v5/market/orderbook", params={"category": "linear", "symbol": sym, "limit": int(params.get("limit", 5) or 5)}, timeout=10)
                r.raise_for_status()
                res = (r.json() or {}).get("result") or {}
                bids, asks = res.get("b") or [], res.get("a") or []
                if bids and asks:
                    return {"symbol": sym, "bids": bids, "asks": asks, "lastUpdateId": res.get("u"), "data_source": "bybit"}
            except Exception as exc:
                last_err = exc
        raise RuntimeError(f"Bybit depth fallback failed: {last_err}")
    raise RuntimeError(f"No fallback route for Binance UM endpoint {path}")


def fapi_get(path, params=None, timeout=10, allow_fallback=True):
    last_err = None
    for base in FAPI_BASES:
        try:
            r = _http().get(base + path, params=params, timeout=timeout)
            if r.status_code in (401, 403, 429, 451) or r.status_code >= 500:
                raise RuntimeError(f"Binance UM HTTP {r.status_code} for {path}")
            r.raise_for_status()
            return r.json()
        except Exception as exc:
            last_err = exc
            if not _is_source_outage(exc):
                raise
    if allow_fallback and path in ("/fapi/v1/klines", "/fapi/v1/openInterest", "/fapi/v1/ticker/24hr", "/fapi/v1/depth"):
        try:
            return _fapi_fallback(path, params)
        except Exception as fb_exc:
            raise RuntimeError(f"Binance UM endpoint {path} unreachable ({last_err}); fallback failed: {fb_exc}") from fb_exc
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
            r = _http().get(alt, timeout=30)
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


def fetch_oi_history(symbol, start_ms, end_ms, period="5m", allow_fallback=True):
    period = OI_PERIOD_MAP.get(period, period)
    if period not in OI_PERIODS:
        logger.warning("Unsupported OI period %s for %s; using 5m bucket", period, symbol)
        period = "5m"
    from broker._shared.contract_store import native_perp_symbol

    sym = native_perp_symbol(symbol)
    range_end = min(int(end_ms), int(time.time() * 1000))
    rest_out = {}
    rest_ok = False
    cur = int(start_ms)
    try:
        for _ in range(10_000):
            if cur > range_end:
                rest_ok = True
                break
            data = fapi_get("/futures/data/openInterestHist", {
                "symbol": sym, "period": period, "startTime": cur, "endTime": range_end, "limit": 500,
            })
            if not isinstance(data, list) or not data:
                rest_ok = True
                break
            for x in data:
                if x.get("sumOpenInterest") is not None:
                    t = int(x["timestamp"])
                    if int(start_ms) <= t <= range_end:
                        rest_out[t] = float(x["sumOpenInterest"])
            nxt = int(data[-1]["timestamp"]) + 1
            if nxt <= cur:
                rest_ok = True
                break
            cur = nxt
            if len(data) < 500:
                rest_ok = True
                break
    except Exception as exc:
        logger.warning("openInterestHist REST unavailable for %s, trying archive: %s", sym, exc)
    out = dict(rest_out) if rest_ok else {}
    binance_archive_ok = True
    day_s = (int(start_ms) // 86_400_000) * 86_400_000
    days = 0
    while day_s <= range_end:
        if days >= 3650:
            raise ValueError(f"OI archive range too long for {sym}")
        days += 1
        day_e = min(day_s + 86_400_000 - 1, range_end)
        seg_s = max(day_s, int(start_ms))
        bucket_ms = OI_PERIOD_SECONDS[period] * 1000
        expected = max(1, (day_e - seg_s + 1) // bucket_ms)
        cnt = sum(1 for t in out if seg_s <= t <= day_e)
        if cnt * 10 < expected * 7:
            try:
                day_map = archive_metrics_day(sym, day_s)
            except Exception as exc:
                logger.warning("Binance metrics archive unavailable for %s on %s: %s", sym, day_s, exc)
                binance_archive_ok = False
                break
            if day_map:
                for k, v in day_map.items():
                    if int(start_ms) <= k <= range_end:
                        out.setdefault(k, v)
        day_s += 86_400_000
    if binance_archive_ok and (out or rest_ok):
        if period == "1d" and out:
            daily = {}
            for t in sorted(out):
                daily[t // 86_400_000] = (t, out[t])
            out = {t: v for _, (t, v) in sorted(daily.items())}
        logger.info("OI history source=binance_um symbol=%s points=%d", sym, len(out))
        return out
    if not allow_fallback:
        raise RuntimeError(f"Binance OI sources unavailable/incomplete for {sym}")
    logger.warning("Binance OI sources unavailable/incomplete for %s; switching whole window to single fallback OI source", sym)
    fb_map, src_name = _fallback_oi_history(sym, start_ms, range_end, period)
    if not fb_map:
        raise RuntimeError(f"No OI data from single-source fallback {src_name} for {sym}")
    logger.warning("OI history source=%s symbol=%s points=%d", src_name, sym, len(fb_map))
    return fb_map
