from broker.cnhistory.api.cn_common import fetch_snapshots, get_cached_history
from broker.cnhistory.api.data import BrokerData as _HistoryBrokerData, timeframe_map

__all__ = ["BrokerData", "timeframe_map", "fetch_snapshots"]


class BrokerData(_HistoryBrokerData):
    def get_history(self, symbol, exchange, interval, start_date, end_date):
        return get_cached_history(symbol, exchange, interval, start_date, end_date)
