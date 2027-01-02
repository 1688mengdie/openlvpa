import time
from types import SimpleNamespace

from broker.cntqsdk.api.contract_map import position_summary, resolve_order_spec
from broker.cntqsdk.api.tq_session import get_session
from tqsdk.exceptions import TqTimeoutError


def _err(message, status=400):
    return SimpleNamespace(status=status), {"status": "error", "message": str(message)}, None


def _err_pair(message, status=400):
    return {"status": "error", "message": str(message)}, status


def _num(value):
    try:
        f = float(value)
        return None if f != f or f in (float("inf"), float("-inf")) else f
    except (TypeError, ValueError):
        return None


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
    except TqTimeoutError as exc:
        return _err(str(exc) or "TqSdk order timeout", 504)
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


def _leg_protect_price(api, tq_symbol, direction):
    q = api.get_quote(tq_symbol)
    cands = (getattr(q, "bid_price1", None), getattr(q, "last_price", None)) if direction == "SELL" else (getattr(q, "ask_price1", None), getattr(q, "last_price", None))
    for c in cands:
        v = _num(c)
        if v is not None and v > 0:
            return v
    return None


def close_all_positions(api_key, auth_token):
    session = get_session(auth_token=auth_token)
    if session is None:
        return _err_pair("No active TqSdk session; please log in to CN TqSdk", 503)
    try:
        def _legs():
            api = session.api
            positions = api.get_position()
            items = positions.values() if hasattr(positions, "values") else []
            out = []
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
                    price = _leg_protect_price(api, symbol, direction)
                    out.append({
                        "symbol": pos.instrument_id, "exchange": pos.exchange_id,
                        "action": direction, "offset": offset, "quantity": vol,
                        "pricetype": "LIMIT" if price is not None else "MARKET",
                        "price": price if price is not None else 0,
                    })
            return out

        legs = session.call(_legs)
        if not legs:
            return {"status": "success", "message": "No open positions to close"}, 200
        placed, failures = [], []
        for leg in legs:
            label = f"{leg['exchange']}.{leg['symbol']}({leg['offset']}:{leg['quantity']})"
            try:
                res, body, oid = place_order_api(leg, auth_token)
            except Exception as exc:
                failures.append((label, str(exc), 502))
                continue
            if res.status == 200 and oid:
                placed.append((label, str(oid)))
            else:
                failures.append((label, body.get("message") or "order failed", 504 if res.status == 504 else 502))

        def _confirm():
            api = session.api
            deadline = time.time() + 8
            pending = {oid: label for label, oid in placed}
            done = {}
            while pending:
                for oid in list(pending):
                    order = _get_order(api, oid)
                    if order is not None and (order.is_error or order.status == "FINISHED"):
                        done[oid] = order
                        del pending[oid]
                if not pending or time.time() >= deadline:
                    break
                api.wait_update(deadline=min(deadline, time.time() + 0.3))
            for oid in pending:
                done[oid] = _get_order(api, oid)
            return done

        confirmed = session.call(_confirm) if placed else {}
        succeeded = 0
        for label, oid in placed:
            o = confirmed.get(oid)
            if o is None:
                failures.append((label, "confirmation timeout", 504))
            elif o.is_error:
                failures.append((label, o.last_msg or "order rejected", 502))
            elif o.status == "FINISHED" and int(o.volume_left or 0) == 0:
                succeeded += 1
            elif o.status == "FINISHED":
                failures.append((label, f"finished with volume_left={o.volume_left}", 502))
            else:
                failures.append((label, "confirmation timeout", 504))

        if failures:
            only_timeout = all(code == 504 for _, _, code in failures)
            msg = f"Closed {succeeded} of {len(legs)} legs; failures: " + "; ".join(f"{l}: {m}" for l, m, _ in failures)
            return _err_pair(msg, 504 if only_timeout else 502)
        return {"status": "success", "message": f"Confirmed close of {succeeded} position orders"}, 200
    except TqTimeoutError as exc:
        return _err_pair(str(exc) or "TqSdk timeout", 504)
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
                "price": None if o.price_type == "ANY" else _num(o.limit_price),
                "average_price": _num(o.trade_price),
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
            multipliers = {}
            rows = []
            for p in vals:
                key = (p.exchange_id, p.instrument_id)
                if key not in multipliers:
                    q = api.get_quote(f"{p.exchange_id}.{p.instrument_id}")
                    vm = _num(getattr(q, "volume_multiple", None))
                    multipliers[key] = int(vm) if vm and vm > 0 else None
                lot_size = multipliers[key]
                for side, qty, avg, pnl in (
                    ("BUY", int(p.pos_long or 0), p.position_price_long, p.position_profit_long),
                    ("SELL", int(p.pos_short or 0), p.position_price_short, p.position_profit_short),
                ):
                    if qty <= 0:
                        continue
                    avg_f = _num(avg)
                    pnl_f = _num(pnl)
                    rows.append({
                        "symbol": p.instrument_id, "exchange": p.exchange_id,
                        "quantity": qty if side == "BUY" else -qty, "netqty": qty if side == "BUY" else -qty,
                        "qty": qty, "action": side, "product": "NRML", "producttype": "NRML",
                        "average_price": avg_f, "pnl": pnl_f,
                        "net_value": avg_f * qty if avg_f is not None else None,
                        "margin": _num(p.margin), "lot_size": lot_size,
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
            out = []
            for t in vals:
                px = _num(t.price)
                out.append({
                    "orderid": str(t.order_id), "trade_id": str(t.trade_id),
                    "symbol": t.instrument_id, "exchange": t.exchange_id,
                    "action": t.direction, "quantity": int(t.volume), "qty": int(t.volume),
                    "average_price": px, "price": px,
                    "product": "MIS", "producttype": "MIS",
                    "timestamp": int((t.trade_date_time or 0) // 10**9),
                })
            return out

        return {"status": "success", "data": session.call(_fetch)}
    except Exception as exc:
        return {"status": "error", "message": str(exc)}


def get_holdings(auth):
    return {"status": "error", "message": "CN TqSdk holdings are not available for this account; query positions instead"}
