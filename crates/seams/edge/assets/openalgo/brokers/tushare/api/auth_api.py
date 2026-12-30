from datetime import datetime, timedelta
from broker.tushare.api.ts_client import call, get_token


def authenticate_broker(code=None):
    tok = get_token()
    if not tok:
        return None, "Please configure your Tushare Token in Broker Configuration for Tushare Pro"
    try:
        end = datetime.now().date()
        start = end - timedelta(days=10)
        rows = call("trade_cal", {"exchange": "SSE", "start_date": start.strftime("%Y%m%d"), "end_date": end.strftime("%Y%m%d")}, "cal_date,is_open", token=tok)
        if not rows:
            return None, "Tushare trade_cal metadata request returned no calendar rows for this token"
        return tok, None
    except Exception as exc:
        return None, str(exc)
