from datetime import datetime, timedelta
from broker.tushare.api.ts_client import call, get_token


def authenticate_broker(code=None):
    tok = get_token()
    if not tok:
        return None, "Please configure your Tushare Token in Broker Configuration for Tushare Pro"
    try:
        end = datetime.now().date()
        start = end - timedelta(days=10)
        rows = call("daily", {"ts_code": "600000.SH", "start_date": start.strftime("%Y%m%d"), "end_date": end.strftime("%Y%m%d")}, token=tok)
        if not rows:
            return None, "Tushare daily verification returned no data for this token"
        return tok, None
    except Exception as exc:
        return None, str(exc)
