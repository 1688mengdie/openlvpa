import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path

from . import cn_delta, download, read, store
from .store import default_dir

_SH = download.LOCAL_TZ
NOTE_CRYPTO = "buy/sell from Binance taker_buy_volume; delta = 2*buy - volume"
NOTE_FUT = "source has no taker buy volume; delta unavailable (never estimated)"
NOTE_EST = "buy/sell estimated by quote-price rule on TqSdk ticks (not exchange taker)"


def _parse_dt(value, is_end=False):
    if value is None or str(value).strip() == "":
        return None
    s = str(value).strip()
    if re.fullmatch(r"\d+(\.\d+)?", s):
        v = float(s)
        return int(v if v > 10 ** 11 else v * 1000)
    s2 = s.replace("T", " ").replace("Z", "").strip()
    fmt, n = ("%Y-%m-%d %H:%M:%S", 19) if len(s2) >= 19 else ("%Y-%m-%d %H:%M", 16) if len(s2) >= 16 else ("%Y-%m-%d", 10)
    dt = datetime.strptime(s2[:n], fmt)
    if is_end and n == 10:
        dt = dt.replace(hour=23, minute=59, second=59)
    return int(dt.replace(tzinfo=_SH).timestamp() * 1000)


def query_orderflow(root, symbol, exchange=None, interval="1m", start=None, end=None, limit=5000):
    end_ms = _parse_dt(end, is_end=True) or int(time.time() * 1000)
    start_ms = _parse_dt(start)
    lim = min(max(int(limit or 5000), 1), 50_000)
    interval = (interval or "1m").strip().lower()
    if interval not in read.BUCKET_MS:
        return None, f"unsupported interval: {interval}"
    base = Path(root) if root is not None else default_dir()
    for kind in ("cn_futures", "crypto"):
        rows, ex_used = read.query_bars(base / f"{kind}_1m.db", symbol, exchange, start_ms, end_ms, interval, lim)
        if not rows:
            continue
        if kind == "cn_futures" or not cn_delta.is_futures_request(symbol, exchange):
            has_tb = any(r[6] is not None for r in rows)
            if not has_tb and kind == "cn_futures":
                cn_delta.ensure_backfill(symbol, ex_used or exchange, timeout=8.0, root=base)
            bars, cvd, sources = [], 0.0, set()
            est_map = {} if has_tb else cn_delta.read_buckets(symbol, ex_used or exchange, start_ms, end_ms, interval, base)
            for ts, o, h, l, c, v, tb, _oi in rows:
                buy = sell = delta = cd = None
                src = None
                if tb is not None:
                    buy = float(tb)
                    sell = float(v or 0) - buy
                    delta = buy - sell
                    src = "taker_buy_volume"
                elif int(ts) in est_map:
                    eb, es = est_map[int(ts)]
                    buy, sell, delta = eb, es, eb - es
                    src = "quote_rule_estimated"
                if src == "quote_rule_estimated":
                    cvd += delta
                    cd = cvd
                elif src == "taker_buy_volume":
                    cvd += delta
                    cd = cvd
                if src:
                    sources.add(src)
                bars.append({
                    "ts": int(ts),
                    "time": datetime.fromtimestamp(ts / 1000, tz=timezone.utc).astimezone(_SH).isoformat(),
                    "open": o, "high": h, "low": l, "close": c, "volume": v,
                    "buy_volume": buy, "sell_volume": sell, "delta": delta, "cvd": cd,
                    "delta_source": src,
                })
            dsrc = next(iter(sources)) if len(sources) == 1 else ("mixed" if sources else "unavailable")
            note = NOTE_CRYPTO if kind == "crypto" and has_tb else (NOTE_EST if "quote_rule_estimated" in sources else NOTE_FUT)
            return {
                "status": "success", "symbol": str(symbol).upper(), "exchange": ex_used or exchange or "",
                "interval": interval, "count": len(bars), "bars": bars,
                "delta_source": dsrc, "note": note,
            }, None
        if kind == "cn_futures":
            fut_rows, fut_ex = rows, ex_used
    if not cn_delta.is_futures_request(symbol, exchange):
        return {"status": "success", "symbol": str(symbol).upper(), "exchange": exchange or "", "interval": interval, "count": 0, "bars": [], "note": NOTE_CRYPTO}, None
    canon_sym, canon_ex = None, None
    try:
        tq_symbol, canon_sym, canon_ex = cn_delta.resolve_contract(symbol, exchange)
    except Exception as exc:
        return {"status": "success", "symbol": str(symbol).upper(), "exchange": exchange or "", "interval": interval, "count": 0, "bars": [], "delta_source": "unavailable", "note": str(exc)}, None
    if start_ms is None and lim:
        start_ms = end_ms - min(max(lim, 1), 6000) * 60_000
    cn_delta.ensure_backfill(canon_sym, canon_ex, timeout=8.0, root=base)
    k1m = cn_delta.fetch_klines_1m(tq_symbol, start_ms, end_ms, min(max(lim, 1), 6000))
    step = read.BUCKET_MS[interval]
    if step != 60_000:
        grouped = {}
        for ts, o, h, l, c, v, tb, oi in k1m:
            b = (ts + read.SH_OFFSET_MS) // step * step - read.SH_OFFSET_MS
            cur = grouped.get(b)
            if cur is None:
                grouped[b] = [b, o, h, l, c, v, None, oi]
            else:
                cur[2] = max(cur[2], h)
                cur[3] = min(cur[3], l)
                cur[4] = c
                cur[5] += v
        k_rows = [tuple(grouped[k]) for k in sorted(grouped)]
    else:
        k_rows = k1m
    k_rows = k_rows[-lim:]
    est_map = cn_delta.read_buckets(canon_sym, canon_ex, start_ms, end_ms, interval, base)
    bars, cvd, sources = [], 0.0, set()
    for ts, o, h, l, c, v, _tb, _oi in k_rows:
        buy = sell = delta = cd = None
        src = None
        if int(ts) in est_map:
            eb, es = est_map[int(ts)]
            buy, sell, delta = eb, es, eb - es
            cd = cvd + delta
            cvd = cd
            src = "quote_rule_estimated"
            sources.add(src)
        bars.append({
            "ts": int(ts),
            "time": datetime.fromtimestamp(ts / 1000, tz=timezone.utc).astimezone(_SH).isoformat(),
            "open": o, "high": h, "low": l, "close": c, "volume": v,
            "buy_volume": buy, "sell_volume": sell, "delta": delta, "cvd": cd,
            "delta_source": src,
        })
    return {
        "status": "success", "symbol": canon_sym or str(symbol).upper(), "exchange": canon_ex or exchange or "",
        "interval": interval, "count": len(bars), "bars": bars,
        "delta_source": "quote_rule_estimated" if sources else "unavailable", "note": NOTE_EST,
    }, None


def orderflow_view():
    from flask import jsonify, request
    a = request.args
    symbol = (a.get("symbol") or "").strip()
    if not symbol:
        return jsonify({"status": "error", "message": "symbol is required"}), 400
    try:
        limit = int(a.get("limit", 5000))
        payload, err = query_orderflow(
            None, symbol, a.get("exchange") or a.get("market"),
            a.get("interval", "1m"), a.get("start"), a.get("end"), limit,
        )
    except Exception as exc:
        return jsonify({"status": "error", "message": str(exc)}), 400
    if err:
        return jsonify({"status": "error", "message": err}), 400
    return jsonify(payload)


def _daemon_loop():
    root = default_dir()
    lock_path = root / ".daemon.lock"
    last_crypto = 0.0
    time.sleep(120)
    while True:
        try:
            root.mkdir(parents=True, exist_ok=True)
            run_fut = True
            try:
                fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                os.close(fd)
            except FileExistsError:
                run_fut = time.time() - lock_path.stat().st_mtime > 1800
            except Exception:
                pass
            if run_fut:
                try:
                    download.fetch_futures_once(root)
                finally:
                    try:
                        lock_path.unlink()
                    except Exception:
                        pass
            if time.time() - last_crypto >= 1800:
                download.incremental_crypto(root, days=3)
                last_crypto = time.time()
        except Exception:
            pass
        time.sleep(60)


def register(socketio):
    import threading
    if getattr(socketio, "_lvpa_orderflow_wrapped", False):
        return
    orig_run = socketio.run

    def wrapped_run(app_arg, *args, **kwargs):
        try:
            if "orderflow_api" not in app_arg.view_functions:
                app_arg.add_url_rule("/api/v1/orderflow", endpoint="orderflow_api", view_func=orderflow_view, methods=["GET"])
            threading.Thread(target=_daemon_loop, daemon=True).start()
        except Exception:
            pass
        return orig_run(app_arg, *args, **kwargs)

    socketio.run = wrapped_run
    socketio._lvpa_orderflow_wrapped = True
