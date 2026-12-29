import os
import threading
import time

from broker.cntqsdk.api.data import BrokerData
from broker._shared import delta_est
from broker._shared.market_api import post_internal
from database.auth_db import get_auth_token
from websocket_proxy.base_adapter import BaseBrokerWebSocketAdapter

_MODE_NAMES = {1: "LTP", 2: "QUOTE", 3: "DEPTH"}


class CntqsdkWebSocketAdapter(BaseBrokerWebSocketAdapter):
    def __init__(self, use_shared_zmq=False, shared_publisher=None):
        super().__init__(use_shared_zmq=use_shared_zmq, shared_publisher=shared_publisher)
        self.auth_token = None
        self.user_id = None
        self.subscriptions = {}
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread = None
        self._poll_interval = float(os.getenv("CN_TQSDK_POLL_INTERVAL", "2"))

    def initialize(self, broker_name, user_id, auth_data=None, force=False, **kwargs):
        self.broker_name = broker_name
        self.user_id = user_id
        self.auth_token = (auth_data or {}).get("auth_token") or get_auth_token(user_id, bypass_cache=bool(force))
        return self._create_success_response("Initialized")

    def connect(self):
        self.auth_token = self.auth_token or get_auth_token(self.user_id, bypass_cache=True)
        if not self.auth_token:
            return self._create_error_response("NO_AUTH_TOKEN", "No valid auth token for user; log in to CN TqSdk first")
        self._start_thread()
        return self._create_success_response("Connected")

    def disconnect(self):
        self._stop_event.set()
        thread = self._thread
        if thread and thread.is_alive() and thread is not threading.current_thread():
            thread.join(timeout=5)
        self._thread = None
        with self._lock:
            self.subscriptions.clear()
        self.cleanup_zmq()
        return self._create_success_response("Disconnected")

    def subscribe(self, symbol, exchange, mode=2, depth_level=5):
        mode = int(mode)
        if mode not in _MODE_NAMES:
            return self._create_error_response("INVALID_MODE", "Mode must be 1, 2 or 3")
        with self._lock:
            self.subscriptions[(symbol, exchange, mode)] = depth_level
        self._start_thread()
        return self._create_success_response("Subscribed")

    def unsubscribe(self, symbol, exchange, mode=2):
        with self._lock:
            self.subscriptions.pop((symbol, exchange, int(mode)), None)
        return self._create_success_response("Unsubscribed")

    def _start_thread(self):
        with self._lock:
            if self._thread is None or not self._thread.is_alive():
                self._stop_event.clear()
                self._thread = threading.Thread(target=self._poll_loop, daemon=True, name="CntqsdkPoll")
                self._thread.start()

    def _quote(self, data, symbol, exchange):
        try:
            return data.get_quotes(symbol, exchange)
        except ValueError:
            body = post_internal("/lvpa-internal/market/quotes", {"symbol": symbol, "exchange": exchange, "broker": "cntqsdk", "name": self.user_id})
            return body.get("data") if body.get("status") == "success" else None

    def _depth(self, data, symbol, exchange):
        try:
            return data.get_depth(symbol, exchange)
        except ValueError:
            body = post_internal("/lvpa-internal/market/depth", {"symbol": symbol, "exchange": exchange, "broker": "cntqsdk", "name": self.user_id})
            return body.get("data") if body.get("status") == "success" else None

    def _poll_loop(self):
        while not self._stop_event.is_set():
            with self._lock:
                subs = list(self.subscriptions)
            token = get_auth_token(self.user_id, bypass_cache=True) or self.auth_token
            self.auth_token = token
            if subs and token:
                snaps = {}
                data = BrokerData(token)
                for s, e, _ in subs:
                    try:
                        snap = self._quote(data, s, e)
                        if snap:
                            snaps[(s, e)] = snap
                    except Exception as exc:
                        self.logger.warning(f"CntqsdkWebSocketAdapter quote poll failed: {exc}")
                try:
                    delta_est.record_tq_quotes([(s, e, snaps[(s, e)]) for s, e, _ in subs if snaps.get((s, e))])
                except Exception as exc:
                    self.logger.warning(f"CntqsdkWebSocketAdapter delta estimate failed: {exc}")
                now_ms = int(time.time() * 1000)
                for symbol, exchange, mode in subs:
                    raw = snaps.get((symbol, exchange))
                    if not raw:
                        continue
                    frame = {
                        "symbol": symbol, "exchange": exchange, "mode": mode, "timestamp": now_ms,
                        "ltp": raw["ltp"], "volume": raw["volume"], "open": raw["open"],
                        "high": raw["high"], "low": raw["low"], "close": raw["prev_close"],
                    }
                    if mode == 3:
                        try:
                            depth = self._depth(data, symbol, exchange)
                        except Exception as exc:
                            self.logger.warning(f"CntqsdkWebSocketAdapter depth fetch failed for {symbol}.{exchange}: {exc}")
                            continue
                        if not depth:
                            continue
                        frame["oi"] = raw["oi"]
                        frame["upper_circuit"] = raw.get("upper_circuit", 0)
                        frame["lower_circuit"] = raw.get("lower_circuit", 0)
                        frame["depth"] = {"buy": depth["bids"], "sell": depth["asks"]}
                        frame["total_buy_quantity"] = depth.get("totalbuyqty", 0)
                        frame["total_sell_quantity"] = depth.get("totalsellqty", 0)
                    topic = f"{exchange}_{symbol}_{_MODE_NAMES[mode]}"
                    self.publish_market_data(topic, frame)
            self._stop_event.wait(self._poll_interval)
