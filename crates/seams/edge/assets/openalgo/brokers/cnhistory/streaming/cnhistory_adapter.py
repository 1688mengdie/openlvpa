import os
import threading
import time

from broker.cnhistory.api.data import fetch_snapshots
from websocket_proxy.base_adapter import BaseBrokerWebSocketAdapter

_MODE_NAMES = {1: "LTP", 2: "QUOTE", 3: "DEPTH"}


class CnhistoryWebSocketAdapter(BaseBrokerWebSocketAdapter):
    def __init__(self, use_shared_zmq=False, shared_publisher=None):
        super().__init__(use_shared_zmq=use_shared_zmq, shared_publisher=shared_publisher)
        self.auth_token = None
        self.subscriptions = {}
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread = None
        self._poll_interval = float(os.getenv("CN_QUOTES_POLL_INTERVAL", "2"))

    def initialize(self, broker_name, user_id, auth_data=None):
        self.broker_name = broker_name
        self.user_id = user_id
        self.auth_token = (auth_data or {}).get("auth_token", "cn-public-session")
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
                self._thread = threading.Thread(target=self._poll_loop, daemon=True, name="CNQuotesPoll")
                self._thread.start()

    def _poll_loop(self):
        while not self._stop_event.is_set():
            with self._lock:
                subs = list(self.subscriptions)
            if subs:
                pairs = sorted({(s, e) for s, e, _ in subs})
                try:
                    snaps = fetch_snapshots(pairs)
                except Exception as exc:
                    self.logger.warning(f"CN quote poll failed: {exc}")
                    snaps = {}
                now_ms = int(time.time() * 1000)
                for symbol, exchange, mode in subs:
                    raw = snaps.get((symbol, exchange))
                    if not raw:
                        continue
                    data = {
                        "symbol": symbol,
                        "exchange": exchange,
                        "mode": mode,
                        "timestamp": now_ms,
                        "ltp": raw["ltp"],
                        "ltt": now_ms,
                        "volume": raw["volume"],
                        "open": raw["open"],
                        "high": raw["high"],
                        "low": raw["low"],
                        "close": raw["prev_close"],
                        "last_trade_quantity": raw.get("last_trade_quantity", 0),
                        "last_quantity": raw.get("last_trade_quantity", 0),
                        "average_price": 0,
                        "total_buy_quantity": 0,
                        "total_sell_quantity": 0,
                    }
                    if mode == 3:
                        data["oi"] = raw["oi"]
                        data["upper_circuit"] = raw.get("upper_circuit", 0)
                        data["lower_circuit"] = raw.get("lower_circuit", 0)
                        data["depth"] = {"buy": raw["bids"], "sell": raw["asks"]}
                    topic = f"{exchange}_{symbol}_{_MODE_NAMES[mode]}"
                    self.publish_market_data(topic, data)
            self._stop_event.wait(self._poll_interval)
