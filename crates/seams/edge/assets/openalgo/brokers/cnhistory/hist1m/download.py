import argparse
import calendar
import csv
import io
import json
import os
import re
import sys
import threading
import time
import urllib.parse
import zipfile
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime import datetime, timedelta, timezone
from pathlib import Path
from xml.etree import ElementTree

import requests

if __package__:
    from . import store
    from broker._shared.cn_common import FUT_PRODUCT_EXCHANGE
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import store
    _brokers_root = str(Path(__file__).resolve().parents[3])
    if _brokers_root not in sys.path:
        sys.path.insert(0, _brokers_root)
    from broker._shared.cn_common import FUT_PRODUCT_EXCHANGE

S3 = "https://s3.ap-northeast-1.amazonaws.com/data.binance.vision"
DATA = "https://data.binance.vision/data/futures/um"
MONTH_PREFIX = "data/futures/um/monthly/klines/"
CORE = [
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT", "ADAUSDT", "LINKUSDT",
    "AVAXUSDT", "TONUSDT", "TRXUSDT", "SUIUSDT", "DOTUSDT", "BCHUSDT", "LTCUSDT", "NEARUSDT",
    "UNIUSDT", "AAVEUSDT", "APTUSDT", "ARBUSDT", "OPUSDT", "INJUSDT", "TIAUSDT", "SEIUSDT",
]
SYMBOL_RE = re.compile(r"^[A-Z0-9]{2,30}USDT$")
FUTURES_SYMBOLS = [
    "RB0", "HC0", "I0", "J0", "JM0", "SF0", "SM0", "CU0", "AL0", "ZN0",
    "PB0", "NI0", "SN0", "AU0", "AG0", "BU0", "RU0", "FU0", "SC0", "LU0",
    "SP0", "SS0", "AO0", "BR0", "EC0", "M0", "Y0", "P0", "C0", "CS0",
    "A0", "B0", "CF0", "SR0", "TA0", "MA0", "SA0", "FG0", "UR0", "SH0",
    "PF0", "PX0", "OI0", "RM0", "PK0", "CJ0", "AP0", "JD0", "LH0", "LC0",
    "SI0", "PS0", "IF0", "IC0", "IH0", "IM0", "T0", "TF0", "TS0", "TL0",
    "PP0", "L0", "V0", "EG0", "EB0", "PG0", "RR0", "LG0", "NR0", "BC0",
    "CY0", "AD0",
]
FUT_EXCHANGE = dict(FUT_PRODUCT_EXCHANGE)
LOCAL_TZ = timezone(timedelta(hours=8))
_TL = threading.local()


def _session():
    if not hasattr(_TL, "s"):
        s = requests.Session()
        s.trust_env = True
        _TL.s = s
    return _TL.s


def _get(url, timeout=(8, 25), retries=3, with_status=False):
    last_status = None
    for attempt in range(retries):
        try:
            r = _session().get(url, timeout=timeout)
            last_status = r.status_code
            if r.status_code == 404:
                return (404, None) if with_status else None
            r.raise_for_status()
            return (200, r.content) if with_status else r.content
        except Exception:
            if attempt == retries - 1:
                return (last_status, None) if with_status else None
            time.sleep(2 ** attempt)
    return (last_status, None) if with_status else None


def _s3_list(prefix, delimiter=None):
    keys, prefixes, token = [], [], None
    while True:
        params = f"list-type=2&prefix={urllib.parse.quote(prefix, safe='/')}"
        if delimiter:
            params += f"&delimiter={delimiter}"
        if token:
            params += f"&continuation-token={urllib.parse.quote(token, safe='')}"
        raw = _get(f"{S3}?{params}", retries=8)
        if raw is None:
            raise RuntimeError(f"S3 list failed: {prefix}")
        root = ElementTree.fromstring(raw)
        for el in root.iter():
            tag = el.tag.split("}")[-1]
            if tag == "Contents":
                for ch in el:
                    if ch.tag.split("}")[-1] == "Key" and ch.text:
                        keys.append(ch.text)
            elif tag == "CommonPrefixes":
                for ch in el:
                    if ch.tag.split("}")[-1] == "Prefix" and ch.text:
                        prefixes.append(ch.text)
        truncated = next((el.text for el in root.iter() if el.tag.split("}")[-1] == "IsTruncated"), "false")
        if truncated != "true":
            break
        token = next((el.text for el in root.iter() if el.tag.split("}")[-1] == "NextContinuationToken"), None)
        if not token:
            break
    return keys, prefixes


def list_symbols():
    _, prefixes = _s3_list(MONTH_PREFIX, delimiter="/")
    found = {p[len(MONTH_PREFIX):].split("/")[0] for p in prefixes}
    found = {s for s in found if SYMBOL_RE.match(s)}
    return [s for s in CORE if s in found] + sorted(found - set(CORE))


def parse_month_zip(content, symbol):
    out = []
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        names = [n for n in zf.namelist() if n.endswith(".csv")]
        if not names:
            return out
        with zf.open(names[0]) as fh:
            for row in csv.reader(io.TextIOWrapper(fh, encoding="utf-8")):
                if not row or not row[0].strip().isdigit():
                    continue
                ts = int(row[0])
                if ts > 10 ** 14:
                    ts //= 1000
                elif ts < 10 ** 11:
                    ts *= 1000
                out.append((symbol, store.CRYPTO_EXCHANGE, ts, float(row[1]), float(row[2]), float(row[3]), float(row[4]), float(row[5]), float(row[9]), None))
    return out


def parse_sina_futures(content, symbol):
    m = re.search(r"=\((.*)\);?\s*$", content.decode("utf-8", errors="replace"), re.S)
    arr = json.loads(m.group(1)) if m else []
    ex = FUT_EXCHANGE.get(re.match(r"^([A-Z]+)", symbol).group(1), "SHFE")
    out = []
    for item in arr or []:
        dt = datetime.strptime(item["d"][:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=LOCAL_TZ)
        ts = int(dt.timestamp() * 1000)
        out.append((symbol.upper(), ex, ts, float(item["o"]), float(item["h"]), float(item["l"]), float(item["c"]), float(item["v"]), None, float(item["p"]) if item.get("p") not in (None, "") else None))
    return out


def _load_tqsdk(root=None):
    from tqsdk import TqApi, TqAuth, TqSim
    return TqApi, TqSim, TqAuth


def _tq_main_candidates(sym):
    m = re.match(r"^([A-Z]+)0$", sym)
    if not m or m.group(1) not in FUT_EXCHANGE:
        return []
    ex, base = FUT_EXCHANGE[m.group(1)], m.group(1)
    first = base.upper() if ex in ("CZCE", "CFFEX") else base.lower()
    other = base.lower() if first == base.upper() else base.upper()
    return [f"KQ.m@{ex}.{first}", f"KQ.m@{ex}.{other}"]


def _parse_tq_klines(df, sym):
    ex = FUT_EXCHANGE[sym[:-1]]
    out = {}
    if df is None or "datetime" not in df.columns:
        return []
    for r in df.dropna(subset=["datetime"]).itertuples():
        o, h, l, c = float(r.open), float(r.high), float(r.low), float(r.close)
        if o != o or h != h or l != l or c != c:
            continue
        ts = int(r.datetime) // 1_000_000
        oi = float(r.close_oi) if getattr(r, "close_oi", None) is not None and r.close_oi == r.close_oi else None
        out[ts] = (sym, ex, ts, o, h, l, c, float(r.volume or 0), None, oi)
    return [out[k] for k in sorted(out)]


def _fetch_sina_fut1m(sym):
    url = f"https://stock2.finance.sina.com.cn/futures/api/jsonp_v2.php/var%20_t=/InnerFuturesNewService.getFewMinLine?symbol={sym}&type=1"
    for attempt in range(2):
        try:
            r = _session().get(url, headers={"Referer": "https://finance.sina.com.cn", "User-Agent": "Mozilla/5.0"}, timeout=(5, 15))
            r.raise_for_status()
            return parse_sina_futures(r.content, sym)
        except Exception:
            if attempt == 1:
                return []
            time.sleep(0.5)
    return []


def _env_value(root, key):
    val = (os.environ.get(key) or "").strip()
    if val:
        return val
    p = Path(root).resolve()
    d = store.default_dir().resolve()
    candidates = [p / ".env", p.parent / ".env", p.parent.parent / "app" / ".env",
                  d.parent / ".env", d.parent.parent / "app" / ".env"]
    for env_file in candidates:
        try:
            for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
                s = line.strip()
                if s.startswith("export "):
                    s = s[7:].strip()
                k, sep, v = s.partition("=")
                if sep and k.strip() == key:
                    return v.strip().strip('"').strip("'")
        except OSError:
            continue
    return ""


def fetch_futures_once(root, symbols=None, log=None):
    syms = list(symbols or FUTURES_SYMBOLS)
    conn = store.open_db(root, "cn_futures")
    total_new, ok_syms = 0, 0
    try:
        api = None
        try:
            TqApi, TqSim, TqAuthCls = _load_tqsdk(root)
            user, pwd = _env_value(root, "TQ_USERNAME"), _env_value(root, "TQ_PASSWORD")
            if not user or not pwd:
                try:
                    from database.broker_keys_db import get_broker_keys
                    keys = get_broker_keys("cntqsdk")
                    if keys is not None:
                        user = user or str(getattr(keys, "api_key", "") or "").strip()
                        pwd = pwd or str(getattr(keys, "api_secret", "") or "").strip()
                except Exception:
                    pass
            if user and pwd:
                try:
                    api = TqApi(account=TqSim(), auth=TqAuthCls(user, pwd), disable_print=True, debug=False)
                    if log:
                        log(f"tqsdk auth=TqAuth account_len={len(user)}")
                except Exception as exc:
                    api = None
                    if log:
                        log(f"tqsdk login failed, fallback sina: {exc}")
            elif log:
                log("tqsdk credentials absent, using sina futures source")
        except Exception as exc:
            api = None
            if log:
                log(f"tqsdk unavailable, using sina futures source: {exc}")
        try:
            for sym in syms:
                rows = _fetch_sina_fut1m(sym)
                tq_rows = []
                if api is not None:
                    for tq_sym in _tq_main_candidates(sym):
                        try:
                            tq_rows = _parse_tq_klines(api.get_kline_serial(tq_sym, 60, data_length=10000), sym)
                        except Exception:
                            tq_rows = []
                        if tq_rows:
                            break
                merged = {r[2]: r for r in tq_rows}
                for r in rows:
                    prev = merged.get(r[2])
                    if prev is not None and r[9] is None and prev[9] is not None:
                        r = r[:9] + (prev[9],)
                    merged[r[2]] = r
                all_rows = [merged[k] for k in sorted(merged)]
                n = store.insert_bars(conn, all_rows) if all_rows else 0
                total_new += max(n, 0)
                if all_rows:
                    ok_syms += 1
                if log:
                    log(f"futures {sym} rows={len(all_rows)} tq={len(tq_rows)} new={n} total_new={total_new} ok_symbols={ok_syms}")
        finally:
            if api is not None:
                api.close()
    finally:
        conn.close()
    return ok_syms, total_new


def _month_bounds(ym):
    y, m = int(ym[:4]), int(ym[5:7])
    start = calendar.timegm((y, m, 1, 0, 0, 0)) * 1000
    days = calendar.monthrange(y, m)[1]
    return start, start + days * 86400000, days


def _done_month(conn, sym, ym):
    key = f"done:{sym}:{ym}"
    if store.meta_get(conn, key) == "1":
        return True
    start, end, days = _month_bounds(ym)
    row = conn.execute("SELECT COUNT(*), MIN(ts), MAX(ts) FROM bars WHERE symbol=? AND ts>=? AND ts<?", (sym, start, end)).fetchone()
    if row and row[0] >= days * 1440 * 0.95 and row[1] < start + 86400000 and row[2] >= end - 2 * 86400000:
        store.meta_set(conn, key, "1")
        return True
    return False


def _recent_daily_urls(sym, since_ms=None, days=3):
    today = datetime.now(timezone.utc).date()
    start_d = (datetime.fromtimestamp(since_ms / 1000, timezone.utc).date() if since_ms else today - timedelta(days=days))
    start_d = max(start_d, today - timedelta(days=days + 40))
    urls = []
    d = start_d
    while d < today:
        ds = d.strftime("%Y-%m-%d")
        urls.append((ds, f"{DATA}/daily/klines/{sym}/1m/{sym}-1m-{ds}.zip"))
        d += timedelta(days=1)
    return urls


def download_crypto(root, months=24, all_history=False, max_symbols=None, log=print, symbols=None):
    conn = store.open_db(root, "crypto")
    t0 = time.time()
    total_bars, done_zips, done_syms = 0, 0, 0
    try:
        syms = symbols or list_symbols()
        if max_symbols:
            syms = syms[:max_symbols]
        with ThreadPoolExecutor(max_workers=8) as pool:
            all_keys = list(pool.map(lambda s: (s, _s3_list(f"{MONTH_PREFIX}{s}/1m/")[0]), syms))
        task_q = []
        now_ym = datetime.now(timezone.utc).strftime("%Y-%m")
        for sym, keys in all_keys:
            months_list = sorted((k for k in keys if k.endswith(".zip")), reverse=True)
            hist = [k for k in months_list if now_ym not in k]
            sel = hist if all_history else hist[:max(months, 1)]
            sel_keys = set(sel)
            cur_zip = next((k for k in months_list if now_ym in k), None)
            if cur_zip:
                sel_keys.add(cur_zip)
            if not sel_keys and not months_list:
                done_syms += 1
                continue
            task_q.append(("sym_start", sym, len(sel_keys), None))
            for k in sorted(sel_keys, reverse=True):
                stem = k[:-4].split("-")
                ym = f"{stem[-2]}-{stem[-1]}"
                if ym != now_ym and _done_month(conn, sym, ym):
                    done_zips += 1
                    continue
                task_q.append(("month", sym, ym, f"{DATA}/monthly/klines/{sym}/1m/{sym}-1m-{ym}.zip"))
            max_row = conn.execute("SELECT MAX(ts) FROM bars WHERE symbol=?", (sym,)).fetchone()
            max_ts = max_row[0] if max_row else None
            m_start, _, _ = _month_bounds(now_ym)
            since = max(m_start, max_ts - 86400000) if max_ts and max_ts >= m_start else m_start
            daily = _recent_daily_urls(sym, since_ms=since if max_ts and max_ts >= m_start else None, days=3)
            for ds, url in daily:
                task_q.append(("day", sym, ds, url))

        def fetch_one(item):
            kind, sym, label, url = item
            if kind == "sym_start":
                return item, 200, []
            status, raw = _get(url, with_status=True)
            rows = parse_month_zip(raw, sym) if raw else []
            return item, status, rows

        pending = set()
        idx = 0
        with ThreadPoolExecutor(max_workers=16) as pool:
            while idx < len(task_q) and len(pending) < 48:
                pending.add(pool.submit(fetch_one, task_q[idx]))
                idx += 1
            while pending:
                finished, pending = wait(pending, return_when=FIRST_COMPLETED)
                for fut in finished:
                    try:
                        item, status, rows = fut.result()
                    except Exception as exc:
                        log(f"crypto zip task failed: {exc}")
                        continue
                    kind, sym, label, url = item
                    if kind == "sym_start":
                        done_syms += 1
                        log(f"crypto symbols_completed={done_syms}/{len(syms)} zips={done_zips} new_bars={total_bars} rate={total_bars / max(time.time() - t0, 1):.0f}/s last={sym}")
                    elif status != 200:
                        log(f"crypto zip missing/failed status={status} label={label} url={url}")
                    elif rows:
                        store.insert_bars(conn, rows)
                        total_bars += len(rows)
                        if kind == "month" and label != now_ym:
                            store.meta_set(conn, f"done:{sym}:{label}", "1")
                        done_zips += 1
                while idx < len(task_q) and len(pending) < 48:
                    pending.add(pool.submit(fetch_one, task_q[idx]))
                    idx += 1
    finally:
        conn.close()
    log(f"crypto finished symbols={len(syms) if max_symbols else 'all'} zips={done_zips} processed_bars={total_bars} elapsed={time.time() - t0:.0f}s")
    return total_bars


def run_phase1(root, log=print):
    log("phase1 listing symbols from S3")
    syms = list_symbols()
    top100 = syms[:100]
    core8 = CORE[:8]
    others = [s for s in top100 if s not in core8]
    log(f"phase1 start core8={core8} others={len(others)}")
    download_crypto(root, all_history=True, symbols=core8, log=log)
    download_crypto(root, months=24, symbols=others, log=log)


def incremental_crypto(root, days=3, log=lambda *_: None):
    conn = store.open_db(root, "crypto")
    try:
        syms = [r[0] for r in conn.execute("SELECT DISTINCT symbol FROM bars").fetchall()]
    finally:
        conn.close()
    if not syms:
        return 0
    tasks = []
    for sym in syms:
        for _, url in _recent_daily_urls(sym, days=days):
            tasks.append((sym, url))
    total = 0
    conn = store.open_db(root, "crypto")
    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            for (sym, url), res in zip(tasks, pool.map(lambda t: _get(t[1], with_status=True), tasks)):
                status, raw = res
                rows = parse_month_zip(raw, sym) if (status == 200 and raw) else []
                if rows:
                    store.insert_bars(conn, rows)
                    total += len(rows)
                elif status != 200:
                    log(f"incremental crypto zip failed status={status} url={url}")
    finally:
        conn.close()
    log(f"incremental crypto symbols={len(syms)} bars_seen={total}")
    return total


def _make_logger(log_path):
    def log(msg):
        line = f"{datetime.now().strftime('%Y-%m-%d %H:%M:%S')} {msg}\n"
        if log_path:
            with open(log_path, "a", encoding="utf-8") as fh:
                fh.write(line)
        else:
            sys.stdout.write(line)
            sys.stdout.flush()
    return log


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=str(store.default_dir()), help="history_1m directory")
    ap.add_argument("--mode", choices=["crypto", "futures", "gm-futures", "all"], default="all")
    ap.add_argument("--days", type=int, default=176)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--max-symbols", type=int)
    ap.add_argument("--months", type=int, default=24)
    ap.add_argument("--all-history", action="store_true")
    ap.add_argument("--phase1", action="store_true")
    ap.add_argument("--loop-futures", action="store_true")
    ap.add_argument("--log")
    args = ap.parse_args()
    log = _make_logger(args.log)
    if args.mode == "gm-futures":
        if __package__:
            from . import gm_download
        else:
            import gm_download
        gm_download.download_gm_futures(Path(args.root), days=args.days, workers=args.workers, log=log)
    if args.mode in ("futures", "all"):
        ok, new_rows = fetch_futures_once(args.root, log=lambda m: None)
        log(f"futures round done ok_symbols={ok} new_bars={new_rows}")
        if args.loop_futures:
            while True:
                time.sleep(60)
                ok, new_rows = fetch_futures_once(args.root, log=lambda m: None)
                log(f"futures loop ok_symbols={ok} new_bars={new_rows}")
    if args.mode in ("crypto", "all"):
        if args.phase1:
            run_phase1(args.root, log=log)
        else:
            download_crypto(args.root, months=args.months, all_history=args.all_history, max_symbols=args.max_symbols, log=log)


if __name__ == "__main__":
    main()
