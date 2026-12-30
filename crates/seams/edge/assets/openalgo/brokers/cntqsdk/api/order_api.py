import math
import time
from types import SimpleNamespace

from broker.cntqsdk.api.contract_map import position_summary, resolve_order_spec
from broker.cntqsdk.api.tq_session import get_session


def _err(message, status=400):
    return SimpleNamespace(status=status), {"status": "error", "message": str(message)}, None


def _err_pair(message, status=400):
    return {"status": "error", "message": str(message)}, status


def _get_order(api, order_id):
    orders = api.get_order()
    return orders.get(str(order_id)) if hasattr(orders, "get") else orders[str(order_id)]


def _place(data, auth_token):
    session = get_session(auth_token)
    if session is None:
        return _err("No active TqSdk session for this auth token; please log in to CN TqSdk", 503)
    try:
        with session.lock:
            api = session.api
            pos = api.get_position(resolve_order_spec(data)["symbol"])
            spec = resolve_order_spec(data, position_summary(pos))
            order = api.insert_order(**spec)
            deadline = time.time() + 8
            while time.time() < deadline and not (order.is_error or order.is_online or order.status == "FINISHED"):
                api.wait_update(deadline=min(deadline, time.time() + 0.3))
            if order.is_error:
                return _err(order.last_msg or "TqSdk rejected the order", 502)
            if not order.is_online and order.status != "FINISHED":
                return _err(f"Order {order.order_id} acknowledgement timeout; check order book before retrying", 504)
            oid = str(order.order_id)
            return SimpleNamespace(status=200), {"status": "success", "orderid": oid}, oid
    except Exception as exc:
        return _err(exc, 400)


def place_order_api(data, auth):
    return _place(data or {}, auth)


def place_smartorder_api(data, auth):
    return _place(data or {}, auth)


def cancel_order(orderid, auth):
    session = get_session(auth_token=auth)
    if session is None:
        return _err_pair("No active TqSdk session; please log in to CN TqSdk", 503)
    try:
        def _cancel():
            api = session.api
            api.cancel_order(str(orderid))
            deadline = time.time() + 5
            while time.time() < deadline:
                api.wait_update(deadline=min(deadline, time.time() + 0.3))
                order = _get_order(api, orderid)
                if order is not None and order.is_error:
                    raise RuntimeError(order.last_msg or "cancel rejected")
                if order is not None and (order.status == "FINISHED" or order.volume_left == 0):
                    return True
            return False

        if not session.call(_cancel):
            return _err_pair(f"Cancel order {orderid} confirmation timeout", 504)
        return {"status": "success", "orderid": str(orderid)}, 200
    except Exception as exc:
        return _err_pair(exc, 502)


def modify_order(data, auth):
    session = get_session(auth_token=auth)
    if session is None:
        return _err_pair("No active TqSdk session; please log in to CN TqSdk", 503)
    orderid = str((data or {}).get("orderid", ""))
    try:
        def _fetch():
            api = session.api
            order = _get_order(api, orderid)
            if order is None:
                raise RuntimeError(f"Order {orderid} not found")
            return {"symbol": f"{order.exchange_id}.{order.instrument_id}", "exchange": order.exchange_id,
                    "action": order.direction, "product": "NRML", "pricetype": "LIMIT" if float(data.get("price") or 0) > 0 else "MARKET",
                    "price": float(data.get("price") or order.limit_price or 0),
                    "quantity": int(data.get("quantity") or order.volume_orign)}

        original = session.call(_fetch)
        merged = dict(original)
        merged.update({k: v for k, v in (data or {}).items() if v is not None})
        merged.setdefault("product", "NRML")
        c_res, c_code = cancel_order(orderid, auth)
        if c_code != 200:
            return _err_pair(f"Failed to cancel original order {orderid}: {c_res.get('message')}", c_code)
        res, resp, new_id = _place(merged, auth)
        if res.status != 200:
            return {"status": "error", "message": resp.get("message", "Re-place failed")}, res.status
        return {"status": "success", "orderid": str(new_id)}, 200
    except Exception as exc:
        return _err_pair(exc, 502)


def cancel_all_orders_api(order_data, auth_token):
    session = get_session(auth_token=auth_token)
    if session is None:
        return [], [{"orderid": o.get("orderid"), "message": "No active TqSdk session"} for o in (order_data or {}).get("orders", [])]
    cancelled, failed = [], []
    targets = (order_data or {}).get("orders") or []
    if not targets:
        try:
            def _alive():
                api = session.api
                orders = api.get_order()
                vals = orders.values() if hasattr(orders, "values") else []
                return [{"orderid": str(o.order_id)} for o in vals if o.status == "ALIVE"]

            targets = session.call(_alive)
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
    session = get_session(auth_token=auth_token)
    if session is None:
        return _err_pair("No active TqSdk session; please log in to CN TqSdk", 503)
    try:
        def _close():
            api = session.api
            positions = api.get_position()
            items = positions.values() if hasattr(positions, "values") else []
            placed = []
            for pos in list(items):
                symbol = f"{pos.exchange_id}.{pos.instrument_id}"
                long_qty = int(pos.pos_long or 0)
                short_qty = int(pos.pos_short or 0)
                long_td = int(getattr(pos, "pos_long_today", 0) or 0) if pos.exchange_id in ("SHFE", "INE") else 0
                short_td = int(getattr(pos, "pos_short_today", 0) or 0) if pos.exchange_id in ("SHFE", "INE") else 0
                legs = []
                if long_td > 0:
                    legs.append(("SELL", "CLOSETODAY", long_td))
                if long_qty - long_td > 0:
                    legs.append(("SELL", "CLOSE", long_qty - long_td))
                if short_td > 0:
                    legs.append(("BUY", "CLOSETODAY", short_td))
                if short_qty - short_td > 0:
                    legs.append(("BUY", "CLOSE", short_qty - short_td))
                for direction, offset, vol in legs:
                    placed.append(api.insert_order(symbol, direction, offset, vol))
            deadline = time.time() + 8
            while time.time() < deadline and any(not (o.is_error or o.status == "FINISHED") for o in placed):
                api.wait_update(deadline=min(deadline, time.time() + 0.3))
            failures = [
                f"{o.instrument_id}: {o.last_msg or ('status=' + str(o.status) + f', volume_left={o.volume_left}')}"
                for o in placed if o.is_error or o.status != "FINISHED" or int(o.volume_left or 0) > 0
            ]
            if failures:
                return 0, failures
            return len(placed), []

        n, failures = session.call(_close)
        if failures:
            timed_out = any("volume_left=" in m and "last_msg" not in m for m in failures)
            return _err_pair("Close all positions not confirmed: " + "; ".join(failures), 504 if timed_out else 502)
        return {"status": "success", "message": f"Confirmed close of {n} position orders"}, 200
    except Exception as exc:
        return _err_pair(exc, 502)

def _status_str(order):
    if order.is_error:
        return "rejected"
    if order.status == "FINISHED" and order.volume_left == 0:
        return "complete"
    if order.status == "FINISHED" and order.volume_left > 0:
        return "cancelled"
    return "open"


def get_order_book(auth):
    session = get_session(auth_token=auth)
    if session is None:
        return {"status": "error", "message": "No active TqSdk session; please log in to CN TqSdk"}
    try:
        def _fetch():
            api = session.api
            api.wait_update(deadline=time.time() + 0.3)
            orders = api.get_order()
            vals = orders.values() if hasattr(orders, "values") else []
            return [{
                "orderid": str(o.order_id), "order_id": str(o.order_id),
                "symbol": o.instrument_id, "exchange": o.exchange_id,
                "action": o.direction, "transactiontype": o.direction,
                "quantity": int(o.volume_orign), "qty": int(o.volume_orign),
                "filledqty": int(o.volume_orign - o.volume_left),
                "pendingqty": int(o.volume_left), "tradedqty": int(o.volume_orign - o.volume_left),
                "price": 0.0 if o.price_type == "ANY" else float(o.limit_price or 0),
                "average_price": 0.0 if math.isnan(float(o.trade_price or float("nan"))) else float(o.trade_price),
                "pricetype": "MARKET" if o.price_type == "ANY" else "LIMIT",
                "product": "MIS", "producttype": "MIS", "status": _status_str(o),
                "ordertype": "MARKET" if o.price_type == "ANY" else "LIMIT",
                "message": o.last_msg or "", "timestamp": int((o.insert_date_time or 0) // 10**9),
            } for o in vals]

        return {"status": "success", "data": session.call(_fetch)}
    except Exception as exc:
        return {"status": "error", "message": str(exc)}


def get_positions(auth):
    session = get_session(auth_token=auth)
    if session is None:
        return {"status": "error", "message": "No active TqSdk session; please log in to CN TqSdk"}
    try:
        def _fetch():
            api = session.api
            api.wait_update(deadline=time.time() + 0.3)
            positions = api.get_position()
            vals = positions.values() if hasattr(positions, "values") else []
            rows = []
            for p in vals:
                for side, qty, avg, pnl in (
                    ("BUY", int(p.pos_long or 0), p.position_price_long, p.position_profit_long),
                    ("SELL", int(p.pos_short or 0), p.position_price_short, p.position_profit_short),
                ):
                    if qty <= 0:
                        continue
                    avg_f = 0.0 if math.isnan(float(avg or float("nan"))) else float(avg)
                    pnl_f = 0.0 if math.isnan(float(pnl or float("nan"))) else float(pnl)
                    rows.append({
                        "symbol": p.instrument_id, "exchange": p.exchange_id,
                        "quantity": qty if side == "BUY" else -qty, "netqty": qty if side == "BUY" else -qty,
                        "qty": qty, "action": side, "product": "NRML", "producttype": "NRML",
                        "average_price": avg_f, "pnl": pnl_f, "net_value": avg_f * qty,
                        "margin": float(p.margin or 0), "lot_size": 1,
                    })
            return rows

        return {"status": "success", "data": session.call(_fetch)}
    except Exception as exc:
        return {"status": "error", "message": str(exc)}


def get_trade_book(auth):
    session = get_session(auth_token=auth)
    if session is None:
        return {"status": "error", "message": "No active TqSdk session; please log in to CN TqSdk"}
    try:
        def _fetch():
            api = session.api
            api.wait_update(deadline=time.time() + 0.3)
            trades = api.get_trade()
            vals = trades.values() if hasattr(trades, "values") else []
            return [{
                "orderid": str(t.order_id), "trade_id": str(t.trade_id),
                "symbol": t.instrument_id, "exchange": t.exchange_id,
                "action": t.direction, "quantity": int(t.volume), "qty": int(t.volume),
                "average_price": float(t.price or 0), "price": float(t.price or 0),
                "product": "MIS", "producttype": "MIS",
                "timestamp": int((t.trade_date_time or 0) // 10**9),
            } for t in vals]

        return {"status": "success", "data": session.call(_fetch)}
    except Exception as exc:
        return {"status": "error", "message": str(exc)}


def get_holdings(auth):
    return {"status": "error", "message": "CN TqSdk holdings are not available for this account; query positions instead"}
