import os
import threading
import time

from broker._shared.cn_common import fetch_snapshots
from websocket_proxy.base_adapter import BaseBrokerWebSocketAdapter

_MODE_NAMES = {1: "LTP", 2: "QUOTE", 3: "DEPTH"}


class CnquotesWebSocketAdapter(BaseBrokerWebSocketAdapter):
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
        self.auth_token = (auth_data or {}).get("auth_token") or ""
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
                for symbol, exchange, mode in subs:
                    now_ms = int(time.time() * 1000)
                    try:
                        raw = snaps.get((symbol, exchange))
                        if not raw:
                            continue
                        buys = [b for b in (raw.get("bids") or []) if b.get("price")]
                        sells = [a for a in (raw.get("asks") or []) if a.get("price")]
                        bqtys = [b["quantity"] for b in buys if b.get("quantity") is not None]
                        aqtys = [a["quantity"] for a in sells if a.get("quantity") is not None]
                        frame_ts = raw.get("timestamp") or now_ms
                        data = {
                            "symbol": symbol,
                            "exchange": exchange,
                            "mode": mode,
                            "timestamp": frame_ts,
                            "ltp": raw.get("ltp"),
                            "ltt": frame_ts,
                            "volume": raw.get("volume"),
                            "open": raw.get("open"),
                            "high": raw.get("high"),
                            "low": raw.get("low"),
                            "close": raw.get("prev_close"),
                            "last_trade_quantity": raw.get("last_trade_quantity"),
                            "last_quantity": raw.get("last_trade_quantity"),
                            "average_price": raw.get("average_price"),
                            "total_buy_quantity": sum(bqtys) if bqtys else None,
                            "total_sell_quantity": sum(aqtys) if aqtys else None,
                        }
                        if mode in (2, 3):
                            data["oi"] = raw.get("oi")
                        if mode == 3:
                            if raw.get("upper_circuit") is not None:
                                data["upper_circuit"] = raw["upper_circuit"]
                            if raw.get("lower_circuit") is not None:
                                data["lower_circuit"] = raw["lower_circuit"]
                            data["depth"] = {"buy": buys, "sell": sells}
                        topic = f"{exchange}_{symbol}_{_MODE_NAMES[mode]}"
                        self.publish_market_data(topic, data)
                    except Exception as exc:
                        self.logger.warning(f"CN quote frame failed for {exchange}:{symbol}: {exc}")
            self._stop_event.wait(self._poll_interval)