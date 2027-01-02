<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/python-strategy 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# Python 策略托管契约、下单安全与纯分析模板

## 1. Kit 引擎块约定（当用户以带 kit 的模板为底时）

上游标准模板文件结构是「顶部配置 + `signals(df)` + 固定 kit 引擎块（从 `# openalgo-strategy-kit 1.0.1 BEGIN` 到文件尾）」。

- `signals(df)` 接收**已收盘 K 线**组成的 `pd.DataFrame`（最旧在前，含 `open/high/low/close/volume`，有持仓量时含 `oi`），返回同 `index` 的 `pd.DataFrame`，可含以下布尔列（缺省列视为 False）：
  `long_entry`、`long_exit`、`short_entry`、`short_exit`。
- kit 在每根 K 线收盘时按 `long_entry`/`short_entry` 发 `smart_order` 市价单，按出场信号平仓；`signals()` 内**不得读取未来 bar**（只能用 `df` 当前行与历史行滚动计算，例如不要写 `df["close"].shift(-1)`）。
- kit 已接好的能力（不要在上方重复造一套）：
  - 止损（`STOP_LOSS_PCT`/`STOP_LOSS_POINTS`）、止盈（`TARGET_*`）、追踪止损（`TRAIL_*`）与日亏损/日盈利/日交易次数上限（`MAX_LOSS_PER_DAY` 等）委托给 OpenAlgo 原生风险引擎（`services/risk`）。
  - 券商持仓对账：启动时及每 30 秒读取该 `SYMBOL`+`PRODUCT` 的真实持仓，自动认领别处开出的同合约仓位、遗忘已平仓位。
  - 实时价优先走 WebSocket、报价接口兜底；单线程决策避免信号出场与止损出场同时触发；自动打印订单去向是 Sandbox 还是实盘券商。
- 可定义在 kit 上方的钩子：`resolve_symbol(client, cfg)`（启动时解析合约，如期货换月）、`run_live()`（替代 K 线引擎，用于期权或定时任务）、`NO_BACKTEST_REASON`（声明不适合历史回测的原因）。kit 提供给上方使用的辅助函数：`connect`、`check_connection`、`check_calendar`、`pick_expiry`、`futures_symbol`、`instrument`、`Prices`、`smart_order`、`flatten`、`broker_position`、`make_risk`、`step_risk`、`pause`、`STOP`、`log`。

## 2. 平仓安全的数学与 `smart_order` 语义

`smart_order(action, quantity, position_size, ...)` 中 `position_size` 是「账户当前目标/已有持仓参考量」语义参数，各券商插件与 Sandbox 的处理表会导致：

| 账户当前状态 | 调用 | 实际结果 |
|:--|:--|:--|
| 持多 10 | `action="SELL", quantity=10, position_size=0` | 平掉多仓 10，净仓 0 |
| 已空仓 0（被别人先平） | `action="SELL", quantity=10, position_size=0` | **开出空仓 -10** |

因此任何自己写的平仓代码（不走 kit `flatten()` 时）必须发 **`quantity=0, position_size=0`** 的反向平仓指令，让服务端根据当前真实持仓计算应平数量；平仓前先查 `get_position_book` / `get_open_position` 核对。写下单相关 MCP 或 SDK 调用后若超时，**绝不盲目重发**（`retry_safe: false`），先用 `get_order_book`/`get_order_status`/`get_trade_book` 查单。

## 3. 静态契约自检清单（代替上游未释放的 `validate.py`）

用 `Read` 读回策略文件逐条确认：

1. 顶部 docstring 写清标的、周期、方向与策略逻辑；无 `input()`、无 `sys.argv` 参数依赖、无写死在文件里的 `API_KEY = "..."`。
2. `API_KEY` 与 `HOST` 从环境变量读取；启动检查 `if not API_KEY: raise SystemExit(...)`。
3. import 只含标准库、`pandas`、`numpy`、`openalgo`（及本地环境确认已装的 `requests`/`httpx`）；无 `talib`/`vectorbt`/`sklearn`/`xgboost`。
4. 有 `if __name__ == "__main__":` 入口；`signal.signal(signal.SIGTERM, ...)` 回调里只设置停止标志（不做复杂网络下单，因为 Windows 强杀不跑回调，且信号处理器内做 IO 容易死锁）；等待用分段 `time.sleep(0.5)` 配合停止标志或 kit 的 `pause(seconds)`。
5. 所有下单调用的字面参数合法：`action` 为 `"BUY"`/`"SELL"`、`product` 为 `"CNC"`/`"MIS"`/`"NRML"`、`pricetype`/`priceType` 按 SDK 真实签名（调用 `openalgo` SDK 前可在释放环境用 Python `inspect.signature` 只读核对 `openalgo` 包方法签名，不凭记忆猜参数名，如 `price_type` vs `pricetype`）。用 OpenAlgo Python SDK 前优先 `Read` 或检索 `<MiniApp根>/app/` 里 SDK 封装（`sdk/` 或 `openalgo` 包目录）确认函数签名。
6. `EXCHANGE` 与合约实际交易所一致（国内期货如 `SHFE`、`DCE`、`CZCE`、`INE`、`CFFEX`），`PRODUCT` 在该券商支持的范围内（期货常用 `NRML` 或 `MIS`，勿照搬股票 `CNC`）。
7. `signals(df)` 无负向 `shift`、无全样本 `rolling` 之外的居中窗口（`center=True` 会偷看未来）。
8. 交易时间常量已按 **IST** 标注换算来源（北京时间 − 2.5 小时）。

## 4. 单级别量价时空纯分析策略模板（不下单、不跨级别）

适用场景：用户希望 `/python` 托管一个脚本，定时在**指定单个级别**（下面示例 `INTERVAL = "5m"`）计算量价时空状态并写到本地 JSON 文件，供 Agent 或界面读取。**本脚本不调用任何下单接口、不生成买卖信号、不做跨级别收敛**。它直接通过 OpenAlgo 原生 REST `/api/v1/history` 与 `/api/v1/quote`（用环境注入的 `OPENALGO_API_KEY` 与后端根地址）拉取该合约本级别真实数据。

以下源码可直接保存为 `<MiniApp根>/app/data/strategy-master/level_context_5m.py` 并经 `/python` 上传运行（文件名与内部配置对应修改）：

```python
"""单级别量价时空分析托管脚本：只算状态写 JSON，不下单、不做跨级别收敛。
/python 上传时交易所须与 EXCHANGE 一致；调度时间按 IST 填写。
状态输出落点：app/data/strategy-state/<STRATEGY_NAME>.json（app/data 在重释放白名单保留）。
"""
import json
import math
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import requests

API_KEY = os.getenv("OPENALGO_API_KEY", "")
HOST = (os.getenv("HOST_SERVER") or os.getenv("OPENALGO_HOST") or "").rstrip("/")
STRATEGY_NAME = "level_context_5m"
SYMBOL = "rb2605"           # 改成目标合约代码（先用 MCP search_instruments 核实）
EXCHANGE = "SHFE"           # 改成该合约真实交易所
INTERVAL = "5m"             # 只分析这一个级别：1m 3m 5m 15m 30m 1h D
HISTORY_DAYS = 10
EMA_FAST, EMA_SLOW, ATR_LEN = 20, 60, 14
LOOP_SECONDS = 30           # 循环间隔（秒），分段睡眠以便及时响应停止

IST = timezone(timedelta(hours=5, minutes=30))
OUT_PATH = Path("data") / "strategy-state" / f"{STRATEGY_NAME}.json"
_stop = False


def handle_stop(signum, frame):
    global _stop
    _stop = True


def ema(series, length):
    return series.ewm(span=length, adjust=False).mean()


def build_snapshot(df, source):
    close = df["close"].astype(float)
    high = df["high"].astype(float)
    low = df["low"].astype(float)
    prev_close = close.shift(1)
    tr = pd.concat([(high - low), (high - prev_close).abs(), (low - prev_close).abs()], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1 / ATR_LEN, adjust=False).mean()
    ef, es = ema(close, EMA_FAST), ema(close, EMA_SLOW)
    last = df.iloc[-1]

    # 数据缺口如实标 null，绝不补零
    oi_val = None
    if "oi" in df.columns and pd.notna(last["oi"]) and float(last["oi"]) > 0:
        oi_val = float(last["oi"])
    vol_val = float(last["volume"]) if "volume" in df.columns and pd.notna(last["volume"]) else None

    missing = []
    if oi_val is None:
        missing.append("oi_missing")
    if vol_val is None:
        missing.append("volume_missing")
    if len(df) < EMA_SLOW:
        missing.append(f"warmup_bars_{len(df)}_lt_{EMA_SLOW}")

    trend_state = "undetermined"
    if not missing or "oi_missing" in missing:
        if len(df) >= EMA_SLOW and pd.notna(ef.iloc[-1]) and pd.notna(es.iloc[-1]):
            trend_state = "up" if ef.iloc[-1] > es.iloc[-1] else ("down" if ef.iloc[-1] < es.iloc[-1] else "flat")

    payload = {
        "symbol": SYMBOL,
        "exchange": EXCHANGE,
        "interval": INTERVAL,
        "asof_ist": datetime.now(IST).isoformat(),
        "last_bar_time": str(df.index[-1]),
        "close": float(last["close"]),
        "ema_fast": float(ef.iloc[-1]) if pd.notna(ef.iloc[-1]) else None,
        "ema_slow": float(es.iloc[-1]) if pd.notna(es.iloc[-1]) else None,
        "atr": float(atr.iloc[-1]) if pd.notna(atr.iloc[-1]) else None,
        "oi": oi_val,
        "volume": vol_val,
        "delta": None,  # /api/v1/history 标准 OHLCV 不直接给逐笔主动买卖；需要 delta 时由 Agent 经 MCP/专用数据链读取
        "trend_structure": trend_state,
        "data_status": "ok" if not missing else "partial:" + ",".join(missing),
        "source": source,
        "note": "单级别量价时空状态描述，非买卖信号；跨级别收敛归交易多 Agent 会话。",
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT_PATH.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(OUT_PATH)


def fetch_closed_bars():
    now = datetime.now(timezone.utc)
    start = (now - timedelta(days=HISTORY_DAYS)).strftime("%Y-%m-%d")
    end = now.strftime("%Y-%m-%d")
    resp = requests.post(
        f"{HOST}/api/v1/history",
        json={"apikey": API_KEY, "symbol": SYMBOL, "exchange": EXCHANGE, "interval": INTERVAL, "start_date": start, "end_date": end},
        timeout=15,
    )
    resp.raise_for_status()
    body = resp.json()
    if isinstance(body, dict) and body.get("status") not in (None, "success"):
        raise RuntimeError(f"history 返回异常: {body}")
    rows = body.get("data", body) if isinstance(body, dict) else body
    df = pd.DataFrame(rows)
    if df.empty:
        raise RuntimeError("history 返回空数据")
    df["timestamp"] = pd.to_datetime(df["timestamp"], unit="s", utc=True)
    df = df.set_index("timestamp").sort_index()
    # 丢弃尚未走完的最后一根形成中 K 线
    step = pd.Timedelta(minutes=5) if INTERVAL == "5m" else pd.Timedelta(minutes=1)
    if not df.empty and (now - df.index[-1].to_pydatetime()) < step:
        df = df.iloc[:-1]
    return df.dropna(subset=["open", "high", "low", "close"])


def main():
    import signal
    if not API_KEY:
        raise SystemExit("缺少 OPENALGO_API_KEY：请先完成 OpenAlgo /setup 并在 /apikey 生成 API Key")
    global HOST
    if not HOST:
        raise SystemExit("缺少 OPENALGO_HOST/HOST_SERVER：请确认由 /python 托管启动，或后端运行端口已配置")
    signal.signal(signal.SIGINT, handle_stop)
    signal.signal(signal.SIGTERM, handle_stop)
    while not _stop:
        try:
            df = fetch_closed_bars()
            if not df.empty:
                build_snapshot(df, HOST)
                print(f"[{datetime.now(IST).isoformat()}] snapshot ok close={df['close'].iloc[-1]} bars={len(df)}", flush=True)
        except Exception as exc:
            print(f"[{datetime.now(IST).isoformat()}] snapshot error: {type(exc).__name__}: {exc}", flush=True)
        for _ in range(int(LOOP_SECONDS * 2)):
            if _stop:
                break
            time.sleep(0.5)


if __name__ == "__main__":
    main()
```

使用说明：
- 示例中的周期步长写死了 5m/1m 简化判断；如果改 `INTERVAL` 为其它周期（如 `15m`、`30m`、`1h`、`D`），同步把 `step` 改为对应的 `pd.Timedelta(...)`（或按交易所 session 收盘表精确判断最后一根是否已收盘），防止把未走完的 K 线当成已收盘 K 线计算。
- 示例不写死 `127.0.0.1:5000`，完全依赖 `/python` 注入的 `OPENALGO_HOST`。若后端启动时环境未设 `OPENALGO_HOST` 导致后端默认补了 `:5000` 而真实端口不是 5000（读取 `<MiniApp根>/openalgo-runtime.json` 的 `port` 核对），在顶部 `HOST` 解析里允许从 `openalgo-runtime.json` 读取真实端口覆盖（路径相对 `app/` 为 `../openalgo-runtime.json`），不要把 key 写进文件。
- 想拿主动买卖 `delta` 与盘口估算序列时，用 Agent 侧 MCP `get_historical_data`（若该版本接口返回 `oi`/`delta` 字段）或 `quant-analysis` 技能里的口径说明；不要在脚本里自己拿买卖成交价倒推伪造历史 `delta`。
