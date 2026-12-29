import os
import threading
import time

from broker.cngm.api.data import BrokerData
from websocket_proxy.base_adapter import BaseBrokerWebSocketAdapter

_MODE_NAMES = {1: "LTP", 2: "QUOTE", 3: "DEPTH"}


class CngmWebSocketAdapter(BaseBrokerWebSocketAdapter):
    def __init__(self, use_shared_zmq=False, shared_publisher=None):
        super().__init__(use_shared_zmq=use_shared_zmq, shared_publisher=shared_publisher)
        self.auth_token = None
        self.subscriptions = {}
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread = None
        self._poll_interval = float(os.getenv("CN_GM_POLL_INTERVAL", "2"))

    def initialize(self, broker_name, user_id, auth_data=None):
        self.broker_name = broker_name
        self.user_id = user_id
        self.auth_token = (auth_data or {}).get("auth_token")
        return self._create_success_response("Initialized")

    def connect(self):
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
                self._thread = threading.Thread(target=self._poll_loop, daemon=True, name="CngmPoll")
                self._thread.start()

    def _poll_loop(self):
        failures = 0
        while not self._stop_event.is_set():
            with self._lock:
                subs = list(self.subscriptions)
            delay = self._poll_interval
            if subs and self.auth_token:
                try:
                    data = BrokerData(self.auth_token)
                    uniq = {}
                    for s, e, _ in subs:
                        uniq[(s, e)] = data.get_quotes(s, e)
                    failures = 0
                except Exception as exc:
                    failures += 1
                    if failures == 1 or failures % 10 == 0:
                        self.logger.warning(f"Cngm quote poll failed: {exc}")
                    uniq = {}
                    delay = max(self._poll_interval, 5)
                now_ms = int(time.time() * 1000)
                for symbol, exchange, mode in subs:
                    raw = uniq.get((symbol, exchange))
                    if not raw:
                        continue
                    frame = {
                        "symbol": symbol, "exchange": exchange, "mode": mode,
                        "timestamp": now_ms, "ltp": raw["ltp"], "ltt": now_ms,
                        "volume": raw["volume"], "open": raw["open"], "high": raw["high"],
                        "low": raw["low"], "close": raw["prev_close"],
                        "last_trade_quantity": 0, "last_quantity": 0,
                        "average_price": 0, "total_buy_quantity": 0, "total_sell_quantity": 0,
                    }
                    if mode == 3:
                        frame["oi"] = raw["oi"]
                        frame["upper_circuit"] = raw.get("upper_circuit", 0)
                        frame["lower_circuit"] = raw.get("lower_circuit", 0)
                        try:
                            frame["depth"] = data.get_depth(symbol, exchange)
                        except Exception:
                            pass
                    topic = f"{exchange}_{symbol}_{_MODE_NAMES[mode]}"
                    self.publish_market_data(topic, frame)
            self._stop_event.wait(delay)
