from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts

FALLBACK = ["AAPL","MSFT","NVDA","AMZN","GOOGL","META","TSLA","AVGO","JPM","V","MA","UNH","XOM","JNJ","COST","WMT","PG","HD","NFLX","AMD","INTC","CRM","BAC","KO","PEP","TMO","CSCO","ACN","LIN","ORCL","ADBE","IBM","QCOM","TXN","AMGN","INTU","CAT","GE","GS","MRK","BLK","AXP","AMAT","BA","DIS","UBER","PLTR","PYPL","BKNG","LLY","VZ","T","CVX","WFC","C","MCD","SBUX"]

def master_contract_download(*args, **kwargs):
    return upsert_contracts([contract_row(s, 'US', s, s, 1, 'EQUITY') for s in FALLBACK])
