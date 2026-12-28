import time

from broker.cntqsdk.api.contract_map import clean_float
from broker.cntqsdk.api.tq_session import get_session


def get_margin_data(auth_token):
    session = get_session(auth_token=auth_token)
    if session is None:
        return {"status": "error", "message": "No active TqSdk session; please log in to CN TqSdk"}
    try:
        def _fetch():
            session.api.wait_update(deadline=time.time() + 0.5)
            acc = session.api.get_account()
            return {
                "status": "success",
                "availablecash": str(round(clean_float(acc.available), 2)),
                "collateral": "0",
                "m2mcash": str(round(clean_float(acc.margin), 2)),
                "netcash": str(round(clean_float(acc.balance), 2)),
                "account_mode": session.mode,
            }

        return session.call(_fetch)
    except Exception as exc:
        return {"status": "error", "message": str(exc)}
