import time

from broker.cntqsdk.api.contract_map import clean_float
from broker.cntqsdk.api.tq_session import get_session


def get_margin_data(auth_token):
    session = get_session(auth_token=auth_token)
    if session is None:
        raise RuntimeError("No active TqSdk session; please log in to CN TqSdk")

    def _fetch():
        def _fmt(value):
            num = clean_float(value)
            return f"{num:.2f}" if num is not None else None

        session.api.wait_update(deadline=time.time() + 0.5)
        acc = session.api.get_account()
        collateral = getattr(acc, "collateral", 0)
        unrealized = getattr(acc, "float_profit", 0)
        realized = getattr(acc, "close_profit", 0)
        return {
            "availablecash": _fmt(getattr(acc, "available", None)),
            "collateral": _fmt(collateral),
            "m2munrealized": _fmt(unrealized),
            "m2mrealized": _fmt(realized),
            "utiliseddebits": _fmt(getattr(acc, "margin", 0)),
        }

    return session.call(_fetch)
