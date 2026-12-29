import json
import os
import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from . import crypto_live, download, oi_db, read, store, tick_archive
from .store import default_dir

_SH = download.LOCAL_TZ
NOTE_CRYPTO = "buy/sell from Binance taker_buy_volume; delta = 2*buy - volume"
NOTE_FUT = "source has no taker buy volume; delta unavailable (never estimated)"
_BG_LOCK = threading.Lock()
_BG_STARTED = False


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
    if is_end and n == 16:
        return int(dt.replace(tzinfo=_SH).timestamp() * 1000) + 59999
    if is_end and n == 10:
        dt = dt.replace(hour=23, minute=59, second=59)
        return int(dt.replace(tzinfo=_SH).timestamp() * 1000) + 999
    return int(dt.replace(tzinfo=_SH).timestamp() * 1000)


def query_orderflow(root, symbol, exchange=None, interval="1m", start=None, end=None, limit=5000):
    explicit_end = end is not None and str(end).strip() != ""
    end_ms = _parse_dt(end, is_end=True) or int(time.time() * 1000)
    start_ms = _parse_dt(start)
    lim = min(max(int(limit or 5000), 1), 50_000)
    interval = (interval or "1m").strip().lower()
    if interval not in read.BUCKET_MS:
        return None, f"unsupported interval: {interval}"
    base = Path(root) if root is not None else default_dir()
    for kind in ("crypto", "cn_futures"):
        rows, ex_used, oi_source = read.query_bars(base / f"{kind}_1m.db", symbol, exchange, start_ms, end_ms, interval, lim, return_meta=True)
        if interval != "1m" and explicit_end:
            step_ms = read.BUCKET_MS[interval]
            rows = [r for r in rows if int(r[0]) + step_ms <= end_ms]
        if not rows:
            continue
        has_tb = any(r[6] is not None for r in rows)
        bars, cvd = [], 0.0
        for ts, o, h, l, c, v, tb, oi in rows:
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
                "buy_volume": buy, "sell_volume": sell, "delta": delta, "cvd": cd, "oi": oi,
            })
        return {
            "status": "success", "symbol": str(symbol).upper(), "exchange": ex_used or exchange or "",
            "interval": interval, "count": len(bars), "bars": bars, "oi_source": oi_source,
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


def _req_params():
    from flask import request
    body = request.get_json(silent=True) or {}
    out = dict(request.args)
    if isinstance(body, dict):
        out.update(body)
    return out


def tick_archive_view():
    from flask import jsonify
    p = _req_params()
    raw = p.get("symbols")
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw) if raw.strip().startswith("[") else raw.split(",")
        except Exception:
            parsed = raw.split(",")
    else:
        parsed = raw
    if not isinstance(parsed, list) or not parsed:
        return jsonify({"status": "error", "message": "symbols is required"}), 400
    syms = [str(s).strip().upper() for s in parsed if str(s).strip()]
    start_date, end_date = p.get("start_date"), p.get("end_date")
    if not syms or not start_date or not end_date:
        return jsonify({"status": "error", "message": "symbols, start_date and end_date are required"}), 400
    mf = p.get("min_free_gb")
    min_free = float(mf) if mf is not None and str(mf).strip() != "" else None
    try:
        info = tick_archive.submit(default_dir(), syms, str(start_date), str(end_date), min_free_gb=min_free)
        return jsonify({"status": "success", **info})
    except ValueError as exc:
        return jsonify({"status": "error", "message": str(exc)}), 400


def tick_status_view():
    from flask import jsonify, request
    try:
        return jsonify({"status": "success", **tick_archive.tick_status(default_dir(), request.args.get("symbol"))})
    except Exception as exc:
        return jsonify({"status": "error", "message": str(exc)}), 500


def _iso_sh(ms):
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).astimezone(_SH).isoformat() if ms else None


def oi_status_view():
    from flask import jsonify, request
    sym = (request.args.get("symbol") or "").strip().upper()
    root = default_dir()
    src_info = crypto_live.source_status()
    conn = oi_db.open_db(root, readonly=True)
    if conn is None:
        return jsonify({"status": "success", "count": 0, "cursors": 0, "samples": {}, "disk_free_gb": round(crypto_live.free_gb(root), 3), **src_info})
    try:
        if sym:
            n, mn, mx = conn.execute("SELECT COUNT(*), MIN(ts_ms), MAX(ts_ms) FROM oi_points WHERE symbol=?", (sym,)).fetchone()
            last = conn.execute("SELECT ts_ms, open_interest, src FROM oi_points WHERE symbol=? ORDER BY ts_ms DESC LIMIT 1", (sym,)).fetchone()
            cur = conn.execute("SELECT last_ts_ms FROM oi_cursor WHERE symbol=?", (sym,)).fetchone()
            by_src = {r[0]: r[1] for r in conn.execute("SELECT src, COUNT(*) FROM oi_points WHERE symbol=? GROUP BY src", (sym,)).fetchall()}
            return jsonify({
                "status": "success", "symbol": sym, "count": n, "by_src": by_src,
                "min_ts_ms": mn, "max_ts_ms": mx, "min_iso": _iso_sh(mn), "max_iso": _iso_sh(mx),
                "cursor_ts_ms": cur[0] if cur else None,
                "latest": {"ts_ms": last[0], "oi": last[1], "src": last[2], "iso": _iso_sh(last[0])} if last else None,
                **src_info,
            })
        cursors = conn.execute("SELECT symbol, last_ts_ms, updated_at FROM oi_cursor ORDER BY symbol").fetchall()
        samples = {}
        for h in crypto_live.HEAD_SYMBOLS:
            last = conn.execute("SELECT ts_ms, open_interest, src FROM oi_points WHERE symbol=? ORDER BY ts_ms DESC LIMIT 1", (h,)).fetchone()
            if last:
                samples[h] = {"ts_ms": last[0], "oi": last[1], "src": last[2], "iso": _iso_sh(last[0])}
        counts = {r[0]: r[1] for r in conn.execute("SELECT src, COUNT(*) FROM oi_points GROUP BY src").fetchall()}
        return jsonify({
            "status": "success", "cursors": len(cursors), "by_src": counts,
            "cursor_symbols": [r[0] for r in cursors[:200]],
            "samples": samples, "disk_free_gb": round(crypto_live.free_gb(root), 3),
            **src_info,
        })
    finally:
        conn.close()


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


def _ensure_crypto_contracts(symbols):
    from database.symbol import SymToken, db_session
    from database.token_db import clear_cache
    sess = db_session()
    try:
        added = False
        for sym in symbols:
            if not sess.query(SymToken).filter_by(symbol=sym, exchange="CRYPTO").first():
                sess.add(SymToken(
                    symbol=sym, brsymbol=sym, name=sym, exchange="CRYPTO", brexchange="BINANCE",
                    token=f"CRYPTO:{sym}", expiry=None, strike=0.0, lotsize=1.0,
                    instrumenttype="FUT", tick_size=0.01, contract_value=1.0,
                ))
                added = True
        if added:
            sess.commit()
    except Exception:
        sess.rollback()
    finally:
        sess.close()
    try:
        clear_cache()
    except Exception:
        pass


def _oi_loop():
    time.sleep(30)
    synced = False
    while True:
        root = default_dir()
        conn = None
        try:
            syms = crypto_live.get_symbols(root)
            if not synced and syms:
                try:
                    _ensure_crypto_contracts(syms)
                    synced = True
                except Exception:
                    pass
            conn = oi_db.open_db(root)
            try:
                crypto_live.rt_round(root, conn, target_symbols=syms)
            except crypto_live.RateLimitError as e:
                time.sleep(min(e.retry_after, 60))
            except Exception:
                pass
            for s in crypto_live.pick_backfill_symbols(syms, rest_n=6):
                try:
                    crypto_live.backfill_oi_history(conn, s)
                except crypto_live.RateLimitError as e:
                    time.sleep(min(e.retry_after, 60))
                    break
                except Exception as exc:
                    crypto_live._BACKFILL_STATE["last_error"] = str(exc)[:200]
        except Exception:
            pass
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
        time.sleep(30)


def _crypto_1m_loop():
    time.sleep(45)
    while True:
        try:
            root = default_dir()
            syms = crypto_live.get_symbols(root)
            crypto_live.catchup_crypto_1m(root, syms, max_pages=4)
        except crypto_live.RateLimitError as e:
            time.sleep(min(e.retry_after, 120))
        except Exception:
            pass
        time.sleep(45)


def _ensure_bg():
    global _BG_STARTED
    with _BG_LOCK:
        if _BG_STARTED:
            return
        _BG_STARTED = True
        threading.Thread(target=_daemon_loop, daemon=True).start()
        threading.Thread(target=_oi_loop, daemon=True).start()
        threading.Thread(target=_crypto_1m_loop, daemon=True).start()


def register(socketio):
    if getattr(socketio, "_lvpa_orderflow_wrapped", False):
        return
    orig_run = socketio.run

    def wrapped_run(app_arg, *args, **kwargs):
        try:
            if "orderflow_api" not in app_arg.view_functions:
                app_arg.add_url_rule("/api/v1/orderflow", endpoint="orderflow_api", view_func=orderflow_view, methods=["GET"])
            if "cnhistory_tick_archive_api" not in app_arg.view_functions:
                app_arg.add_url_rule("/cnhistory/api/tick/archive", endpoint="cnhistory_tick_archive_api", view_func=tick_archive_view, methods=["GET", "POST"])
            if "cnhistory_tick_status_api" not in app_arg.view_functions:
                app_arg.add_url_rule("/cnhistory/api/tick/status", endpoint="cnhistory_tick_status_api", view_func=tick_status_view, methods=["GET"])
            if "cnhistory_oi_status_api" not in app_arg.view_functions:
                app_arg.add_url_rule("/cnhistory/api/oi/status", endpoint="cnhistory_oi_status_api", view_func=oi_status_view, methods=["GET"])
            _ensure_bg()
        except Exception:
            pass
        return orig_run(app_arg, *args, **kwargs)

    socketio.run = wrapped_run
    socketio._lvpa_orderflow_wrapped = True
