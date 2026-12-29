from broker.cnhistory.database.master_contract_db import contract_row, upsert_contracts
STOOQ_SYMBOLS = [
    "AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "META", "BRK-B", "LLY", "V",
    "AVGO", "JPM", "WMT", "XOM", "MA", "UNH", "COST", "HD", "PG", "NFLX",
    "JNJ", "CRM", "BAC", "ORCL", "CVX", "KO", "AMD", "PEP", "ADBE", "MRK",
    "TMO", "CSCO", "ACN", "MCD", "ABBV", "LIN", "INTU", "IBM", "QCOM", "GE",
    "CAT", "TXN", "VZ", "DIS", "PM", "GS", "SPY", "QQQ", "DIA", "IWM",
]


def master_contract_download(*args, **kwargs):
    return upsert_contracts([contract_row(s, "US", s, s, 1, "EQUITY") for s in STOOQ_SYMBOLS])
