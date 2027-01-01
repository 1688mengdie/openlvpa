import time

from broker.cntqsdk.api.contract_map import clean_float
from broker.cntqsdk.api.tq_session import get_session


def get_margin_data(auth_token):
    session = get_session(auth_token=auth_token)
    if session is None:
        raise RuntimeError("No active TqSdk session; please log in to CN TqSdk")

    def _fetch():
        session.api.wait_update(deadline=time.time() + 0.5)
        acc = session.api.get_account()
        collateral = getattr(acc, "collateral", 0)
        unrealized = getattr(acc, "float_profit", 0)
        realized = getattr(acc, "close_profit", 0)
        return {
            "availablecash": f"{clean_float(getattr(acc, 'available', None)):.2f}",
            "collateral": f"{clean_float(collateral):.2f}",
            "m2munrealized": f"{clean_float(unrealized):.2f}",
            "m2mrealized": f"{clean_float(realized):.2f}",
            "utiliseddebits": f"{clean_float(getattr(acc, 'margin', 0)):.2f}",
        }

    return session.call(_fetch)
