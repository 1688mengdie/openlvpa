---
name: python-strategy
description: 编写、移植或排查由 OpenAlgo /python 页面托管运行的单文件 Python 策略。适用于编写单级别量价时空分析脚本、配置止损止盈与日内风控参数、排查托管策略未交易/未止损/启动即退或进程停止异常等问题。
---

# OpenAlgo `/python` 托管 Python 策略

`/python` 托管策略的本质是**单文件 Python 脚本**：`/python` 页面只接收文件名、上传的 `.py` 文件、交易所（决定调度日历）与定时启停计划；后端把文件放进 `strategies/scripts/`，用 OpenAlgo 自带的 Python 解释器、以 `app/` 为工作目录拉起子进程运行。

## 成品中的目录契约与进程事实（先读再写）

设 OpenAlgo MiniApp 释放根目录为 `<MiniApp根>`（默认 `%APPDATA%\openbitfun\data\miniapps\openalgo`），后端运行时工作目录（cwd）是 `<MiniApp根>/app`：

| 项 | 真实路径与规则 |
|:--|:--|
| 策略运行目录 | `<MiniApp根>/app/strategies/scripts/<name>.py`（单个 `.py` 文件不超过 1 MB） |
| 配置文件 | `<MiniApp根>/app/strategies/strategy_configs.json`（由 `/python` 界面维护，不要手工并发改它） |
| 运行日志 | `<MiniApp根>/app/log/strategies/`（stdout/stderr 合并写入，日志时间戳按 **IST** 打印） |
| 解释器 | `<MiniApp根>/python/python.exe`（Windows 由后端 `get_python_executable()` 拉起，无窗口子进程） |
| 重释放行为 | **内置 MiniApp 重释放不会清理或覆盖 `app/strategies/scripts/` 与 `app/strategies/strategy_configs.json`**：重释放同步守卫对 `app/strategies/` 整个第一层目录子树以及任意层级名为 `strategy_configs.json` 的文件直接跳过（只复制覆盖未跳过的文件、不删除多余文件）；`app/data/` 同样在跳过保留范围内（仅 `app/strategies/indicators/` 下内置 `sixiang.js`、`qiankun.js` 在同步后被强制覆写）。策略脚本与配置不会因重释放丢失，外部备份仅用于防误删、手动清空 MiniApp 目录或磁盘故障 |

为便于版本管理与容灾：**权威母本可放在 `<MiniApp根>/app/data/strategy-master/<name>.py`**（可用 `app/data/strategy-master/README.md` 记录各脚本的 `/python` 上传名与交易所参数），通过 `/python` 页面 Add Strategy 上传/同步到 `app/strategies/scripts/`。不要直接往 `strategies/scripts/` 塞文件就宣称已在 `/python` 注册运行——`/python` 只运行它配置表里登记并启动的条目。

### 后端实际注入子进程的环境变量（核对自 `blueprints/python_strategy.py`）

- `STRATEGY_ID`、`STRATEGY_NAME`、`OPENALGO_STRATEGY_EXCHANGE`（`/python` 上传表单里选的交易所，经规范化）。
- `OPENALGO_API_KEY`：后端从该策略 `user_id` 对应的 API Key 记录注入。**若用户尚未在 `/setup` 建号或未生成 API Key，可能注入为空**——脚本开头必须检查 `if not API_KEY: raise SystemExit("缺少 OPENALGO_API_KEY，请先在 OpenAlgo /apikey 生成 API Key")`，不要带着空 key 默默跑然后报一堆 401。
- `OPENALGO_HOST`：后端 `setdefault("OPENALGO_HOST", ...)` 注入或继承后端进程环境。脚本连接地址写成：
  ```python
  API_KEY = os.getenv("OPENALGO_API_KEY", "")
  HOST = os.getenv("HOST_SERVER") or os.getenv("OPENALGO_HOST", "")
  ```
  **不要写死 `http://127.0.0.1:5000`**：OpenLVPA MiniApp 后端端口由 `openalgo-runtime.json` 的 `port` 字段决定（可能顺延）。若 `HOST` 为空或连不上，读取 `<MiniApp根>/openalgo-runtime.json` 里的实际 `port` 拼 `http://127.0.0.1:<port>`，并核对脚本拿到的端口与正在运行的后端一致。不要把 API Key 明文硬编码进 `.py` 文件（文件会被复制传播）。

### 停止与时区的平台硬事实

- **调度时区硬编码 IST（印度标准时间，UTC+5:30），比北京时间（UTC+8）慢 2.5 小时**！`/python` 的 `start_time`/`stop_time` 与脚本内 `"HH:MM"` 交易窗口都按 IST 解释。北京时间 09:30 对应 IST 07:00；若要在中国商品期货 09:00–10:15（北京时间）交易，对应 IST 是 **06:30–07:45**。务必把换算后的 IST 时间明确写给用户确认，且要求 `stop_time` 晚于 `start_time`。
- **Windows 下点 Stop 直接强杀进程**：`terminate_process_cross_platform`/`terminate_popen_safely` 在 Windows 上 `Popen.terminate()` 即 `TerminateProcess`，**没有 5 秒优雅退出窗口**，`signal.SIGTERM` 回调、`atexit`、`CLOSE_ON_STOP` 平仓逻辑和最后一行日志**都不会执行**。所以：
  - 绝不能依赖「停止脚本时自动平仓」保护持仓——仓位状态以券商/账户为准，需要平仓由用户在界面或经确认下单。
  - 不要用长 `time.sleep(...)` 卡住循环；分段睡眠或用 SDK/kit 提供的可中断等待（kit 内是 `pause(seconds)`，收到停止信号返回 `True`）。

## 本技能的边界与验证诚实性

- 上游技能附带的辅助脚本 `_host.py`、`kit.py`、`validate.py`、`rehearse.py`、`backtest.py`、`kit_sync.py` **已随本内置技能原样释放在 `references/helpers/` 目录**；但 OpenAlgo 51 个 MCP 工具里没有「编译/校验/试运行 Python 策略」工具，脚本也**不会在宿主里自动执行**。这些脚本经 `_host.py` 按上游仓库目录层级定位宿主源码常量：`SKILL` 取脚本所在目录，`REPO` 取 `SKILL.parents[2]`，模板与 `.env` 等按 `REPO` 相对路径查找。若在 `references/helpers/` 原位直接运行，`REPO` 会指向错误层级而失败。需要实跑时，先把这 6 个 `.py` 拷到 `<MiniApp根>/app/.claude/skills/python-strategy/` 目录层级下（使 `REPO` 解析到 `<MiniApp根>/app`，并把模板放入对应 `references` 结构或向 `kit_sync.py` 显式传文件路径），再用 `<MiniApp根>/python/python.exe` 以 `<MiniApp根>/app` 为工作目录运行并显式传策略 `.py` 路径。各脚本性质不同：`validate.py` 为静态契约检查，`rehearse.py` 在本地 guard 拦截下单，`backtest.py` 会拉取历史行情回放（`--source api|db`），`kit_sync.py --check` 只比对模板引擎块。未实际运行绝不编造结果。
- 你可以做的真实验证（按本地可用条件如实说明做了哪一步）：
  1. **静态契约自检**（用原生 `Read` 复读文件 + 按 `references/contract.zh-CN.md` 清单逐项核对导入、SDK 参数、平仓姿势、入口保护等）。
  2. **Python 语法检查**：若需用本机 Python 做纯语法编译检查（`python -m py_compile <文件>` 或 `ast.parse`），只检查语法与导入是否存在于标准库/本地环境，**不要在非托管目录乱启动会连真实账户下单的策略进程**。
  3. **历史回测**：纯信号函数 `signals(df)` 可用 `mcp__openalgo__get_historical_data` 拉真实历史 K 线在本地 Python 里回放计算（核对无未来函数），或衔接 `backtesting` 技能说明 `openalgo.backtest` 本地回放口径；回测计入手续费与滑点，亏损如实报告。
  4. **Analyzer 模拟验证**：部署前用 `mcp__openalgo__analyzer_status` 核实当前全局是否处于 Analyzer 模拟档（`analyze_mode == 1` / `mode` 为模拟），向用户明确说明当前订单会进模拟撮合还是真实券商；上实盘必须经用户明确确认。

## 本整合包的策略定位纪律（0.2 定标）

- **单级别策略只做单级别量价时空分析，不输出直接买卖交易信号，不在单个策略代码内写多级别收敛或跨级别交易决策**。跨级别收敛与交易决策由交易多 Agent 会话军团沿会话链路完成。
- 如果用户要的是「托管一个行情分析脚本，产出当前级别的量价时空状态供 Agent 读取」，用 `references/contract.zh-CN.md` 里的**纯分析模板**：只计算并输出状态 JSON（写到 `app/data/strategy-state/<name>.json`），不下任何订单；缺 `oi`/`delta` 字段时写 `null` 并标注 `data_status`，绝不补零。
- 如果用户明确要传统自动交易托管策略（如 EMA 交叉），仍须：止损/止盈/追踪止损/日亏损上限走 OpenAlgo 原生风险引擎（`services/risk`，kit 已封装 `make_risk`/`step_risk`，不要另写第二套风控评估器），并遵守下面的文件契约与全部陷阱规则。

## 托管策略文件契约（写 `/python` 脚本必须满足）

1. **单文件自包含**，文件名小写字母加下划线（如 `ema_cross_v1.py`）。不附带旁路配置文件、不收命令行参数、不调 `input()`。
2. **参数全部集中在文件顶部**：`/python` 上传界面**没有参数表单**（只有名称、文件、交易所、调度时间）。标的 `SYMBOL`、交易所 `EXCHANGE`、产品 `PRODUCT`、周期 `INTERVAL`、手数 `LOTS`/`QUANTITY`、方向、风控百分比、进出场时间窗口（IST）、指标周期等全部以顶层常量写在文件开头，并在注释或文档里说明改参数要改文件顶部。
3. **只使用 OpenAlgo 服务端/内置 Python 环境已有的包**：标准库、`pandas`、`numpy`、`requests`（或 `httpx` 按安装环境）与 `openalgo` SDK（含 `from openalgo import ta`）。**禁止引入 `vectorbt`、`talib`（TA-Lib）、`sklearn`、`xgboost` 等未安装依赖**；`openalgo.ta` 已覆盖常用均线、MACD、RSI、ATR、交叉判断等指标。
4. **必须有 `if __name__ == "__main__":` 主入口守卫**（便于被回测代码 import 时不自动启动实盘循环），处理键盘中断，日志用 `print(..., flush=True)` 输出到 `/python` 日志。
5. **只用已收盘 K 线做决策**：按每根 K 线结束时间判定收盘（不同数据源对「最新一根是否包含形成中 K 线」行为不同），启动时不追单历史旧信号、等下一根收盘。
6. **持仓状态以券商/账户为准**：不在 `strategies/scripts/` 旁边写本地状态文件（该目录被所有策略共享）；启动及定期（如每 30 秒）读取账户真实持仓。同一 `symbol` + `product` **只跑一个策略**——持仓是全账户共享的，两个策略或手动同向/反向交易会互相接管对方的仓位数量。
7. **连接信息走环境变量**：`OPENALGO_API_KEY`、`OPENALGO_HOST`（见上文环境变量节），不在文件里写死端口或明文 key。
8. **指数与交易标的区分**：`*_INDEX`（如 `NSE_INDEX`、`BSE_INDEX`、`MCX_INDEX` 及各类指数代码）只供看行情不可直接下单，交易用对应期货或期权合约。合约搜索先用 `mcp__openalgo__search_instruments` 核实代码与交易所（国内期货显式传 `SHFE`/`DCE`/`CZCE`/`INE` 等真实交易所，不要沿用默认 `NSE`）。

## 常见陷阱速查

- **`smart_order` 平仓数量写错会反向开仓**（见 `references/contract.zh-CN.md` 详细算式）：持多 10 手时 `action="SELL", quantity=10, position_size=0` 平掉 10 手；但若手动或券商已先平掉，账户已空仓时同样的调用会**卖出开空 10 手**（所有券商插件和 Sandbox 都遵循这张表）。**唯一安全的平仓写法是 `quantity=0, position_size=0`**（由后端按当前实际持仓计算平仓量）。不要把网上流传的 `openalgo-execution-skills` 里 `quantity=10, position_size=0` 平仓写法照搬进来。
- **Supertrend 方向反直觉**：`ta.supertrend` 返回方向列中 **`-1` 代表上涨趋势、`+1` 代表下跌**；`ta.crossover` 返回的是 `numpy` 数组而非 `pandas.Series`（用 `pd.Series(..., index=df.index)` 对齐索引）。
- **日线决策时点与 session 最后一根**：日线策略在收盘前 `DECISION_TIME`（上游模板默认 15:20 IST，国内期货按对应收盘前 IST 时点调整）用当前快照合成当日 bar 决策，收盘后下单会被交易所拒单。session 最后一根 K 线信号在实盘收盘后才触发会被拒，而在隔日持仓回测里会算到次日开盘成交——两种结果差异要向用户解释清楚。
- **Kit 使用边界**：上游 `templates/` 里的策略下半段（从 `# openalgo-strategy-kit <ver> BEGIN` 到文件尾）是同一套固定引擎块，若从用户已有 kit 模板改写，**只改 `BEGIN` 上方的配置区与 `signals(df)`（或时间驱动型策略的 `run_live()`），不动 BEGIN 以下引擎代码**；不要凭记忆手搓半套 kit。`references/contract.zh-CN.md` 给出了 `signals(df)` 列契约与可用钩子清单。

## 交付与上线步骤（交给用户在 `/python` 操作）

1. 把母本保存到 `<MiniApp根>/app/data/strategy-master/<name>.py`（或用户指定草稿路径），告知绝对路径。
2. 打开 OpenAlgo MiniApp → **`/python`** → **Add Strategy**：选择该 `.py` 文件、填写策略名称，**选择正确的交易所**（必须与脚本 `EXCHANGE` 一致；kit 会检测上传交易所与脚本 `EXCHANGE` 不符并告警）。
3. 填写调度计划（已换算为 **IST**，周一至周五或按品种实际交易日；核对节假日可用 `mcp__openalgo__check_holiday`）。
4. 上传后在列表里点启动前先确认右上角全局 **Analyzer / Live** 徽章（可用 `mcp__openalgo__analyzer_status` 复核），模拟验证期间保持 Analyzer 模式。
5. 启动后查看 `/python` 日志（或 `app/log/strategies/` 下对应日志文件）确认连接成功、K 线收盘判断正常、无 traceback；停止按钮在 Windows 强杀进程不平仓，提醒用户检查账户残留持仓。

---
来源：翻译整理自 OpenAlgo `.claude/skills/python-strategy`（`SKILL.md`、`templates/ema_crossover.py` 配置段及 `blueprints/python_strategy.py` 环境注入事实核对），许可证 AGPL-3.0-only；已剔除 Claude Code 私有 `allowed-tools`，上游 `templates/` 与辅助 `.py` 已原样收入 `references/templates/` 与 `references/helpers/`（辅助脚本不在宿主里自动执行；实跑前置目录层级要求见「本技能的边界与验证诚实性」），路径与端口对齐 OpenLVPA MiniApp 释放契约。

## 参考资料与示例索引（完整上游原文与中文导读）

- `SKILL.md` 正文为中文操作指南；`references/` 下同时收录完整上游 `reference/` 原文与全部示例/模板代码（文件首行保留来源与 `AGPL-3.0-only` 声明），以及带 `.zh-CN.md` 后缀的中文导读整理。用原生 `Read` 按需读取下列相对路径。

- [`references/contract.zh-CN.md`](references/contract.zh-CN.md)
- `helpers/` 目录（6 个文件）：
  - [`references/helpers/_host.py`](references/helpers/_host.py)
  - [`references/helpers/backtest.py`](references/helpers/backtest.py)
  - [`references/helpers/kit.py`](references/helpers/kit.py)
  - [`references/helpers/kit_sync.py`](references/helpers/kit_sync.py)
  - [`references/helpers/rehearse.py`](references/helpers/rehearse.py)
  - [`references/helpers/validate.py`](references/helpers/validate.py)
- `templates/` 目录（1 个文件）：
  - [`references/templates/ema_crossover.py`](references/templates/ema_crossover.py)
