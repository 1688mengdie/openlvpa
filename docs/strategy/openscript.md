# OpenScript 编写、回测与部署指南

OpenScript 是 OpenAlgo 原生内置的图表脚本语言，支持在浏览器编辑器编写、编译并部署指标（Study）与策略（Strategy）。本文对齐上游官方 `docs/openscript.md`、`blueprints/openscript.py` 与前端 `openscriptFiles.ts` 的真实契约。

## 1. 落盘目录与文件结构

脚本与运行配置均落在后端 `app/` 目录下（`<MiniApp根>` = `%APPDATA%\openbitfun\data\miniapps\openalgo`）：

| 内容 | 绝对路径 |
|:--|:--|
| 脚本源码 | `<MiniApp根>/app/strategies/openscript/<名称>.oscript` |
| 编译产物 | `<MiniApp根>/app/strategies/openscript/<名称>.oscript.program.json`（canonical JSON 指令数据，含 `source.hash` SHA-256 校验） |
| 部署运行配置 | `<MiniApp根>/app/strategies/openscript_run_configs.json` |
| 定时调度配置 | `<MiniApp根>/app/strategies/openscript_runner_schedules.json` |
| 运行日志 | `<MiniApp根>/app/log/strategies/` |

文件名约束：名称不超过 64 个字符，首字符须为字母或数字，其余可含字母、数字、点 `.`、横线 `-`、下划线 `_`；源码大小上限 **256 kB**（`openscriptFiles.ts:437–456`）。

**重释放会被清理**：`strategies/openscript/` 目录、`openscript_run_configs.json` 与 `openscript_runner_schedules.json` 都不在 `builtin/mod.rs:196` 的 `KEEP = [".env", "data", "db", "keys", "storage.json"]` 里，也不在 `app/strategies/indicators/` 豁免内。**自写 OpenScript 脚本的权威母本必须另存到 `<MiniApp根>/app/data/openscript-master/`（`app/data/` 在 `KEEP` 内保留）或外部仓库**，重释放后再拷回 `app/strategies/openscript/` 并在编辑器打开编译保存。详见 [目录与备份](../remote-i18n-ops/directories-and-backup.md)。

## 2. 语法契约：版本头是 `version 1`

OpenScript **不是 Pine Script**，首行版本声明写 **`version 1`**（不是 `//@version=5`），下单指令是内建函数 `buy(...)`、`close()` 等，**没有 `strategy.entry` / `strategy.exit` 关键字**。源码以 `text/plain` 提供，编译在浏览器完成，产物是声明式指令数据 JSON，由服务端 Python 解释器按指令集执行。

### Study（研究指标）骨架

```text
version 1
study("My Study", overlay = true)
length = input(20, "Length")
average = sma(close, length)
plot(average, "Average", aqua)
```

### Strategy（策略）骨架

```text
version 1
strategy("My Strategy", overlay = true, qty = 1)
fast = ema(close, 9)
slow = ema(close, 21)
plot(fast, "Fast", aqua)
plot(slow, "Slow", orange)
if crossUp(fast, slow)
    buy(qty = 1)
if crossDown(fast, slow)
    close()
```

可用内建元素包括 `input(...)` 参数声明、`sma`/`ema` 等序列函数、`crossUp`/`crossDown` 条件判断、`plot` 绘图，以及 `buy(qty = ...)`、`close()` 等交易指令（完整内建函数以编辑器自动补全与上游 `docs/openscript.md` 为准）。

## 3. 编辑器、编译与保存

1. 打开 OpenAlgo **`/charts`** 图表页，点右侧 **`Scripts`** 面板 → **`New script`**，选择 **Study** 或 **Strategy** 模板。
2. 按 `Ctrl+S` 保存：浏览器先在本地编译源码，编译通过后把源码和编译出的 `program` JSON 一起提交服务端落盘（`.oscript` + `.oscript.program.json`）。
3. **编译失败时的行为**：源码仍会保存，但**不会生成新的有效 `.program.json`**，服务端运行器因此不能运行这份脚本。看编辑器下方的**带行号诊断信息**修改语法。
4. **哈希一致性**：服务端校验 `program` 内记录的源码 hash 与 `.oscript` 源文本是否一致；若不一致（例如手改了文件），保存会返回冲突/拒绝（HTTP 409 类响应），在编辑器重新编译保存即可。
5. 切换脚本时未保存的修改保留在浏览器草稿里（点 `discard` 才会丢弃草稿）。

## 4. Study / Strategy / Run on chart / Deploy 的边界

| 动作 | 作用对象 | 做什么 | 是否发真实/模拟单 | 是否常驻服务端进程 |
|:--|:--|:--|:--|:--|
| **Add to chart** | Study | 作为指标叠加在主图（`overlay = true`）或副图绘制 | 否 | 否 |
| **Run on chart**（或 Backtest 面板 **Run backtest**） | Strategy | 仅对当前图表已加载的标的、周期与日期范围的历史 K 线回测，画 plots/fills，输出 summary、equity、drawdown、trades | **否**，不发任何券商或模拟委托单 | 否 |
| **Deploy** | Strategy | 在 `Strategies` 面板点 `Deploy a strategy`，选定合约、交易所、`interval`、`product`（限 `CNC`/`NRML`/`MIS`）与 `inputs`，点 Deploy 保存部署设置 | 保存本身不下单 | 否（只保存设置，尚未启动） |
| **Start live** / **Start in sandbox** | 已 Deploy 的 Strategy | 启动服务端 Python runner（`openscript_host/openscript_runner.py`）持续按新 K 线执行脚本交易指令 | **是**，按下文全局 Analyzer/Live 模式走原生下单链 | **是**，服务端进程独立于浏览器标签页存活 |

### 部署运行要点

- **下单目的地由全局 Analyzer 开关决定**：看界面的 Live/Analyzer badge。Analyzer（`analyze` 模拟）模式下进模拟沙盒记账；切到 Live 模式下发给实盘券商（内部调 `/api/v1/*` 下单接口，runner 不传 `force_live`）。下单前务必确认右上角模式徽章，先开 Analyzer 模拟验证。
- **数量按整手（units/lots）**：服务端 runner 只接受整数手数/单位下单，拒绝按金额或净值百分比 sizing 的订单。
- **合约与周期不可原地改**：修改部署的标的或周期应视为一次新部署。
- **inputs 启动时读取**：改部署参数 `inputs` 后须重启该部署才会生效。
- **运行比浏览器标签页活得久**：关闭网页或刷新页面**不会**停止服务端部署的策略。

### 生命周期按钮语义

- **Pause**：结束运行进程，**保留账户已有持仓不平仓**。
- **Stop**（界面弹确认）：调 `POST /close/<deployment>` 平掉本部署持仓并停止运行（兼容旧路由 `/stop/` 只是 pause 的别名，不要指望它平仓）。
- **Remove**：只删除已停止部署的配置与调度记录，**不平仓**。删配置前先确认持仓已处理。
- **运行中切换模式保护**：若持仓期间全局 Analyzer/Live 目的地发生切换，runner 会拒发下一笔订单并停止运行，要求人工核对持仓与目的地后再处理（`docs/openscript.md:354–358`）。

## 5. 沙箱安全模型与路由边界

- **无网络、无文件、无 DOM**：语言本身没有 HTTP 请求、读写本地文件、DOM 或任意 API 名称调用能力；脚本只能通过内建指令发标准交易/绘图动作（`docs/openscript.md:76–82`）。
- **指令数据解释执行**：`.program.json` 是声明式指令数据而非 JS 代码，服务端 Python runner 按固定指令集解释执行；页面 CSP 禁 `unsafe-eval`（`openscript.py:36–38`）。
- **鉴权路由**：部署运行管理接口挂在已登录会话保护下的 `/openscript/runner` 路径（变更请求需 CSRF），**不是公开 API Key 路由 `/api/v1/*`**。
- 与自定义 JS 指标的根本区别见 [自定义指标机制](./custom-indicators.md)（JS 指标非沙箱、全权限运行）。

### 定时调度契约

在部署调度配置中设置 24 小时制 `HH:MM` 时间、运行日 `days`（三字母星期缩写如 `"mon"`, `"tue"`，默认周一至周五）与 `stop_time`：

- 时区与 Python 策略一致，**硬编码 IST（`Asia/Kolkata`，UTC+5:30）**，比北京时间慢 2.5 小时，换算方法与夜盘跨日星期规则见 [Python 策略托管文档](./python-strategies.md) 第 4 节。
- `stop_time` 必须**晚于** `start_time`（按 IST 比较），否则调度无法正确触发。
- 调度还会结合交易所节假日历跳过休市日。

## 6. 常见报错与排查

| 现象 | 根因与处理 |
|:--|:--|
| 目录有 `.oscript` 但没有对应 `.program.json` | 上次保存编译未通过；回编辑器查看行号诊断，修正语法后 `Ctrl+S` 重新编译保存 |
| 保存失败 / 返回 409 冲突 | `.program.json` 里 `source.hash` 与源码文本不匹配（如外部手改文件未重编）；在编辑器内重新编译并保存 |
| `Run on chart` 有信号但账户没单 | 正常现象：`Run on chart` 只是历史回测，本来就不下单；要下单须显式 `Deploy` 后 `Start` |
| `Start live` 失败或一直不下单 | 依次检查：右上角 Live/Analyzer badge 是否符合预期、OpenAlgo 券商会话是否已登录有效、`product` 是否在 `CNC`/`NRML`/`MIS`、数量是否为正整数手、inputs 是否已在重启部署后刷新 |
| 改了 inputs 没反应 | inputs 只在启动时读取，修改后须停止并重新 `Start` 该部署 |
| 点 `Pause` 或 `Remove` 后持仓还在 | `Pause` 与 `Remove` 本来就不平仓；确认风险后使用 `Stop`（Close and stop）或手动平仓 |
| 定时调度不触发 | 检查时间是否误填成北京时间（应按 IST 减 2.5 小时）、`stop_time` 是否早于 `start_time`、当日是否交易所节假日（用 `get_holidays`/`check_holiday` 核对） |
| 升级后脚本不见了 | 重释放清理了 `app/strategies/openscript/`；从 `app/data/openscript-master/` 母本备份复制回去并重新编译保存 |

## 相关文档

- [Python 策略托管与单级别策略指南](./python-strategies.md)
- [自定义 JS 指标机制](./custom-indicators.md)
- [多 Agent 量化交易全链路实操](../agent/multi-agent-trading-workflow.md)
- [免责声明](../../DISCLAIMER.md)
