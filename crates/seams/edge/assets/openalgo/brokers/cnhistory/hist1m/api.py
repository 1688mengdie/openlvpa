import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path

from . import download, read, store
from .store import default_dir

_SH = download.LOCAL_TZ
NOTE_CRYPTO = "buy/sell from Binance taker_buy_volume; delta = 2*buy - volume"
NOTE_FUT = "source has no taker buy volume; delta unavailable (never estimated)"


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
    for kind in ("crypto", "cn_futures"):
        rows, ex_used = read.query_bars(base / f"{kind}_1m.db", symbol, exchange, start_ms, end_ms, interval, lim)
        if not rows:
            continue
        has_tb = any(r[6] is not None for r in rows)
        bars, cvd = [], 0.0
        for ts, o, h, l, c, v, tb, _oi in rows:
            buy = sell = delta = cd = None
            if tb is not None and has_tb:
                buy = float(tb)
                sell = float(v or 0) - buy
                delta = buy - sell
                cvd += delta
                cd = cvd
            bars.append({
                "ts": int(ts),
                "time": datetime.fromtimestamp(ts / 1000, tz=timezone.utc).astimezone(_SH).isoformat(),
                "open": o, "high": h, "low": l, "close": c, "volume": v,
                "buy_volume": buy, "sell_volume": sell, "delta": delta, "cvd": cd,
            })
        return {
            "status": "success", "symbol": str(symbol).upper(), "exchange": ex_used or exchange or "",
            "interval": interval, "count": len(bars), "bars": bars,
            "note": NOTE_CRYPTO if has_tb else NOTE_FUT,
        }, None
    return {"status": "success", "symbol": str(symbol).upper(), "exchange": exchange or "", "interval": interval, "count": 0, "bars": [], "note": NOTE_CRYPTO}, None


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
