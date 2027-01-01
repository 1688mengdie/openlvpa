import json
import logging
import re
import sqlite3
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time as dtime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd
from utils.httpx_client import get_httpx_client

FUT_EXCHANGES = {"SHFE", "DCE", "CZCE", "CFFEX", "GFEX", "INE"}
STOCK_EXCHANGES = {"SH", "SZ", "BJ"}
CRYPTO_EXCHANGES = frozenset({"CRYPTO", "BINANCE"})


def is_crypto_exchange(exchange):
    return str(exchange or "").strip().upper() in CRYPTO_EXCHANGES

FUT_PRODUCT_EXCHANGE = {
    "RB": "SHFE", "HC": "SHFE", "CU": "SHFE", "AL": "SHFE", "ZN": "SHFE",
    "PB": "SHFE", "NI": "SHFE", "SN": "SHFE", "AU": "SHFE", "AG": "SHFE",
    "RU": "SHFE", "FU": "SHFE", "BU": "SHFE", "SP": "SHFE", "SS": "SHFE",
    "WR": "SHFE", "BR": "SHFE", "AO": "SHFE", "AD": "SHFE", "OP": "SHFE",
    "I": "DCE", "J": "DCE", "JM": "DCE", "M": "DCE", "Y": "DCE",
    "P": "DCE", "C": "DCE", "A": "DCE", "B": "DCE", "CS": "DCE",
    "JD": "DCE", "LH": "DCE", "EG": "DCE", "EB": "DCE", "PG": "DCE",
    "L": "DCE", "V": "DCE", "PP": "DCE", "LG": "DCE", "RR": "DCE", "FB": "DCE", "BB": "DCE",
    "CF": "CZCE", "SR": "CZCE", "TA": "CZCE", "MA": "CZCE", "OI": "CZCE",
    "FG": "CZCE", "RM": "CZCE", "ZC": "CZCE", "AP": "CZCE", "CJ": "CZCE",
    "UR": "CZCE", "SA": "CZCE", "PF": "CZCE", "PK": "CZCE", "SF": "CZCE",
    "SM": "CZCE", "CY": "CZCE", "SH": "CZCE", "PX": "CZCE",
    "JR": "CZCE", "LR": "CZCE", "PM": "CZCE", "RI": "CZCE", "RS": "CZCE", "WH": "CZCE",
    "PR": "CZCE", "PL": "CZCE",
    "IF": "CFFEX", "IH": "CFFEX", "IC": "CFFEX", "IM": "CFFEX",
    "T": "CFFEX", "TF": "CFFEX", "TS": "CFFEX", "TL": "CFFEX",
    "LC": "GFEX", "SI": "GFEX", "PS": "GFEX",
    "SC": "INE", "LU": "INE", "NR": "INE", "BC": "INE", "EC": "INE",
}

INDICES = [
    ("000001", "SH", "上证指数", "sh000001"),
    ("000300", "SH", "沪深300", "sh000300"),
    ("000016", "SH", "上证50", "sh000016"),
    ("000905", "SH", "中证500", "sh000905"),
    ("000852", "SH", "中证1000", "sh000852"),
    ("399001", "SZ", "深证成指", "sz399001"),
    ("399006", "SZ", "创业板指", "sz399006"),
    ("399005", "SZ", "中小板指", "sz399005"),
]

EXTRA_ETFS = [
    ("510300", "SH"), ("510500", "SH"), ("510050", "SH"), ("510180", "SH"),
    ("159915", "SZ"), ("159919", "SZ"), ("159920", "SZ"), ("588000", "SH"),
    ("512100", "SH"), ("512880", "SH"), ("515030", "SH"), ("518880", "SH"),
]

TIMEFRAME_MAP = {
    "1m": "1m", "2m": "2m", "3m": "3m", "5m": "5m", "10m": "10m",
    "15m": "15m", "20m": "20m", "30m": "30m", "1h": "1h", "2h": "2h",
    "D": "D", "W": "W", "M": "M",
}

BASE_INTERVALS = {
    "2m": ("1m", 120), "3m": ("1m", 180), "10m": ("1m", 600),
    "20m": ("1m", 1200), "2h": ("1h", 7200),
}

EM_KLT = {"D": 101, "W": 102, "M": 103, "1m": 1, "5m": 5, "15m": 15, "30m": 30, "1h": 60}
TX_PERIOD = {"D": ("day", "qfqday"), "W": ("week", "qfqweek"), "M": ("month", "qfqmonth")}
SINA_FUT_TYPE = {"1m": 1, "5m": 5, "15m": 15, "30m": 30, "1h": 60}

TZ_SH = ZoneInfo("Asia/Shanghai")
COLUMNS = ["timestamp", "open", "high", "low", "close", "volume", "oi"]
logger = logging.getLogger(__name__)
DEFAULT_DB_NAME = "cnhistory_klines.db"
_WRITE_LOCK = threading.Lock()


def _db_path(db_name=DEFAULT_DB_NAME):
    return Path(__file__).resolve().parents[2] / "db" / db_name


def _db_conn(db_name=DEFAULT_DB_NAME):
    db_path = _db_path(db_name)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=15)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=15000")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS klines ("
        "symbol TEXT NOT NULL, exchange TEXT NOT NULL, interval TEXT NOT NULL, "
        "ts INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, "
        "close REAL NOT NULL, volume REAL NOT NULL, oi REAL, "
        "PRIMARY KEY (symbol, exchange, interval, ts))"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS ranges ("
        "symbol TEXT NOT NULL, exchange TEXT NOT NULL, interval TEXT NOT NULL, "
        "start_ts INTEGER NOT NULL, end_ts INTEGER NOT NULL, "
        "PRIMARY KEY (symbol, exchange, interval, start_ts, end_ts))"
    )
    conn.commit()
    return conn


def normalize_stock_symbol(symbol):
    s = str(symbol).strip()
    low = s.lower()
    if low.startswith(("sh", "sz", "bj")):
        code = low[2:]
        ex = "SH" if low.startswith("sh") else "SZ" if low.startswith("sz") else "BJ"
        return code, ex
    code = s.split(".")[-1] if "." in s else s
    if code.startswith(("60", "68", "90", "51", "56", "58", "11")):
        ex = "SH"
    elif code.startswith(("43", "83", "87", "88", "92")):
        ex = "BJ"
    else:
        ex = "SZ"
    return code, ex


def tx_code(symbol, exchange):
    s = str(symbol).strip().lower()
    if s.startswith(("sh", "sz", "bj")):
        return s
    ex = exchange.upper()
    prefix = "sh" if ex == "SH" else "bj" if ex == "BJ" else "sz"
    return prefix + str(symbol).strip()


def eastmoney_secid(symbol, exchange):
    code, ex0 = normalize_stock_symbol(symbol)
    ex = exchange.upper() if exchange else ex0
    return f"{'1' if ex == 'SH' else '0'}.{code}"


def _to_ts(dt_str, is_day):
    s = str(dt_str).strip()
    if is_day:
        dt = datetime.strptime(s[:10], "%Y-%m-%d")
    elif len(s) >= 19 and s[10] == " ":
        dt = datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S")
    else:
        dt = datetime.strptime(s[:16], "%Y-%m-%d %H:%M")
    return int(dt.replace(tzinfo=TZ_SH).timestamp())


def _parse_window(value, end=False):
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, date):
        dt = datetime.combine(value, dtime(23, 59, 59) if end else dtime.min)
    else:
        s = str(value).strip()
        dt = datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S" if len(s) > 10 else "%Y-%m-%d")
        if end and len(s) <= 10:
            dt = datetime.combine(dt.date(), dtime(23, 59, 59))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=TZ_SH)
    return int(dt.timestamp())


def _merge_ranges(conn, symbol, exchange, interval, start_ts, end_ts):
    rows = conn.execute(
        "SELECT start_ts, end_ts FROM ranges WHERE symbol=? AND exchange=? AND interval=? ORDER BY start_ts",
        (symbol, exchange, interval),
    ).fetchall()
    merged = []
    for s, e in rows + [(start_ts, end_ts)]:
        if merged and s <= merged[-1][1] + 1:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    conn.execute("DELETE FROM ranges WHERE symbol=? AND exchange=? AND interval=?", (symbol, exchange, interval))
    conn.executemany(
        "INSERT INTO ranges (symbol, exchange, interval, start_ts, end_ts) VALUES (?,?,?,?,?)",
        [(symbol, exchange, interval, s, e) for s, e in merged],
    )
    conn.commit()


def _is_covered(conn, symbol, exchange, interval, start_ts, end_ts):
    rows = conn.execute(
        "SELECT start_ts, end_ts FROM ranges WHERE symbol=? AND exchange=? AND interval=? ORDER BY start_ts",
        (symbol, exchange, interval),
    ).fetchall()
    cur = start_ts
    for s, e in rows:
        if e < cur:
            continue
        if s > cur:
            return False
        cur = max(cur, e + 1)
        if cur > end_ts:
            return True
    return cur > end_ts


def _fetch_em_klines(symbol, exchange, interval, start_ts, end_date_str):
    if interval not in EM_KLT:
        return []
    klt = EM_KLT[interval]
    secid = eastmoney_secid(symbol, exchange)
    params = {
        "secid": secid, "klt": klt, "fqt": 1,
        "fields1": "f1,f2,f3,f4,f5,f6",
        "fields2": "f51,f52,f53,f54,f55,f56",
    }
    if interval in ("D", "W", "M"):
        params["beg"] = datetime.fromtimestamp(start_ts, TZ_SH).strftime("%Y%m%d")
        params["end"] = end_date_str.replace("-", "")
        params["lmt"] = 1000000
    else:
        params.update({"beg": 0, "end": 20500101, "lmt": 10000})
    r = get_httpx_client().get(
        "https://push2his.eastmoney.com/api/qt/stock/kline/get",
        params=params, headers={"User-Agent": "Mozilla/5.0", "Referer": "https://quote.eastmoney.com/"}, timeout=15,
    )
    r.raise_for_status()
    payload = r.json().get("data") or {}
    rows = []
    is_day = interval in ("D", "W", "M")
    for line in payload.get("klines") or []:
        parts = line.split(",")
        rows.append((_to_ts(parts[0], is_day), float(parts[1]), float(parts[3]), float(parts[4]), float(parts[2]), float(parts[5]) * 100, None))
    return rows


def _fetch_tx_day(symbol, exchange, interval, start_ts, end_date_str):
    code = tx_code(symbol, exchange)
    period, key = TX_PERIOD[interval]
    beg = datetime.fromtimestamp(start_ts, TZ_SH).strftime("%Y-%m-%d")
    rows = {}
    cursor_end = end_date_str
    for _ in range(12):
        r = get_httpx_client().get(
            "https://ifzq.gtimg.cn/appstock/app/fqkline/get",
            params={"param": f"{code},{period},{beg},{cursor_end},640,qfq"},
            headers={"Referer": "https://qt.gtimg.cn/"}, timeout=12,
        )
        r.raise_for_status()
        node = (r.json().get("data") or {}).get(code) or {}
        arr = node.get(key) or node.get(period) or []
        if not arr:
            break
        oldest = None
        for item in arr:
            ts = _to_ts(item[0], True)
            oldest = ts if oldest is None else min(oldest, ts)
            rows[ts] = (ts, float(item[1]), float(item[3]), float(item[4]), float(item[2]), float(item[5]) * 100, None)
        if len(arr) < 640 or (oldest and oldest <= start_ts):
            break
        oldest_str = datetime.fromtimestamp(oldest, TZ_SH).strftime("%Y-%m-%d")
        if oldest_str <= beg:
            break
        cursor_end = datetime.fromtimestamp(oldest - 86400, TZ_SH).strftime("%Y-%m-%d")
        time.sleep(0.15)
    return [rows[k] for k in sorted(rows)]


def _fetch_tx_min(symbol, exchange, interval):
    code = tx_code(symbol, exchange)
    periods = {"1m": "m1", "5m": "m5", "15m": "m15", "30m": "m30", "1h": "m60"}
    if interval not in periods:
        raise ValueError(f"Unsupported Tencent minute interval: {interval}")
    m_period = periods[interval]
    r = get_httpx_client().get(
        "https://ifzq.gtimg.cn/appstock/app/kline/mkline",
        params={"param": f"{code},{m_period},,320"},
        headers={"Referer": "https://qt.gtimg.cn/"}, timeout=12,
    )
    r.raise_for_status()
    arr = ((r.json().get("data") or {}).get(code) or {}).get(m_period) or []
    rows = []
    for item in arr:
        ts = int(datetime.strptime(item[0], "%Y%m%d%H%M").replace(tzinfo=TZ_SH).timestamp())
        rows.append((ts, float(item[1]), float(item[3]), float(item[4]), float(item[2]), float(item[5]) * 100, None))
    return rows


def _fetch_sina_fut(symbol, interval, start_ts):
    sym = _sina_fut_query(symbol)
    is_day = interval in ("D", "W", "M")
    headers = {"Referer": "https://finance.sina.com.cn", "User-Agent": "Mozilla/5.0"}
    all_rows = {}
    if not is_day:
        ftype = SINA_FUT_TYPE.get(interval)
        if not ftype:
            return []
        url = f"https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_dev=/InnerFuturesNewService.getFewMinLine?symbol={sym}&type={ftype}"
        r = get_httpx_client().get(url, headers=headers, timeout=15)
        r.raise_for_status()
        m = re.search(r"=\((.*)\);?\s*$", r.text, re.S)
        arr = json.loads(m.group(1)) if m else None
        for item in arr or []:
            ts = _to_ts(item["d"], False)
            all_rows[ts] = (ts, float(item["o"]), float(item["h"]), float(item["l"]), float(item["c"]), float(item["v"]), _opt_float(item.get("p")))
        return [all_rows[k] for k in sorted(all_rows)]
    end_param = ""
    for _ in range(8):
        url = f"https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_dev=/InnerFuturesNewService.getDailyKLine?symbol={sym}{end_param}"
        r = get_httpx_client().get(url, headers=headers, timeout=15)
        r.raise_for_status()
        m = re.search(r"=\((.*)\);?\s*$", r.text, re.S)
        arr = json.loads(m.group(1)) if m else None
        if not arr:
            break
        for item in arr:
            ts = _to_ts(item["d"], True)
            all_rows[ts] = (ts, float(item["o"]), float(item["h"]), float(item["l"]), float(item["c"]), float(item["v"]), _opt_float(item.get("p")))
        oldest = min(_to_ts(x["d"], True) for x in arr)
        if oldest <= start_ts or len(arr) < 2000:
            break
        end_param = "&end=" + datetime.fromtimestamp(oldest - 86400, TZ_SH).strftime("%Y-%m-%d")
        time.sleep(0.15)
    rows = sorted(all_rows.values(), key=lambda x: x[0])
    if interval == "D":
        return rows
    df = pd.DataFrame(rows, columns=["ts", "open", "high", "low", "close", "volume", "oi"])
    if df.empty:
        return []
    df["dt"] = pd.to_datetime(df["ts"], unit="s", utc=True).dt.tz_convert("Asia/Shanghai")
    rule = "W-FRI" if interval == "W" else "ME"
    grouped = df.set_index("dt").resample(rule, label="left", closed="left").agg(
        {"ts": "first", "open": "first", "high": "max", "low": "min", "close": "last", "volume": "sum", "oi": "last"}
    ).dropna(subset=["open"])
    return [(int(r.ts), float(r.open), float(r.high), float(r.low), float(r.close), float(r.volume), float(r.oi) if pd.notna(r.oi) else None) for r in grouped.itertuples()]


def periods_cn():
    return ("1m", "5m", "15m", "30m", "1h")


def fetch_klines_upstream(symbol, exchange, interval, start_ts, end_ts):
    if is_crypto_exchange(exchange):
        raise ValueError("CRYPTO history must use crypto 1m path")
    exchange = exchange.upper()
    if interval in ("D", "W", "M"):
        end_str = datetime.fromtimestamp(end_ts, TZ_SH).strftime("%Y-%m-%d")
        if exchange in FUT_EXCHANGES:
            return _fetch_sina_fut(symbol, interval, start_ts)
        rows = []
        em_err = None
        try:
            rows = _fetch_em_klines(symbol, exchange, interval, start_ts, end_str)
        except Exception as exc:
            em_err = exc
        if not rows:
            rows = _fetch_tx_day(symbol, exchange, interval, start_ts, end_str)
            if not rows and em_err is not None:
                raise em_err
        return rows
    if exchange in FUT_EXCHANGES:
        if interval not in SINA_FUT_TYPE:
            raise ValueError(f"Unsupported Sina futures minute interval: {interval}")
        return _fetch_sina_fut(symbol, interval, start_ts)
    if interval not in EM_KLT and interval not in periods_cn():
        raise ValueError(f"Unsupported stock minute interval: {interval}")
    rows = []
    em_err = None
    try:
        rows = _fetch_em_klines(symbol, exchange, interval, start_ts, "")
    except Exception as exc:
        em_err = exc
    if not rows:
        rows = _fetch_tx_min(symbol, exchange, interval)
        if not rows and em_err is not None:
            raise em_err
    return rows


def _aggregate(rows, bucket_sec):
    buckets = {}
    for ts, o, h, l, c, v, oi in rows:
        b = ts - ts % bucket_sec
        if b not in buckets:
            buckets[b] = [b, o, h, l, c, v, oi]
        else:
            row = buckets[b]
            row[2] = max(row[2], h)
            row[3] = min(row[3], l)
            row[4] = c
            row[5] += v
            row[6] = oi
    return [tuple(buckets[k]) for k in sorted(buckets)]


def _sina_fut_query(symbol):
    code = str(symbol).strip().upper()
    m = re.fullmatch(r"([A-Z]+)(\d)(\d{2})", code)
    if m:
        year_tens = str(date.today().year % 100 // 10)
        return m.group(1) + year_tens + m.group(2) + m.group(3)
    return code


def normalize_fut_oa_symbol(symbol, exchange):
    m = re.fullmatch(r"([A-Za-z]+)(\d{3,4})", str(symbol).strip())
    if not m:
        return str(symbol).strip()
    prod, digits = m.group(1), m.group(2)
    ex = str(exchange).strip().upper()
    if ex == "CZCE":
        return prod.upper() + (digits[-3:] if len(digits) == 4 else digits)
    return (prod.upper() if ex == "CFFEX" else prod.lower()) + digits


def get_cached_history(symbol, exchange, interval, start_date, end_date, db_name=DEFAULT_DB_NAME):
    if is_crypto_exchange(exchange):
        raise ValueError("CRYPTO history must use crypto 1m path")
    exchange = exchange.upper()
    raw_symbol = str(symbol).strip()
    if exchange in STOCK_EXCHANGES:
        symbol = normalize_stock_symbol(raw_symbol)[0]
    elif exchange in FUT_EXCHANGES:
        symbol = normalize_fut_oa_symbol(raw_symbol, exchange)
    else:
        symbol = raw_symbol
    start_ts = _parse_window(start_date)
    end_ts = _parse_window(end_date, end=True)
    if interval in BASE_INTERVALS:
        base, bucket = BASE_INTERVALS[interval]
        base_df = get_cached_history(symbol, exchange, base, start_date, end_date, db_name=db_name)
        rows = [tuple(r) for r in base_df.itertuples(index=False, name=None)] if not base_df.empty else []
        agg = [r for r in _aggregate(rows, bucket) if start_ts <= r[0] <= end_ts]
        df = pd.DataFrame(agg, columns=COLUMNS)
        df["oi"] = pd.Series([None if pd.isna(v) else v for v in df["oi"]], index=df.index, dtype=object)
        return df
    if interval not in TIMEFRAME_MAP:
        raise ValueError(f"Unsupported cnhistory interval: {interval}")
    bar_sec = {
        "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600,
        "D": 86400, "W": 604800, "M": 2592000,
    }.get(interval, 60)
    fresh_tail = end_ts >= int(time.time()) - bar_sec
    with _WRITE_LOCK:
        with _db_conn(db_name) as conn:
            if (not _is_covered(conn, symbol, exchange, interval, start_ts, end_ts)) or fresh_tail:
                fetched = fetch_klines_upstream(symbol, exchange, interval, start_ts, end_ts)
                if fetched:
                    rows_in = sorted({r[0]: r for r in fetched}.values(), key=lambda r: r[0])
                    conn.executemany(
                        "INSERT OR REPLACE INTO klines (symbol, exchange, interval, ts, open, high, low, close, volume, oi) VALUES (?,?,?,?,?,?,?,?,?,?)",
                        [(symbol, exchange, interval, *r) for r in rows_in],
                    )
                    r_end = min(end_ts, rows_in[-1][0] + bar_sec - 1)
                    _merge_ranges(conn, symbol, exchange, interval, max(start_ts, rows_in[0][0]), r_end)
            rows = conn.execute(
                "SELECT ts, open, high, low, close, volume, oi FROM klines WHERE symbol=? AND exchange=? AND interval=? AND ts>=? AND ts<=? ORDER BY ts ASC",
                (symbol, exchange, interval, start_ts, end_ts),
            ).fetchall()
    df = pd.DataFrame(rows, columns=COLUMNS)
    if df.empty:
        return pd.DataFrame(columns=COLUMNS)
    df["timestamp"] = df["timestamp"].astype("int64")
    df["oi"] = pd.Series([None if pd.isna(v) else v for v in df["oi"]], index=df.index, dtype=object)
    return df[COLUMNS]


def _float(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def _opt_float(v):
    try:
        if v is None or v == "" or pd.isna(v):
            return None
        f = float(v)
        return f if f == f else None
    except (TypeError, ValueError):
        return None


def fetch_snapshots(pairs):
    result = {}
    stock_pairs = [(s, e) for s, e in pairs if e.upper() in STOCK_EXCHANGES]
    fut_pairs = [(s, e) for s, e in pairs if e.upper() in FUT_EXCHANGES]
    crypto_pairs = [(s, e) for s, e in pairs if e.upper() in CRYPTO_EXCHANGES]
    headers = {"Referer": "https://qt.gtimg.cn/", "User-Agent": "Mozilla/5.0"}
    for i in range(0, len(stock_pairs), 50):
        batch = stock_pairs[i:i + 50]
        codes = [tx_code(s, e) for s, e in batch]
        r = get_httpx_client().get("https://qt.gtimg.cn/q=" + ",".join(codes), headers=headers, timeout=10)
        r.raise_for_status()
        for line in r.content.decode("gbk", errors="replace").splitlines():
            if '="' not in line:
                continue
            left, right = line.split('="', 1)
            tcode = left.split("v_")[-1].strip()
            body = right.rsplit('"', 1)[0]
            f = body.split("~")
            if len(f) < 35 or not f[3]:
                continue
            def _book_side(p_idx, q_idx):
                out = []
                for k in range(5):
                    px, qv = _opt_float(f[p_idx + 2 * k]), _opt_float(f[q_idx + 2 * k])
                    if px and px > 0:
                        out.append({"price": px, "quantity": int(qv) if qv is not None else 0})
                return out
            bids = _book_side(9, 10)
            asks = _book_side(19, 20)
            vol_sh = _opt_float(f[6])
            item = {
                "open": _opt_float(f[5]), "high": _opt_float(f[33]), "low": _opt_float(f[34]),
                "ltp": _opt_float(f[3]), "prev_close": _opt_float(f[4]), "volume": (vol_sh * 100) if vol_sh is not None else None,
                "oi": None, "bid": (bids[0]["price"] if bids else None), "ask": (asks[0]["price"] if asks else None),
                "bids": bids, "asks": asks,
                "upper_circuit": _opt_float(f[47]) if len(f) > 48 else None,
                "lower_circuit": _opt_float(f[48]) if len(f) > 48 else None,
            }
            raw_code = f[2]
            for s, e in batch:
                sc, _ = normalize_stock_symbol(s)
                if sc == raw_code or tx_code(s, e) == tcode:
                    result[(s, e.upper())] = item
    if fut_pairs:
        headers_s = {"Referer": "https://finance.sina.com.cn", "User-Agent": "Mozilla/5.0"}
        codes = ["nf_" + _sina_fut_query(s) for s, _ in fut_pairs]
        r = get_httpx_client().get("https://hq.sinajs.cn/list=" + ",".join(codes), headers=headers_s, timeout=10)
        r.raise_for_status()
        lines = r.content.decode("gbk", errors="replace").splitlines()
        by_sym = {}
        for line in lines:
            if '="' not in line:
                continue
            left, right = line.split('="', 1)
            scode = left.split("hq_str_nf_")[-1].strip()
            body = right.rsplit('"', 1)[0]
            f = body.split(",") if body else []
            if len(f) < 18:
                continue
            cffex = len(f) >= 50 and f[0][:1].isdigit()
            if cffex:
                op, hi, lo, ltp, vol, prev, oi = f[0], f[1], f[2], f[3], f[4], f[13], f[15]
                b0, a0 = 16, 26
            else:
                op, hi, lo, ltp, prev, bid, ask, oi, vol = f[2], f[3], f[4], f[8], f[5], f[6], f[7], f[13], f[14]
                b0, a0 = 28, 36
            bids, asks = [], []
            for k in range(4):
                bp, bq = _opt_float(f[b0 + 2 * k]), _opt_float(f[b0 + 2 * k + 1])
                ap, aq = _opt_float(f[a0 + 2 * k]), _opt_float(f[a0 + 2 * k + 1])
                if bp and bp > 0:
                    bids.append({"price": bp, "quantity": bq if bq is not None else 0})
                if ap and ap > 0:
                    asks.append({"price": ap, "quantity": aq if aq is not None else 0})
            bid_fb, ask_fb = _opt_float(bid if not cffex else None), _opt_float(ask if not cffex else None)
            by_sym[scode] = {
                "open": _opt_float(op), "high": _opt_float(hi), "low": _opt_float(lo),
                "ltp": _opt_float(ltp), "prev_close": _opt_float(prev), "volume": _opt_float(vol),
                "oi": _opt_float(oi),
                "bid": bids[0]["price"] if bids else (bid_fb if bid_fb and bid_fb > 0 else None),
                "ask": asks[0]["price"] if asks else (ask_fb if ask_fb and ask_fb > 0 else None),
                "bids": bids, "asks": asks, "upper_circuit": None, "lower_circuit": None,
            }
        for s, e in fut_pairs:
            item = by_sym.get(_sina_fut_query(s))
            if item:
                result[(s, e.upper())] = item
    if crypto_pairs:
        from broker._shared.binance_um import fapi_get as _fapi_get
        try:
            tickers = _fapi_get("/fapi/v1/ticker/24hr")
        except Exception:
            tickers = []
        tmap = {t.get("symbol"): t for t in (tickers or []) if isinstance(t, dict)}
        for s, e in crypto_pairs:
            from broker._shared.contract_store import native_perp_symbol
            sym = native_perp_symbol(s)
            try:
                t = tmap.get(sym) or _fapi_get("/fapi/v1/ticker/24hr", {"symbol": sym})
                oi_val = None
                try:
                    oi_r = _fapi_get("/fapi/v1/openInterest", {"symbol": sym})
                    if oi_r and oi_r.get("openInterest") is not None:
                        oi_val = float(oi_r["openInterest"])
                except Exception:
                    oi_val = None
                book = _fapi_get("/fapi/v1/depth", {"symbol": sym, "limit": 5})
                bids = [{"price": float(b[0]), "quantity": float(b[1])} for b in (book.get("bids") or [])]
                asks = [{"price": float(a[0]), "quantity": float(a[1])} for a in (book.get("asks") or [])]
                if not bids or not asks:
                    continue
                result[(s, e.upper())] = {
                    "open": _opt_float(t.get("openPrice")), "high": _opt_float(t.get("highPrice")),
                    "low": _opt_float(t.get("lowPrice")), "ltp": _opt_float(t.get("lastPrice")),
                    "prev_close": _opt_float(t.get("prevClosePrice")), "volume": _opt_float(t.get("volume")),
                    "oi": oi_val, "bid": bids[0]["price"], "ask": asks[0]["price"],
                    "bids": bids, "asks": asks, "upper_circuit": None, "lower_circuit": None,
                }
            except Exception as exc:
                logger.warning("crypto snapshot failed for %s: %s", sym, exc)
    return result


def fetch_cn_future_months():
    today = date.today()
    months = []
    y, m = today.year, today.month
    for _ in range(20):
        months.append(f"{y % 100:02d}{m:02d}")
        m += 1
        if m > 12:
            y += 1
            m = 1
    lookup = {}
    all_codes = []
    for prod, ex in FUT_PRODUCT_EXCHANGE.items():
        for ym in months:
            oa_sym = normalize_fut_oa_symbol(prod + ym, ex)
            sina_code = _sina_fut_query(oa_sym)
            lookup[sina_code] = (oa_sym, ex)
            if sina_code not in all_codes:
                all_codes.append(sina_code)
    headers = {"Referer": "https://finance.sina.com.cn", "User-Agent": "Mozilla/5.0"}
    found = []
    lock = threading.Lock()
    errors = []

    def probe(chunk):
        try:
            r = get_httpx_client().get(
                "https://hq.sinajs.cn/list=" + ",".join(f"nf_{c}" for c in chunk),
                headers=headers, timeout=10,
            )
            r.raise_for_status()
        except Exception as exc:
            errors.append(exc)
            return
        text = r.content.decode("gbk", errors="replace")
        rows = []
        for line in text.splitlines():
            if '="' not in line or not line.startswith("var hq_str_nf_"):
                continue
            left, right = line.split('="', 1)
            scode = left.split("hq_str_nf_")[-1].strip()
            body = right.rsplit('"', 1)[0]
            if not body.strip() or scode not in lookup:
                continue
            f = body.split(",")
            if len(f) < 18 or not f[8]:
                continue
            oa_sym, ex = lookup[scode]
            rows.append((oa_sym, ex, f[0].strip() or oa_sym))
        with lock:
            found.extend(rows)

    chunks = [all_codes[i:i + 60] for i in range(0, len(all_codes), 60)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(probe, chunks))
    if not found and errors:
        raise RuntimeError(f"Sina futures month contract quote probe failed: {errors[0]}")
    return found

def _parse_lotsize_text(text):
    s = str(text or "")
    if not s or "面值" in s:
        return None
    m = re.search(r"(\d+(?:\.\d+)?)", s)
    if not m:
        return None
    val = float(m.group(1))
    return val if val > 0 else None


def fetch_fut_product_multipliers():
    from concurrent.futures import as_completed
    prods = sorted(FUT_PRODUCT_EXCHANGE)
    out = {p: None for p in prods}
    headers = {"User-Agent": "Mozilla/5.0", "Referer": "https://finance.sina.com.cn"}
    pat = re.compile(r"<t[hd][^>]*>(.*?)</t[hd]>\s*<td[^>]*>(.*?)</td>", re.S)

    def fetch_one(prod):
        try:
            r = get_httpx_client().get(f"https://finance.sina.com.cn/futures/quotes/{prod}0.shtml", headers=headers, timeout=8)
            r.raise_for_status()
            text = r.content.decode("gb18030", errors="replace")
            kv = {}
            for k, v in pat.findall(text):
                key = re.sub(r"<[^>]+>", "", k).strip()
                val = re.sub(r"<[^>]+>", "", v).strip()
                kv[key] = val
            return prod, _parse_lotsize_text(kv.get("交易单位"))
        except Exception as exc:
            logger.warning("Futures multiplier lookup failed for %s: %s", prod, exc)
            return prod, None

    with ThreadPoolExecutor(max_workers=8) as pool:
        for fut in as_completed([pool.submit(fetch_one, p) for p in prods]):
            prod, val = fut.result()
            out[prod] = val
    return out


def _fmt_expiry_yyyymmdd(raw):
    s = re.sub(r"\D", "", str(raw or ""))
    if len(s) != 8:
        return None
    try:
        dt = datetime.strptime(s, "%Y%m%d").date()
    except ValueError:
        return None
    return dt.strftime("%d-%b-%y").upper()


def _past_dates(max_days=7):
    today = datetime.now().date()
    return [(today - timedelta(days=i)).strftime("%Y%m%d") for i in range(max_days)]


def fetch_fut_expiry_map():
    out = {}
    headers = {"User-Agent": "Mozilla/5.0"}

    def collect_shfe_like(ex, base_url):
        for d in _past_dates(5):
            try:
                r = get_httpx_client().get(f"{base_url}/data/busiparamdata/future/ContractBaseInfo{d}.dat", headers=headers, timeout=8)
                if r.status_code == 404:
                    continue
                r.raise_for_status()
                items = r.json().get("o_curinstrument") or r.json().get("data") or []
                if not items:
                    continue
                for it in items:
                    inst = str(it.get("INSTRUMENTID") or it.get("instrumentid") or "").strip()
                    exp = _fmt_expiry_yyyymmdd(it.get("EXPIREDATE") or it.get("expiredate"))
                    if inst and exp:
                        try:
                            key = normalize_fut_oa_symbol(inst, ex).upper()
                        except Exception:
                            key = inst.upper()
                        out[key] = exp
                if items:
                    return
            except Exception as exc:
                logger.warning("%s expiry source %s failed: %s", ex, d, exc)

    collect_shfe_like("SHFE", "https://www.shfe.com.cn")
    collect_shfe_like("INE", "https://www.ine.cn")

    try:
        s = get_httpx_client()
        s.get("http://www.gfex.com.cn/gfex/hyxx/ywcs.shtml", headers=headers, timeout=8)
        r = s.post(
            "http://www.gfex.com.cn/u/interfacesWebTtQueryContractInfo/loadList",
            params={"variety": "", "trade_type": "0"}, headers=headers, timeout=8,
        )
        r.raise_for_status()
        for it in r.json().get("data") or []:
            inst = str(it.get("contractId") or "").strip()
            exp = _fmt_expiry_yyyymmdd(it.get("endTradeDate"))
            if inst and exp:
                out[normalize_fut_oa_symbol(inst, "GFEX").upper()] = exp
    except Exception as exc:
        logger.warning("GFEX expiry source failed: %s", exc)

    for d in _past_dates(5):
        try:
            from xml.etree import ElementTree
            r = get_httpx_client().get(f"http://www.cffex.com.cn/sj/jycs/{d[:6]}/{d[6:]}/index.xml", headers=headers, timeout=8)
            if r.status_code == 404:
                continue
            r.raise_for_status()
            root = ElementTree.fromstring(r.content)
            found = 0
            for row in root.iter("data"):
                inst = None
                exp = None
                for ch in row:
                    tag = ch.tag.split("}")[-1].upper()
                    if tag == "INSTRUMENT_ID":
                        inst = (ch.text or "").strip()
                    elif tag == "END_TRADING_DAY":
                        exp = _fmt_expiry_yyyymmdd(ch.text)
                if inst and exp:
                    out[normalize_fut_oa_symbol(inst, "CFFEX").upper()] = exp
                    found += 1
            if found:
                break
        except Exception as exc:
            logger.warning("CFFEX expiry source %s failed: %s", d, exc)
    return out
