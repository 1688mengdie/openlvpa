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
        try:
            _, account_id = parse_auth_token(auth_token)
            orders = _session_call("get_unfinished_orders", auth_token, {"account_id": account_id} if account_id else {})
            targets = [{"orderid": str(o.get("cl_ord_id") or o.get("order_id"))} for o in (orders or [])]
        except Exception as exc:
            return [], [{"orderid": None, "message": str(exc)}]
    for item in targets:
        body, code = cancel_order(item.get("orderid"), auth_token)
        if code == 200:
            cancelled.append(item)
        else:
            failed.append({"orderid": item.get("orderid"), "message": body.get("message")})
    return cancelled, failed


def close_all_positions(api_key, auth_token):
    try:
        _, account_id = parse_auth_token(auth_token)
        positions = _session_call("get_position", auth_token, {"account_id": account_id} if account_id else {}) or []
        count = 0
        for p in positions:
            vol = int(p.get("available", p.get("volume", 0)) or 0)
            if vol <= 0:
                continue
            code, gm_symbol = p.get("symbol", ""), p.get("symbol", "")
            from_gm = from_gm_symbol(gm_symbol)
            data = {
                "symbol": from_gm[0], "exchange": from_gm[1],
                "action": "SELL" if int(p.get("side", 1) or 1) == 1 else "BUY",
                "quantity": vol, "pricetype": "MARKET", "offset": "CLOSE",
            }
            _, body, _ = _place(data, auth_token)
            if body.get("status") != "success":
                return _err_pair(f"Close failed for {code}: {body.get('message')}", 502)
            count += 1
        return {"status": "success", "message": f"Submitted close requests for {count} positions"}, 200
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
            avg = clean_float(p.get("vwap")) or clean_float(p.get("vwap_open"))
            pnl = clean_float(p.get("fpnl"))
            rows.append({
                "symbol": sym, "exchange": ex, "quantity": signed, "netqty": signed,
                "qty": vol, "action": side, "product": "NRML", "producttype": "NRML",
                "average_price": avg, "pnl": pnl, "net_value": clean_float(p.get("market_value")) or avg * vol,
                "margin": clean_float(p.get("cost")), "lot_size": int(p.get("multiplier") or 1),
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
