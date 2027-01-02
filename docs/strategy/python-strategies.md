# Python 策略托管与单级别量价时空实现指南

OpenAlgo 原生提供 `/python` 策略托管功能：把 Python 脚本交给后端托管子进程运行，支持手动启停、日志查看与定时调度。本文说明其真实落盘路径、配置契约、调度时区规则，并给出与 OpenLVPA「单级别分析归策略、跨级别收敛归军团」定位一致的最小实现骨架。

## 1. 页面入口与目录契约

- 页面入口：OpenAlgo 前端 **`/python`**（新建 `/python/new`、编辑 `/python/<id>/edit`、日志 `/python/<id>/logs`、调度 `/python/<id>/schedule`、说明 `/python/guide`，见 `blueprints/react_app.py:637–664` 与 `blueprints/python_strategy.py:61`）。在 MiniApp 界面直接打开对应页面即可，走原生会话与桥链。
- 后端进程工作目录（cwd）为 `<MiniApp根>/app`，Python 策略蓝图里用相对路径定义目录（`python_strategy.py:244–246`）：

| 项 | 相对 `app/` 路径 | 绝对落点（`<MiniApp根>` = `%APPDATA%\openbitfun\data\miniapps\openalgo`） |
|:--|:--|:--|
| 策略脚本目录 `STRATEGIES_DIR` | `strategies/scripts/` | `<MiniApp根>/app/strategies/scripts/`（不是 MiniApp 根下的 `strategies/`） |
| 策略配置 `CONFIG_FILE` | `strategies/strategy_configs.json` | `<MiniApp根>/app/strategies/strategy_configs.json`（在 `strategies/` 根下，不在 `scripts/` 里） |
| 运行日志目录 | `log/strategies/` | `<MiniApp根>/app/log/strategies/` |

- 上传文件契约：仅 `.py` 文件，大小上限 **1 MB**。界面可选 `exchange`（默认 `"NSE"`，`python_strategy.py:370`），该字段决定节假日历与交易时段判断，国内期货应改为对应交易所代码（如 `SHFE`）。

## 2. `strategy_configs.json` 字段结构

源码构造写入处（`python_strategy.py:2053–2060, 2261–2273`）：顶层是以策略唯一 id 为键的对象，每个值字段如下：

```json
{
  "<策略id>": {
    "name": "rb-15m-state",
    "file_path": "strategies/scripts/rb_15m_state.py",
    "file_name": "rb_15m_state.py",
    "exchange": "SHFE",
    "is_running": false,
    "is_scheduled": true,
    "created_at": "<创建时间>",
    "user_id": "<创建用户id>",
    "schedule_start": "06:45",
    "schedule_stop": "12:00",
    "schedule_days": ["mon", "tue", "wed", "thu", "fri"]
  }
}
```

注意：`schedule_start`、`schedule_stop` 与 `schedule_days` **按 IST（印度标准时间）解释**，不是北京时间，详见下一节。正常管理优先在 `/python` 界面操作；手改 JSON 前先停止对应策略。

## 3. 进程隔离与托管生命周期

- **启动**：后端用独立子进程拉起脚本：`subprocess.Popen([sys.executable, "-u", file_path], ...)`（`python_strategy.py:584–587`，另见 `L900, L910`）。`sys.executable` 就是 MiniApp 自带的托管解释器 `<MiniApp根>/python/python.exe`，子进程继承后端环境变量（含 `FLASK_PORT`）。
- **进程隔离**：策略在独立 Python 进程里跑，不共享 Flask 进程内存；它通过 OpenAlgo 原生 `/api/v1/*` HTTP 接口或 `openalgo` Python 客户端与本实例后端通信，不直接读写后端内存对象。
- **Windows 无黑窗与停止**：Windows 下子进程带 `CREATE_NEW_PROCESS_GROUP` 与 `STARTUPINFO`（`STARTF_USESHOWWINDOW` 隐藏窗口，`python_strategy.py:599–604`）；父后端本身以 `CREATE_NO_WINDOW` 启动、无可见控制台，不会弹出黑色窗口。停止时先 `terminate()`，必要时 `taskkill /F /T /PID <pid>` 只清理**该策略自己的进程树**（`L1242–1246, L1257`）；后端退出钩子也只清理已登记的 `is_running` 策略 PID，**不强杀 MCP 或其它无关 Python 进程**。
- **生命周期操作**：在 `/python` 列表点启动/停止看 `is_running`，在日志页查看 `log/strategies/` 输出；删除策略会移除其配置项。

## 4. 调度时区规则：硬编码 IST（UTC+5:30）

源码依据（`blueprints/python_strategy.py`）：

- `L64`：`IST = pytz.timezone("Asia/Kolkata")`
- `L315–316`：`BackgroundScheduler(daemon=True, timezone=IST, ...)`
- `L325, L2037, L2047`：`CronTrigger(..., timezone=IST)`（`L2033` 注释明确调度时间按 IST 传入）

**结论**：调度时区硬编码为 `Asia/Kolkata`（IST = UTC+5:30），既不取服务器本地时区，**也不能通过页面或配置参数改成北京时间**。IST 比北京时间（UTC+8）**慢 2.5 小时**：页面里填的时间 = 目标北京时间 − 2.5 小时。

### 北京时间 → IST 调度时间换算对照表

| 北京时间（UTC+8） | 页面填写 IST 时间 | 国内场景参考 |
|:--|:--|:--|
| 08:45 | 06:15 | 商品期货开盘前准备 |
| 09:00 | 06:30 | 国内商品期货日盘开盘 |
| 09:15 | 06:45 | 金融期货/部分集合竞价后 |
| 10:15 | 07:45 | 商品期货第一节收盘附近 |
| 10:30 | 08:00 | 商品期货第二节开盘 |
| 13:30 | 11:00 | 国内下午开盘 |
| 15:00 | 12:30 | 国内日盘收盘 |
| 21:00 | 18:30 | 国内夜盘开盘（同日 IST） |
| 23:00 | 20:30 | 夜盘第一段结束（同日 IST） |
| 次日 01:00 | 前一日 22:30 | 跨午夜夜盘（注意星期归属） |

### 夜盘跨日星期规则

`schedule_days`（`mon`～`sun`）同样按 **IST 星期**判断：

- 北京周一 21:00 开盘的夜盘，在 IST 是**周一 18:30** 开始（`schedule_days` 勾 `mon`）。
- 北京周二 00:30 的行情，对应 IST **周一 22:00**，在调度器中仍属 IST 的周一晚间，不是周二。
- 若希望覆盖北京周一 21:00 至周二 01:00 夜盘，应按 IST 周一 `18:30`～`22:30` 设定窗口；跨午夜且 `schedule_stop` 早于 `schedule_start` 的场景按上游 `CronTrigger` 语义核对（上游按起止 `HH:MM` 生成触发器，不把结束早于开始自动当成跨日单窗口），必要时拆成两个不跨 IST 午夜的调度段。改动后在 `/python/<id>/schedule` 页核对下次触发时间显示。

## 5. 单级别量价时空策略实现指南

本原则与 [多 Agent 量化交易全链路](../agent/multi-agent-trading-workflow.md) 一致，口径参考《策略实现指南》（本机研究参考件 `E:/lvpa-baselines/canon-final/策略实现指南.md` L1–25、L6817–6831，其权威基准为《理论总纲》v14-final 与《量化总纲》v14.2-final）：

1. **策略内部只做单级别量价时空状态计算与过滤**：计算本级别的方向折线/结构状态、量、持仓变化 `P = ΔOI`、主动买卖 `N = delta`、`JD = P + N` / `JK = P - N`、关键价位与时空位置。
2. **跨级别收敛与交易决策归多 Agent 会话军团**：不应将多周期共振决策、仓位审批或交易决策写入单个托管 Python 脚本。脚本可把自己的单级别状态摘要写到 `app/data/` 下的状态文件供会话军团读取，由军团分析席/收敛席汇总研判。
3. **NULL 传播与 `data_status` 纪律**：沿用《策略实现指南》的统一信封思想（`meta.params` 回显参数、`data_status: list[str]` 记录缺失与异常原因）：
   - `oi` 非有限或非正（`<= 0`）视为缺失，`P`/`JD`/`JK` 输出 `None`（JSON `null`），不补 `0`；
   - `delta` 缺失时输出 `null`，并在 `data_status` 写明原因；若是天勤盘口价差估算值，标注 `delta_source: "quote_rule_estimated"`，真实逐笔标注 `"taker"`/`"real"`；
   - 严禁跨交易所/跨合约 OI 差分制造假 `P`。
4. **接口边界**：只调本实例 OpenAlgo 原生 `/api/v1/*`（例如 `/api/v1/history`），端口用托管环境变量 `FLASK_PORT` 动态拼接，**绝不写死端口、绝不使用已拆除的旧 orderflow 旁路或旧本地代理端口**。

### 最小 Python 单级别状态骨架（对齐原生托管契约）

把下面脚本保存为 `rb_15m_state.py`（放 `app/strategies/scripts/` 运行）。它不直接下单，只计算本级别量价时空状态并写状态 JSON 到保留目录 `app/data/strategy-state/`，供军团会话或外部程序读取：

```python
import json
import os
from pathlib import Path

import requests

SYMBOL = "rb2605"
EXCHANGE = "SHFE"
INTERVAL = "15m"
BARS = 120

# 后端托管子进程继承后端环境，openalgo_start.py 设置 os.environ["FLASK_PORT"]
port = os.environ.get("FLASK_PORT")
base_url = f"http://127.0.0.1:{port}" if port else None
# API Key 自行从本地私有文件（如 app/data/ 下不入库的私有 json）读取或设置环境变量，勿硬编码提交仓库
api_key = os.environ.get("OPENALGO_API_KEY", "")

state_dir = Path("data") / "strategy-state"
state_dir.mkdir(parents=True, exist_ok=True)
out_path = state_dir / f"{SYMBOL}_{INTERVAL}_state.json"


def compute_level_state(bars: list[dict]) -> dict:
    data_status: list[str] = []
    closes = [b.get("close") for b in bars if b.get("close") is not None]
    volumes = [b.get("volume") for b in bars if b.get("volume") is not None]

    ois = [b.get("oi") if isinstance(b.get("oi"), (int, float)) and b["oi"] > 0 else None for b in bars]
    deltas = [b.get("delta") if isinstance(b.get("delta"), (int, float)) else None for b in bars]

    p = None
    n = deltas[-1] if deltas else None
    if len(ois) >= 2 and ois[-1] is not None and ois[-2] is not None:
        p = ois[-1] - ois[-2]
    else:
        data_status.append("oi missing or non-positive on latest bars; P=null")

    if n is None:
        data_status.append("delta missing; N=null (not zero-filled)")
        delta_source = None
    else:
        delta_source = "source_field_check_required"

    jd = (p + n) if (p is not None and n is not None) else None
    jk = (p - n) if (p is not None and n is not None) else None

    ma20 = (sum(closes[-20:]) / 20) if len(closes) >= 20 else None
    last_close = closes[-1] if closes else None

    return {
        "symbol": SYMBOL,
        "exchange": EXCHANGE,
        "interval": INTERVAL,
        "level_only": True,
        "last_close": last_close,
        "ma20": ma20,
        "P": p,
        "N": n,
        "JD": jd,
        "JK": jk,
        "delta_source": delta_source,
        "meta": {"params": {"interval": INTERVAL, "bars": BARS, "ma_len": 20}},
        "data_status": data_status,
        "note": "单级别量价时空状态，非买卖交易信号；跨级别收敛由多 Agent 会话军团完成",
    }


def main() -> None:
    data_status = []
    raw_bars = []
    if not base_url:
        data_status.append("FLASK_PORT env missing; cannot resolve native base URL")
    else:
        resp = requests.post(
            f"{base_url}/api/v1/history",
            json={
                "apikey": api_key,
                "symbol": SYMBOL,
                "exchange": EXCHANGE,
                "interval": INTERVAL,
            },
            timeout=20,
        )
        body = resp.json()
        if body.get("status") == "success" and isinstance(body.get("data"), list):
            raw_bars = body["data"][-BARS:]
        else:
            data_status.append(f"native /api/v1/history returned non-success status: {body.get('status')}")

    result = compute_level_state(raw_bars) if raw_bars else {
        "symbol": SYMBOL,
        "exchange": EXCHANGE,
        "interval": INTERVAL,
        "level_only": True,
        "P": None,
        "N": None,
        "JD": None,
        "JK": None,
        "meta": {"params": {"interval": INTERVAL, "bars": BARS}},
        "data_status": data_status or ["no bars returned"],
        "note": "数据不可得，全部置 null，不补零不伪造",
    }
    out_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
```

说明：`/api/v1/history` 的原生入参为 `apikey`、`symbol`、`exchange`、`interval`（日线用 `"D"`）以及可选 `start_date`/`end_date`；历史 K 线是否逐根返回 `oi`/`delta` 取决于上游接口与本地数据源落库字段。若接口 bar 不带 `oi`/`delta`，骨架会自动把 `P/JD/JK` 置 `None` 并写入 `data_status`，而非生成虚假数据——此时应在单级别分析席中用图表四象/乾坤指标同源数据或原生行情接口补充核实。若未来在脚本内加入下单逻辑，先在 Analyzer 模拟模式（`analyze`）充分验证，并遵守 [免责声明](../../DISCLAIMER.md) 与人工确认纪律。

## 6. 重释放保留规则与原文件备份

内置 MiniApp 重释放（`seed_openalgo_runtime` 调用 `openalgo_sync_tree`）同步 `app/` 前检查 `openalgo_user_path` 守卫，命中守卫的路径跳过复制覆盖（且同步本身只复制覆盖、不删除目标多余文件）：

- **守卫保护目录**：`app/` 下第一层目录 `db`、`data`、`log`、`logs`、`keys`、`strategies` 整个子树跳过（因此 `strategies/scripts/`、`strategies/openscript/`、`strategies/indicators/` 全部跳过；但同步结束后 `sixiang.js`、`qiankun.js` 两个内置文件会被显式强制覆写）。
- **守卫保护文件**：任意层级文件名为 `.env`、`saved_keys`、`storage.json`、`strategy_configs.json`，`app/` 根级以 `.env` 开头的文件，以及后缀为 `.db`/`.duckdb`/`.sqlite`/`.sqlite3`/`-wal`/`-shm`/`-journal`/`.log` 的文件。
- **受保护不被覆盖**：`app/strategies/scripts/` 下自写脚本与 `app/strategies/strategy_configs.json`（以及 OpenScript 目录与运行配置，见 [OpenScript 指南](./openscript.md)）**重释放均不覆盖**。

**备份建议（容灾可选）**：自写策略与 `strategy_configs.json` 放在 `app/strategies/` 原运行位即受守卫保护，不必为了防重释放而迁走。外部备份是可选容灾措施——建议定期把重要脚本与配置备份到 MiniApp 目录之外的独立 git 仓库或私有目录（`app/data/` 下也可作长期归档位），仅在误删、手动重置整个 MiniApp 目录或磁盘故障时用于恢复。更完整的目录契约见 [目录与备份](../remote-i18n-ops/directories-and-backup.md)。

## 相关文档

- [OpenScript 脚本指南](./openscript.md)
- [自定义 JS 指标机制](./custom-indicators.md)
- [多 Agent 量化交易全链路实操](../agent/multi-agent-trading-workflow.md)
- [免责声明](../../DISCLAIMER.md)
