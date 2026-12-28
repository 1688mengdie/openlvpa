import os
import time

import requests
from sqlalchemy import Column, Float, Index, Integer, Sequence, String, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from broker.cnhistory.api.cn_common import EXTRA_ETFS, FUT_PRODUCT_EXCHANGE, INDICES

Base = declarative_base()


class SymToken(Base):
    __tablename__ = "symtoken"
    id = Column(Integer, Sequence("symtoken_id_seq"), primary_key=True)
    symbol = Column(String, nullable=False, index=True)
    brsymbol = Column(String, nullable=False, index=True)
    name = Column(String)
    exchange = Column(String, index=True)
    brexchange = Column(String, index=True)
    token = Column(String, index=True)
    expiry = Column(String)
    strike = Column(Float)
    lotsize = Column(Integer)
    instrumenttype = Column(String)
    tick_size = Column(Float)
    __table_args__ = (Index("idx_symbol_exchange", "symbol", "exchange"),)


def _session():
    db_url = os.environ["DATABASE_URL"]
    engine = create_engine(db_url, connect_args={"check_same_thread": False} if db_url.startswith("sqlite") else {})
    Base.metadata.create_all(bind=engine)
    return sessionmaker(autocommit=False, autoflush=False, bind=engine)()


def _fetch_all_a_shares():
    rows = {}
    url = "https://push2.eastmoney.com/api/qt/clist/get"
    headers = {"User-Agent": "Mozilla/5.0"}
    for fs in ("m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048", "b:MK0021,b:MK0022,b:MK0023,b:MK0024"):
        for pn in range(1, 80):
            try:
                r = requests.get(
                    url,
                    params={"pn": pn, "pz": 100, "po": 1, "np": 1, "fltt": 2, "invt": 2, "fs": fs, "fields": "f12,f13,f14"},
                    headers=headers, timeout=12,
                )
                r.raise_for_status()
                data = r.json().get("data") or {}
            except Exception:
                break
            diff = data.get("diff") or []
            if not diff:
                break
            for d in diff:
                code = str(d.get("f12", "")).strip()
                mkt = d.get("f13")
                if not code:
                    continue
                ex = "SH" if mkt == 1 else ("BJ" if code.startswith(("4", "8", "92")) else "SZ")
                rows[(code, ex)] = (code, ex, d.get("f14") or code)
            total = data.get("total") or 0
            if pn * 100 >= total:
                break
            time.sleep(0.05)
    return rows.values()


def master_contract_download():
    rows = {}

    def add(symbol, exchange, name, brsymbol, lotsize, itype):
        rows[(symbol, exchange)] = {
            "symbol": symbol, "brsymbol": brsymbol, "name": name,
            "exchange": exchange, "brexchange": exchange, "token": f"{exchange}:{symbol}",
            "expiry": None, "strike": 0.0, "lotsize": lotsize,
            "instrumenttype": itype, "tick_size": 0.01,
        }

    for code, ex, name, brsym in INDICES:
        add(code, ex, name, brsym, 100, "INDEX")
    for code, ex in EXTRA_ETFS:
        add(code, ex, code, f"{'sh' if ex == 'SH' else 'sz'}{code}", 100, "EQUITY")
    for code, ex, name in _fetch_all_a_shares():
        add(code, ex, name, f"{'sh' if ex == 'SH' else 'bj' if ex == 'BJ' else 'sz'}{code}", 100, "EQUITY")
    for prod, ex in FUT_PRODUCT_EXCHANGE.items():
        add(f"{prod}0", ex, prod, f"{prod}0", 1, "FUT")

    sess = _session()
    try:
        sess.query(SymToken).delete()
        sess.bulk_insert_mappings(SymToken, list(rows.values()))
        sess.commit()
    except Exception:
        sess.rollback()
        raise
    finally:
        sess.close()
    return len(rows)
