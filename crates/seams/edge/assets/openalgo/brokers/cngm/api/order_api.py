from datetime import datetime
from types import SimpleNamespace

from broker.cngm.api import gm_session
from broker.cngm.api.auth_api import parse_auth_token
from broker.cngm.api.contract_map import FUT_EXCHANGES, clean_float, from_gm_symbol, resolve_order_spec, to_gm_symbol

_ORDER_ACCOUNT = {}


def _err(message, status=400):
    return SimpleNamespace(status=status), {"status": "error", "message": str(message)}, None


def _err_pair(message, status=400):
    return {"status": "error", "message": str(message)}, status


def _session_call(op, auth, args=None):
    token, account_id = parse_auth_token(auth)
    if not token:
        raise RuntimeError("No GM token in auth session; please log in to CN GM")
    return gm_session.call(op, args or {}, token=token, account_id=account_id, timeout=30)


def _place(data, auth):
    token, account_id = parse_auth_token(auth)
    if not token:
        return _err("No GM token in auth session; please log in to CN GM", 503)
    if not account_id:
        return _err("GM order placement requires an account_id: save your GM account_id in the API Secret field", 400)
    try:
        gm_symbol = to_gm_symbol(data.get("symbol", ""), data.get("exchange", ""))
        positions = None
        if str(data.get("exchange", "")).upper() in FUT_EXCHANGES and not str(data.get("offset") or "").strip():
            positions = _session_call("get_position", auth, {"account_id": account_id} if account_id else {})
        spec = resolve_order_spec(data, positions)
        res = _session_call("order_volume", auth, {**spec, "account": account_id or ""})
        items = res if isinstance(res, list) else [res]
        items = [o for o in items if isinstance(o, dict)]
        oid = str((items[0].get("cl_ord_id") or items[0].get("order_id") or "")) if items else ""
        if not oid:
            return _err(f"GM order_volume returned no cl_ord_id: {res}", 502)
        rejected = [o for o in items if int(o.get("status", 0) or 0) == 8]
        if rejected:
            return _err(rejected[0].get("ord_rej_reason_detail") or rejected[0].get("ord_rej_reason") or f"GM rejected order {oid}", 502)
        _ORDER_ACCOUNT[oid] = account_id or (str(items[0].get("account_id") or "")) or None
        return SimpleNamespace(status=200), {"status": "success", "orderid": oid}, oid
    except Exception as exc:
        return _err(str(exc), 400)


def place_order_api(data, auth):
    return _place(data or {}, auth)


def place_smartorder_api(data, auth):
    return _place(data or {}, auth)


def _resolve_account(orderid, auth):
    _, account_id = parse_auth_token(auth)
    if account_id:
        return account_id
    known = _ORDER_ACCOUNT.get(str(orderid))
    if known:
        return known
    orders = _session_call("get_orders", auth, {"account_id": None})
    for o in orders or []:
        if str(o.get("cl_ord_id")) == str(orderid) and o.get("account_id"):
            return str(o.get("account_id"))
    return None


def cancel_order(orderid, auth):
    try:
        acct = _resolve_account(orderid, auth)
        if not acct:
            return _err_pair(f"Cannot resolve account_id for order {orderid}; login with GM Account ID", 400)
        _session_call("order_cancel", auth, {"orders": [{"cl_ord_id": str(orderid), "account_id": acct}]})
        return {"status": "success", "orderid": str(orderid)}, 200
    except Exception as exc:
        return _err_pair(str(exc), 502)


def modify_order(data, auth):
    return _err_pair("Goldminer GM SDK has no in-place modify order API; cancel the original order and place a new one explicitly", 400)


def cancel_all_orders_api(order_data, auth_token):
    cancelled, failed = [], []
    targets = (order_data or {}).get("orders") or []
    if not targets:
        _, account_id = parse_auth_token(auth_token)
        orders = _session_call("get_unfinished_orders", auth_token, {"account_id": account_id} if account_id else {})
        targets = [{"orderid": str(o.get("cl_ord_id") or o.get("order_id"))} for o in (orders or [])]
    for item in targets:
        body, code = cancel_order(item.get("orderid"), auth_token)
        if code == 200:
            cancelled.append(str(item.get("orderid")))
        else:
            failed.append({"orderid": item.get("orderid"), "message": body.get("message")})
    return cancelled, failed


def _close_price(tick, action):
    quotes = (tick or {}).get("quotes") or []
    q0 = quotes[0] if quotes else {}
    cands = (q0.get("bid_p"), (tick or {}).get("price")) if action == "SELL" else (q0.get("ask_p"), (tick or {}).get("price"))
    for c in cands:
        try:
            f = float(c)
            if f > 0 and f == f:
                return f
        except (TypeError, ValueError):
            pass
    return None


def close_all_positions(api_key, auth_token):
    try:
        _, account_id = parse_auth_token(auth_token)
        positions = _session_call("get_position", auth_token, {"account_id": account_id} if account_id else {}) or []
        closed, failures, timeout_only = 0, [], True
        for p in positions:
            gm_symbol = str(p.get("symbol", ""))
            try:
                if not gm_symbol:
                    continue
                code, ex = from_gm_symbol(gm_symbol)
                side = int(p.get("side", 1) or 1)
                action = "SELL" if side == 1 else "BUY"
                total = int(p.get("volume", 0) or 0)
                avail = int(p.get("available", total) or 0)
                if avail <= 0:
                    continue
                today_avail = int(p.get("available_today", p.get("volume_today", 0)) or 0)
                legs = []
                if ex in ("SHFE", "INE") and today_avail > 0:
                    legs.append(("CLOSETODAY", min(avail, today_avail)))
                yd_avail = avail - sum(v for _, v in legs)
                if yd_avail > 0:
                    legs.append(("CLOSE", yd_avail))
                legs = [(off, v) for off, v in legs if v > 0]
                if ex not in FUT_EXCHANGES:
                    legs = [("", avail)]
                try:
                    tick = _session_call("current", auth_token, {"symbols": gm_symbol})
                    tick = tick[0] if isinstance(tick, list) and tick else {}
                except Exception:
                    tick = {}
                ltp = _close_price(tick, action)
                for offset, vol in legs:
                    data = {
                        "symbol": code, "exchange": ex, "action": action,
                        "quantity": vol, "pricetype": "LIMIT" if ltp else "MARKET",
                    }
                    if ltp is not None:
                        data["price"] = ltp
                    if ex in FUT_EXCHANGES and offset:
                        data["offset"] = offset
                    resp, body, _ = place_order_api(data, auth_token)
                    if body.get("status") == "success":
                        closed += 1
                    else:
                        failures.append(f"{code}({offset or 'CLOSE'}:{vol}): {body.get('message')}")
                        timeout_only = timeout_only and getattr(resp, "status", None) == 504
            except Exception:
                failures.append(f"{gm_symbol}: internal close error")
                timeout_only = False
        if failures:
            msg = f"Closed {closed} legs; failed {len(failures)} legs: " + "; ".join(failures)
            return _err_pair(msg, 504 if timeout_only else 502)
        return {"status": "success", "message": f"Submitted close requests for {closed} position legs"}, 200
    except Exception as exc:
        return _err_pair(str(exc), 502)


def _status_str(value):
    status = int(value or 0)
    if status == 3:
        return "complete"
    if status in (5, 12):
        return "cancelled"
    if status == 8:
        return "rejected"
    if status in (1, 2, 4, 6, 7, 9, 10, 11, 13, 14):
        return "open"
    return "unknown"


def _ts(value):
    if isinstance(value, datetime):
        return int(value.timestamp())
    try:
        return int(datetime.fromisoformat(str(value)).timestamp())
    except Exception:
        return 0


def _check_orders_access(auth):
    _, account_id = parse_auth_token(auth)
    _session_call("get_cash", auth, {"account_id": account_id} if account_id else {})
    return account_id


def get_order_book(auth):
    try:
        account_id = _check_orders_access(auth)
        orders = _session_call("get_orders", auth, {"account_id": account_id} if account_id else {}) or []
        rows = []
        for o in orders:
            sym, ex = from_gm_symbol(o.get("symbol", ""))
            qty = int(o.get("volume") or 0)
            traded = int(o.get("filled_volume") or 0)
            oid = str(o.get("cl_ord_id") or o.get("order_id") or "")
            otype = "MARKET" if int(o.get("order_type", 1) or 1) == 2 else "LIMIT"
            rows.append({
                "orderid": oid, "order_id": oid, "symbol": sym, "exchange": ex,
                "action": "BUY" if int(o.get("side", 1) or 1) == 1 else "SELL",
                "transactiontype": "BUY" if int(o.get("side", 1) or 1) == 1 else "SELL",
                "quantity": qty, "qty": qty, "filledqty": traded, "tradedqty": traded,
                "pendingqty": max(0, qty - traded), "price": clean_float(o.get("price")),
                "average_price": clean_float(o.get("filled_vwap")), "pricetype": otype,
                "product": "MIS", "producttype": "MIS", "status": _status_str(o.get("status")),
                "ordertype": otype, "message": str(o.get("ord_rej_reason_detail") or ""),
                "timestamp": _ts(o.get("created_at")),
            })
        return {"status": "success", "data": rows}
    except Exception as exc:
        return {"status": "error", "message": str(exc)}


def get_positions(auth):
    try:
        _, account_id = parse_auth_token(auth)
        positions = _session_call("get_position", auth, {"account_id": account_id} if account_id else {}) or []
        rows = []
        for p in positions:
            vol = int(p.get("volume") or 0)
            if vol <= 0:
                continue
            sym, ex = from_gm_symbol(p.get("symbol", ""))
            side = "BUY" if int(p.get("side", 1) or 1) == 1 else "SELL"
            signed = vol if side == "BUY" else -vol
            avg = clean_float(p.get("vwap"))
            if avg is None:
                avg = clean_float(p.get("vwap_open"))
            pnl = clean_float(p.get("fpnl"))
            mv = clean_float(p.get("market_value"))
            lot = clean_float(p.get("multiplier"))
            rows.append({
                "symbol": sym, "exchange": ex, "quantity": signed, "netqty": signed,
                "qty": vol, "action": side, "product": "NRML", "producttype": "NRML",
                "average_price": avg, "pnl": pnl,
                "net_value": mv if mv is not None else (avg * vol if avg is not None else None),
                "margin": clean_float(p.get("cost")), "lot_size": int(lot) if lot else None,
            })
        return {"status": "success", "data": rows}
    except Exception as exc:
        return {"status": "error", "message": str(exc)}


def get_trade_book(auth):
    try:
        account_id = _check_orders_access(auth)
        reports = _session_call("get_execution_reports", auth, {"account_id": account_id} if account_id else {}) or []
        rows = []
        for r in reports:
            sym, ex = from_gm_symbol(r.get("symbol", ""))
            oid = str(r.get("cl_ord_id") or r.get("order_id") or "")
            qty = int(r.get("volume") or 0)
            rows.append({
                "orderid": oid, "trade_id": str(r.get("exec_id") or r.get("sno") or oid),
                "symbol": sym, "exchange": ex,
                "action": "BUY" if int(r.get("side", 1) or 1) == 1 else "SELL",
                "quantity": qty, "qty": qty,
                "average_price": clean_float(r.get("price")), "price": clean_float(r.get("price")),
                "product": "MIS", "producttype": "MIS", "timestamp": _ts(r.get("created_at")),
            })
        return {"status": "success", "data": rows}
    except Exception as exc:
        return {"status": "error", "message": str(exc)}


def get_holdings(auth):
    pos = get_positions(auth)
    if pos.get("status") != "success":
        return pos
    return [p for p in pos.get("data", []) if p.get("quantity", 0) > 0]
