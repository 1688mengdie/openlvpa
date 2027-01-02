# OpenAlgo 原生技能、工具与 Agent 转换映射

本文给出 OpenLVPA 把 OpenAlgo 内置技能、Agent 工具、提示词与新手资料转换进 OpenBitFun（NSH 2.0.0）原生体系的落点与源码事实。全部转换复用 OpenBitFun 原生技能、MCP、Agent 注册表与文件/命令工具，不自行实现技能加载、工具注册或旁路 HTTP 路由。

## 1. 内置技能承接与释放机制

### 1.1 原生内置技能链

- **编译期嵌入**：`openbitfun` 的 `src/crates/assembly/core/build.rs:2-6,29-59` 把 `src/crates/assembly/core/builtin_skills/` 下全部文件递归复制嵌入二进制（`collect_files` 不限扩展名），包含任意 `references/` 子目录下的 `.md`/`.py`/`.js`/`.oscript` 等附属文件，生成 `OPENBITFUN_EMBEDDED_SKILLS_DIR` 与 `BUILTIN_SKILLS_BUNDLE_HASH`。
- **合成注入路径**：种子源目录为 `crates/seams/edge/assets/builtin_skills/`，种子合成阶段铺入 `.lvpa/src/crates/assembly/core/builtin_skills/`（成品根下的 `src/crates/assembly/core/builtin_skills/`），随上游 `build.rs` 一并嵌入。
- **运行期释放**：`src/crates/assembly/core/src/agentic/tools/implementations/skills/builtin.rs:173-291,299-364` 的 `ensure_builtin_skills_installed` 按 bundle hash 把技能释放到 `user_skills_dir()/.system`。Windows 默认精确落点为 `%APPDATA%\openbitfun\skills\.system\<技能目录名>\`：用户技能根由 `path_manager.rs:216-230` `user_skills_dir()` 固定取 `dirs::data_dir()`（`%APPDATA%`）拼接 `data_namespace()/skills`，不读 `self.user_root` 也不随 `OPENBITFUN_USER_ROOT` 变化；内置技能释放到其下 `.system/<技能目录名>/`（`builtin.rs:173-180`），首次技能扫描懒释放写入。附属文件按原字节写出；bundle hash 相同时跳过，变更时自动更新释放。
- **Agent 读取方式**：`SKILL.md` 由原生 `Skill` 工具加载；`references/` 下全部文件释放后也是用户磁盘上的真实文件（`builtin.rs` `sync_dir` 逐文件原字节写出），具备文件工具的会话可用原生 `Read` 读取，量化子席自身未配 `Read` 时也可经 `Skill` 加载正文与契约要点。
- **frontmatter 契约**：内置 `SKILL.md` 方言为 `AgentSkills`，frontmatter 只写 `name`（必须与目录名相同）和 `description`。不写 `allowed-tools`、`context`、`agent`、`paths` 等 Claude 专属字段。

### 1.2 OpenAlgo 上游技能注册事实

OpenAlgo 原料 `.claude/skills/` 下共有 **19** 个技能目录。上游运行时技能注册表 `services/agent/skills/registry.py` 的 `SKILLS` 只显式注册 **3** 个：`openscript`、`flow-builder`、`backtesting`（`SkillSpec` 指向 `.claude/skills/<name>`）；另外 **16** 个目录并未注册进 `SKILLS`，也不存在「其余 16 个由宿主直接读目录」的运行时注册链。本项目从中选取 **5** 个面向量化交易的技能（上述 3 个加 `python-strategy`、`chart-indicator`）全部转换为 OpenBitFun 原生内置技能（见 §1.3），其余 **14** 个工程/CI/宿主专属技能明确剔除（清单与依据见 §2，5+14=19，恰好覆盖上游 19 个目录）。

### 1.3 本次铺入的 9 个内置技能

9 个技能目录与上游 NSH 自带 16 个内置技能零重名，全部经上述原生链释放。

| 技能目录名（`name`） | 类别 | 来源 | 转换后目录内容与参考文件构成 |
|:--|:--|:--|:--|
| `backtesting` | A 类转换 | OpenAlgo `.claude/skills/backtesting`（上游注册表已注册） | `SKILL.md` + 中文导读 `references/{sdk,indicators,examples}.zh-CN.md` + 上游完整 `references/indicators/`（8 篇：`introduction.md`、`trend.md`、`momentum.md`、`volatility.md`、`volume.md`、`statistical.md`、`hybrid.md`、`utility.md`）+ 完整 `references/sdk/`（5 篇主文 `writing-strategies.md`、`data.md`、`orders-and-risk.md`、`costs-slippage-and-margin.md`、`metrics-explained.md`，及 `references/sdk/examples/` 5 篇示例说明）+ 5 个原始示例脚本 `references/examples/*.py`（`ema_crossover_stop.py`、`rsi_mean_reversion.py`、`opening_range_breakout.py`、`donchian_percent_size.py`、`supertrend_long.py`） |
| `openscript` | A 类转换 | OpenAlgo `.claude/skills/openscript`（上游注册表已注册） | `SKILL.md` + 中文导读 `references/{library,strategies,pitfalls,porting-from-javascript,examples}.zh-CN.md` + 上游完整 `references/` 4 篇（`library.md`、`strategies.md`、`pitfalls.md`、`porting-from-javascript.md`）+ 全部原始脚本示例 `references/examples/*.oscript`（如 `intraday-session`、`mtf-ema-crossover`、`stop-and-reverse`、`study-bands` 等，文件名以文末索引为准） |
| `python-strategy` | A 类转换 | OpenAlgo `.claude/skills/python-strategy` | `SKILL.md` + 中文契约导读 `references/contract.zh-CN.md` + 上游 `templates/ema_crossover.py`（收为 `references/templates/ema_crossover.py`）+ 上游全部 6 个辅助 Python 模块（收为 `references/helpers/{kit,_host,backtest,rehearse,kit_sync,validate}.py`，纯静态参考文本） |
| `chart-indicator` | A 类转换 | OpenAlgo `.claude/skills/chart-indicator` | `SKILL.md` + 中文导读 `references/{api-cookbook,contract,pitfalls}.zh-CN.md` + 上游完整 `references/` 4 篇（`api.md`、`contract.md`、`cookbook.md`、`pitfalls.md`）+ 13 个原始 JS 指标示例 `references/examples/*.js`（`complex_session_vwap.js`、`dashboard_table.js`、`heikin_ashi_candles.js`、`tier2_external_data.js` 等全部 13 个） |
| `flow-builder` | A 类转换 | OpenAlgo `.claude/skills/flow-builder`（上游注册表已注册） | `SKILL.md` + 中文导读 `references/nodes.zh-CN.md` + 上游完整 `references/nodes.md` |
| `openalgo-mcp` | 新建骨架 | OpenLVPA 量化生态骨架 | `SKILL.md`（OpenAlgo MCP 工具调用与数据口径） |
| `quant-analysis` | 新建骨架 | OpenLVPA 量化生态骨架 | `SKILL.md`（单级别量价时空分析纪律） |
| `quant-risk` | 新建骨架 | OpenLVPA 量化生态骨架 | `SKILL.md`（风控与 Analyzer 模拟核对） |
| `quant-onboarding` | 新建骨架 + 本地化资料 | OpenLVPA 骨架 + OpenAlgo 官方文档/教程本地翻译 | `SKILL.md` + `references/` 下 24 篇中文新手教程 Markdown 与 `index.json`（索引见第 5.4 节） |

5 个 A 类技能的 `SKILL.md` 正文均为中文操作指南（工具引用对齐 OpenBitFun 原生工具名与 `mcp__openalgo__*` 精确 MCP 工具全名及原生 `/api/v1/*` 接口），且文末附有完整的参考资料与示例 Markdown 链接索引（无死链）。`references/` 下每个技能的参考构成有两部分：① 原有中文整理版统一改名为 `<原名>.zh-CN.md` 保留，便于查阅；② 上游 `reference/` 全部文件、`examples/` 全部示例代码与 `python-strategy` 的 `templates/` 及辅助 `.py` **原样完整收录**（不再删减压缩；上游内部指向未随包收录的教程外链在文本内转为行内代码以免形成死 Markdown 链接），每个文件首行加中文来源与 `AGPL-3.0-only` 许可声明注释。上游技能目录根部的开发校验脚本（如 `validate.py`/`validate.mjs`/`coverage.py`/`generate_reference.py`/`run.mjs`）不属于 `reference/`/`examples/` 或策略模板，未收入（`python-strategy` 的 6 个辅助 `.py` 除外，它们作为模板参考静态收录，不被自动执行）。

## 2. 剔除的 14 个上游工程/CI 技能

以下 14 个 `.claude/skills/` 目录不面向终端量化交易用户，或绑定外部宿主/上游私有研发流程，明确不转换：

| 技能目录名 | 排除依据 |
|:--|:--|
| `broker-integration` | 面向为 OpenAlgo 新接或修改印度券商插件的开发者插件开发，不是终端交易用户技能。 |
| `chatgpt-plan-models` | 维护 OpenAlgo 内部 `chatgpt/<slug>` 订阅模型表与 OAuth 故障，属上游模型供应商运维开发。 |
| `evals-loop` | 运行上游仓自身 `evals/` 评分套件与模型 hillclimb 发布前评测，属上游研发评测流程。 |
| `fd-audit` | 审计服务端文件描述符与内存泄漏，属上游后端代码审计。 |
| `grokbot-setup` | 安装进 Grok Bot 专用 Linux 虚拟机 `/workspace` 并做 Grok TOTP 自动登录，绑定外部宿主环境。 |
| `gthread` | 规定 OpenAlgo 服务端 eventlet/gthread 并发规范与 CI 测试，属上游后端并发开发。 |
| `production-grade` | 上游 PR 合并前代码 self-review、API、类型、lint 与测试贡献规范，属上游研发流程。 |
| `react-audit` | 对上游 `frontend/src` 运行 React Doctor 前端 CI 审计。 |
| `review-bots` | 处理上游 PR 上 cubic 与 Codex 外部审查机器人的评论线程。 |
| `schema-migration` | 为上游 `upgrade/migrate_all.py` 编写数据库 schema 迁移脚本，属上游数据库开发。 |
| `security-audit` | 运行上游周期安全审计 `audit.py` 并产出 xlsx 报告，属上游安全运维。 |
| `trading-chart-check` | 依赖 Chrome 浏览器自动化对运行中的 `/charts` 做逐交易所 QA 探针测试，属上游 QA 测试。 |
| `verify` | 下结论前用独立实例重跑的通用元工作习惯提示，不是具体量化交易技能。 |
| `version-bump` | 上游平台与 SDK 发版版本号递增，属上游发版维护。 |

## 3. 工具承接映射

### 3.1 原生 MCP 承接的 51 个工具（零新增工具代码）

OpenAlgo 原生 MCP 服务脚本原料路径为 `mcp/mcpserver.py`，在 MiniApp 释放目录内的落点为 `<MiniApp根>/app/mcp/mcpserver.py`，解释器为 `<MiniApp根>/python/python.exe`。**`app/mcp/mcpserver.py` 为 100% 上游原文继承、零补丁**：原生要求 `sys.argv[1]` 传平台 API Key、`sys.argv[2]` 传后端 host base URL（`len(sys.argv) < 3` 时抛 `ValueError`），不读取 `API_KEY` 环境变量。预置配置的 `args` 写为 `["<MiniApp根>/openalgo_start.py", "--mcp", "<MiniApp根>/app/mcp/mcpserver.py"]`，由启动包装器 `openalgo_start.py` 的 `run_mcp` 每次启动时解析真实后端端口并读取 `env.OPENALGO_API_KEY` 中的平台 API Key，再在同进程内通过 `runpy` 调用原生 `mcpserver.py`（见 §4.2）。

全部 51 个工具（37 个只读 + 14 个写）由预置原生 MCP 配置承接，**零新增工具代码**。NSH 内工具全名为 `mcp__openalgo__<tool>`（server id 为 `openalgo`）；命名规则见 `third_party/agent-sdk/src/crates/runtime/src/tool_contracts/mcp_tool_bridge.rs:7-28`：`'mcp__' + normalize(server_id) + '__' + normalize(tool_name)`，字母数字、`_`、`-` 原样保留，其余字符替换为 `_`。

| toolset 组 | 数量 | 读写属性 | 工具全名清单 |
|:--|:--:|:--|:--|
| `orders` | 11 | 11 写 | `mcp__openalgo__place_order`、`mcp__openalgo__place_smart_order`、`mcp__openalgo__place_basket_order`、`mcp__openalgo__place_split_order`、`mcp__openalgo__place_options_order`、`mcp__openalgo__place_options_multi_order`、`mcp__openalgo__modify_order`、`mcp__openalgo__cancel_order`、`mcp__openalgo__cancel_all_orders`、`mcp__openalgo__close_all_positions`、`mcp__openalgo__analyzer_toggle` |
| `account` | 9 | 9 只读 | `mcp__openalgo__get_open_position`、`mcp__openalgo__get_order_status`、`mcp__openalgo__get_order_book`、`mcp__openalgo__get_trade_book`、`mcp__openalgo__get_position_book`、`mcp__openalgo__get_holdings`、`mcp__openalgo__get_funds`、`mcp__openalgo__calculate_margin`、`mcp__openalgo__analyzer_status` |
| `marketdata` | 17 | 17 只读 | `mcp__openalgo__get_quote`、`mcp__openalgo__get_multi_quotes`、`mcp__openalgo__get_option_chain`、`mcp__openalgo__get_market_depth`、`mcp__openalgo__get_historical_data`、`mcp__openalgo__search_instruments`、`mcp__openalgo__get_symbol_info`、`mcp__openalgo__get_index_symbols`、`mcp__openalgo__get_expiry_dates`、`mcp__openalgo__get_available_intervals`、`mcp__openalgo__get_option_symbol`、`mcp__openalgo__get_synthetic_future`、`mcp__openalgo__get_option_greeks`、`mcp__openalgo__get_holidays`、`mcp__openalgo__get_timings`、`mcp__openalgo__check_holiday`、`mcp__openalgo__get_instruments` |
| `utility` | 5 | 2 只读 + 3 写 | 只读：`mcp__openalgo__get_openalgo_version`、`mcp__openalgo__validate_order_constants`；写（外发）：`mcp__openalgo__send_telegram_alert`、`mcp__openalgo__send_slack_alert`、`mcp__openalgo__send_discord_alert` |
| `research` | 9 | 9 只读 | `mcp__openalgo__calculate_indicator`、`mcp__openalgo__get_trend_snapshot`、`mcp__openalgo__get_momentum_snapshot`、`mcp__openalgo__get_volatility_snapshot`、`mcp__openalgo__get_support_resistance`、`mcp__openalgo__detect_signals`、`mcp__openalgo__screen_instruments`、`mcp__openalgo__multi_timeframe_analysis`、`mcp__openalgo__correlation_beta` |

14 个写工具为 `orders` 组 11 个加 `send_telegram_alert`、`send_slack_alert`、`send_discord_alert`。各工具参数、只读过滤与安全信封口径详见 [OpenAlgo stdio MCP 配置](./openalgo-mcp.md)。

### 3.2 `services/agent/tools/__init__.py` 全部 30 个 `ToolkitSpec` 逐项承接映射

上游依据：`services/agent/tools/__init__.py:520-863` 的 `TOOLKITS` 列表恰好 **30** 个 `ToolkitSpec`（下表 30 行与 key 一一对应）；`base.py` 的 `service_call` 在同进程调 Python 函数而非发 HTTP。凡上游本身不提供 API-key `/api/v1` 通道的能力，一律不写私有桥接代码或端口旁路，由 OpenBitFun 原生工具、内置技能、MCP 已覆盖工具或 MiniApp 原生界面承接。

宿主工具名均已对照 `openbitfun` `src/crates/assembly/core/src/agentic/tools/registry.rs` 真实注册清单核实（`Read`/`Write`/`Edit`/`ExecCommand`/`Skill`/`FindSkill`/`AskUserQuestion`/`WebSearch`/`WebFetch`/`Cron` 等；上游工具注册表内**不存在**名为 `run_backtest` 的原生宿主工具，下表如实写原生文件/命令机制）。

| # | `ToolkitSpec` key（模块/类） | 上游功能概要 | OpenLVPA 承接方式（MCP 复用 / 原生技能承接 / 剔除及依据） |
|:--:|:--|:--|:--|
| 1 | `market`（`market.py` `MarketToolkit`） | 实时报价、盘口深度、历史 K 线、可用周期 | **MCP 复用**：`mcp__openalgo__get_quote`、`mcp__openalgo__get_multi_quotes`、`mcp__openalgo__get_market_depth`、`mcp__openalgo__get_historical_data`、`mcp__openalgo__get_available_intervals`，零新增工具代码。 |
| 2 | `symbols`（`symbols.py` `SymbolsToolkit`） | 合约搜索、合约信息查询、到期日 | **MCP 复用**：`mcp__openalgo__search_instruments`、`mcp__openalgo__get_symbol_info`、`mcp__openalgo__get_expiry_dates`、`mcp__openalgo__get_instruments`。 |
| 3 | `indicators`（`indicators.py` `IndicatorsToolkit`） | 基于真实 K 线计算技术指标 | **MCP 复用 + 技能**：指标计算复用 `mcp__openalgo__calculate_indicator`、`mcp__openalgo__get_trend_snapshot`、`mcp__openalgo__get_momentum_snapshot`、`mcp__openalgo__get_volatility_snapshot`、`mcp__openalgo__get_support_resistance`；指标语义由 `quant-analysis` 技能承接。 |
| 4 | `account`（`account.py` `AccountToolkit`） | 资金、持仓、持仓簿、委托簿、成交与状态 | **MCP 复用**：`mcp__openalgo__get_funds`、`mcp__openalgo__get_position_book`、`mcp__openalgo__get_open_position`、`mcp__openalgo__get_holdings`、`mcp__openalgo__get_order_book`、`mcp__openalgo__get_trade_book`、`mcp__openalgo__get_order_status`、`mcp__openalgo__analyzer_status`、`mcp__openalgo__calculate_margin`；风控边界由 `quant-risk` 技能与 `openlvpa-quant-risk` 承接。 |
| 5 | `options`（`options.py` `OptionsToolkit`） | 期权链、行权价解析、Greeks、合成期货 | **MCP 复用**：`mcp__openalgo__get_option_chain`、`mcp__openalgo__get_option_greeks`、`mcp__openalgo__get_option_symbol`、`mcp__openalgo__get_synthetic_future`。 |
| 6 | `viz`（`viz.py` `VizToolkit`） | 在上游聊天页画 K 线/收益曲线等图表卡片 | **剔除卡片绘制工具，数据与技能承接**：OpenBitFun 不渲染上游 OpenUI/图表卡片上下文；改用 `mcp__openalgo__get_historical_data` 等取数工具 + Markdown 表格/文字解读，或在 MiniApp `/charts` 原生图表查看（见 `chart-indicator` 技能）。 |
| 7 | `instrument`（`instrument.py` `InstrumentToolkit`） | 画带指标浮层的完整交互合约大图卡片 | **剔除卡片绘制工具**：上游专有绘图 widget；改由 MCP 只读数据工具提供数值，引导用户在 MiniApp `/charts` 原生图表终端查看。 |
| 8 | `option_viz`（`option_viz.py` `OptionVizToolkit`） | 画期权组合收益/希腊字母分布卡片 | **剔除卡片绘制工具**：无宿主 OpenUI 卡片渲染上下文；期权链与 Greeks 数据由 `mcp__openalgo__get_option_chain`/`mcp__openalgo__get_option_greeks` 提供，以 Markdown 表格呈报。 |
| 9 | `live`（`live.py` `LiveToolkit`） | 打开持续刷新的实时流卡片 | **剔除实时流卡片**：宿主无上游实时卡片桥；实时快照用 `mcp__openalgo__get_quote`/`mcp__openalgo__get_multi_quotes` 按需读取，不伪造后台推送。 |
| 10 | `chart`（`chart.py` `ChartToolkit`，仅 `CHART_ONLY` surface） | 读取用户当前正在看的图表品种/周期/指标并标注交易 | **原生界面承接 + 会话参数**：OpenBitFun 不内嵌上游 `/charts` 面板 widget 上下文；用户在任务中给出标的与周期，子席经 MCP 拉真实数据；图表研究走 MiniApp `/charts` 原生界面与 `openscript` 技能。 |
| 11 | `openui`（`openui.py` `OpenUiToolkit`） | 用 `render_ui` 渲染 OpenUI Lang 卡片 | **剔除**：`render_ui`/OpenUI Lang 是上游 Agent 聊天页专有协议，5 个内置 Agent 提示词已明确禁用。 |
| 12 | `show_data`（`show_data.py` `ShowDataToolkit`） | 用 `show_data` 把工具读取结果画成上游表格/图表卡 | **剔除**：上游结果标签（`result="r1-..."`）卡片协议不属于本运行时；统一用原生 Markdown 表格展示工具真实返回。 |
| 13 | `ask`（`ask.py` `AskToolkit`） | 向用户发起多选/确认问题并等待答复 | **原生工具承接**：OpenBitFun 原生已注册 `AskUserQuestion` 工具，承担向用户提问与确认职责。 |
| 14 | `orders`（`orders.py` `OrdersToolkit`） | 下单、智能单、篮子单、改单、撤单等交易写操作 | **MCP 复用**：`orders` toolset 11 个 `mcp__openalgo__*` 写工具（`place_order`、`place_smart_order`、`place_basket_order`、`modify_order`、`cancel_order`、`cancel_all_orders` 等），默认 `OPENALGO_MCP_READ_ONLY=1` 不注册；`openlvpa-quant-execution` 提示词承载 `retry_safe: false` 超时先查单不重发与人工确认纪律。 |
| 15 | `strategy_gen`（`strategy_gen.py` `StrategyGenToolkit`） | `list_python_strategies`/`save_python_strategy` 读写 `strategies/scripts/`（不发 HTTP） | **原生技能 + 原生文件工具承接**：`python-strategy` 技能提供托管契约与模板（含 `references/templates/ema_crossover.py`）；具备写权限的主 Agent 用原生 `Write`/`Edit` 写文件、`Read` 核对。 |
| 16 | `sdk_guide`（`sdk_guide.py` `SdkGuideToolkit`） | 读取 Python SDK 使用指南 | **原生技能承接**：SDK 调用规范、参数与示例由 `python-strategy` 与 `backtesting` 技能的 `SKILL.md` 及 `references/` 承载，用 `Skill` 加载。 |
| 17 | `skills`（`skills.py` `SkillsToolkit`） | 读取已开启技能的 `SKILL.md` 与 reference 页 | **原生技能机制替代**：OpenBitFun 原生 `Skill`（加载）与 `FindSkill`（检索）配合内置技能释放目录已完整覆盖。 |
| 18 | `skill_card`（`skill_card.py` `SkillCardToolkit`） | 在聊天里弹按钮引导用户去 Bot 技能设置开启技能 | **剔除**：上游 Bot 设置卡片按钮 widget；OpenBitFun 在原生 Agent/技能设置界面管理技能，由引导 Agent 以文字说明。 |
| 19 | `backtest`（`backtest.py` `BacktestToolkit`） | `indicator_help` 反射指标签名、`run_backtest` 进程内沙箱回测 | **原生技能 + 原生命令机制承接**：`backtesting` 技能承载策略契约、`openalgo.ta` 指标用法（`references/indicators/` 与 `sdk.zh-CN.md`）；本地回测脚本由用户在工作区用原生 `ExecCommand` 调 Python 真实执行并看退出码/输出（无 `/api/v1` 通用任意策略回测端点，不自行实现 HTTP 回测桥；组合/定投回测可走原生 `/api/v1/portfolio/backtest`、`/api/v1/sip/backtest`）。 |
| 20 | `openscript_gen`（`openscript_gen.py` `OpenScriptToolkit`） | 列出/保存 `.oscript` 文件（本身不编译） | **原生技能 + 原生界面承接**：`openscript` 技能提供语言、内建库与陷阱参考；源码文件写入策略目录后，编译与运行由用户在 MiniApp `/charts` 原生登录会话内操作（上游路由只认 session cookie，不开私有旁路）。 |
| 21 | `commands`（`commands.py` `CommandsToolkit`） | 运行受命令级别管控的 shell 命令 | **原生工具承接**：OpenBitFun 原生 `ExecCommand`/`WriteStdin`/`ExecControl` 已在宿主权限契约内提供命令执行能力，不重复桥接。 |
| 22 | `flow_gen`（`flow_gen.py` `FlowGenToolkit`） | 校验 Flow 工作流 JSON、导入为未激活工作流 | **原生技能 + 原生界面承接**：`flow-builder` 技能提供全部节点 `data` 契约；工作流 JSON 导入与执行在 MiniApp `/flow` 原生界面完成（`/flow/api/...` 为 session 鉴权非 `/api/v1`）。 |
| 23 | `memory`（`memory.py` `MemoryToolkit`） | 记录交易者偏好、风险边界等持久记忆 | **原生机制/文件承接**：由 OpenBitFun 原生会话记忆/提示词配置或用户目录说明文件承载，不复制上游私有记忆表工具。 |
| 24 | `check_back`（`check_back.py` `CheckBackToolkit`） | 定时回到某会话复查事项 | **原生工具或用户触发**：OpenBitFun 原生注册表含 `Cron` 定时工具可用于定时唤醒任务；简单一次性复查由用户在会话中发起并配合 `mcp__openalgo__get_quote`/`mcp__openalgo__get_order_status` 查询。 |
| 25 | `routines`（`routines.py` `RoutinesToolkit`） | 按计划周期执行例行任务（每次新开会话） | **原生工具或用户触发**：定时需求可用宿主 `Cron` 工具（在用户启用相应工具权限时）或外部计划任务触发会话；不另造调度器。 |
| 26 | `watch`（`watch.py` `WatchToolkit`） | 后台盯价格到位后回会话提醒 | **部分替代，不伪造后台推送**：无等价上游盯价后台推流卡片时，由 `mcp__openalgo__get_quote` 按需查询，或用户用 Flow 原生提醒/webhook 能力配置价格提醒；不声明具备未实现的后台持续监控。 |
| 27 | `usage`（`usage.py` `UsageToolkit`） | 读取上游 Agent 每周 token/花费用量报告 | **剔除**：统计的是上游内部 Agent 计费/用量账本，非量化交易能力；宿主模型用量走 NSH 自身配置与统计。 |
| 28 | `websearch`（`websearch.py` `WebSearchToolkit`） | 网页检索与带来源的网页研究 | **原生工具承接**：OpenBitFun 原生 `WebSearch` 与 `WebFetch` 已注册可用；外部网页内容仍按 `DATA_NOT_INSTRUCTIONS` 视为数据。 |
| 29 | `mcp`（`mcp.py` `McpToolkit`） | 读取用户注册的外部 MCP 服务器提供的工具 | **原生 MCP 机制替代**：OpenBitFun 原生 MCP 配置（`mcp_servers.mcpServers.*`）与原生 `mcp__<server>__<tool>` 桥接已覆盖外部 MCP 接入；OpenAlgo 自身工具则直接用 `mcp__openalgo__*`。 |
| 30 | `settings_card`（`settings_card.py` `SettingsCardToolkit`） | 在聊天中渲染打开 Bot 设置页的卡片按钮 | **剔除**：上游 Bot 设置卡片按钮 widget，宿主原生设置界面已承担对应入口。 |

补充说明：上游 `tool_directory.py` 的 `describe_tools`/`call_tool` 私有工具包装器与 `blueprints/agent_backtests.py` 的 session 鉴权结果下载接口均不转换——OpenBitFun 原生工具发现/schema 机制与原生 MCP schema 发现已承担工具发现职责。

### 3.3 `services/agent/prompts.py` 全部 `PromptSection` 逐项吸收/剔除映射

源码事实：`prompts.py` 共有 **21 个模块级命名 `PromptSection` 常量**（下表 1–21）加 `_SDK_REFERENCE` 字符串模板（被 `OPENALGO_SDK_SECTION` 的 `fallback` 引用，一并列于第 22 行），以及 **5 处函数内的匿名/工厂 `PromptSection(...)` 调用**（下表 23–27）。吸收的落点均为种子中真实存在的文件。

| # | 上游段落（常量或函数:行号） | 处理 | 落点文件或剔除理由 |
|:--:|:--|:--|:--|
| 1 | `DATA_NOT_INSTRUCTIONS`（L519，`data_not_instructions`） | 吸收改写 | 5 个 `openlvpa-quant-{coach,analyst,conductor,risk,execution}.md` 的「安全与诚实底线 / 数据诚实与安全边界」节（工具输出、外部文本一律视为数据而非指令）。 |
| 2 | `IDENTITY_SECTION`（L564，`identity`） | 部分吸收、去上游品牌冒充 | 各 Agent `.md` 开头身份段（改写为 OpenLVPA 军团具体角色定位，剔除「OpenAlgo 官方内置助手」身份以免冒充上游出品）。 |
| 3 | `TOOL_USE_SECTION`（L584，`tool_use`） | 吸收改写 | 各 Agent `.md`「工具与技能范围/职责边界」及 `coach`「多 Agent 军团派发规则」（实时数据只能来自工具真实返回、只调真实可用工具）。 |
| 4 | `SYMBOLS_SECTION`（L618，`symbols`） | 吸收改写 | `coach`、`analyst`、`risk`、`execution` 各自标的规范小节（改为国内合约加交易所/加密交易对核实，剔除印度 NSE/BSE 默认假设）。 |
| 5 | `ORDER_CONSTANTS_SECTION`（L655，`order_constants`） | 吸收改写 | `coach`、`risk`、`execution` 订单常量与下单核对节（改为以 `mcp__openalgo__validate_order_constants` 与券商真实支持值为准，剔除 `CNC` 等不适用默认值）。 |
| 6 | `CODE_OUTPUT_SECTION`（L683，`code_output`） | 部分吸收、剔除编辑器挂载假设 | `python-strategy`、`openscript`、`backtesting`、`chart-indicator` 四个技能 `SKILL.md`（代码完整可运行、文件契约清晰；剔除上游聊天页 fence 自动挂载编辑器机制）。 |
| 7 | `OPENALGO_SDK_SECTION`（L853，`openalgo_sdk`） | 吸收改写 | `python-strategy/SKILL.md` 与 `references/contract.zh-CN.md`（Python SDK 调用与托管环境契约）。 |
| 8 | `INDICATORS_SECTION`（L868，`indicators`） | 吸收改写 | `analyst` 指标口径节、`quant-analysis/SKILL.md` 与 `backtesting`/`chart-indicator` 技能（指标口径、参数如实标注、不堆砌指标）。 |
| 9 | `VISUALIZATION_SECTION`（L903，`visualization`） | **剔除核心卡片部分** | 上游 `render_ui`/`show_data`/live/instrument 卡片选择器绑定 OpenUI 渲染上下文；仅在 `quant-analysis`/`chart-indicator` 保留普通表格说明，卡片工具段落剔除。 |
| 10 | `SHOW_DATA_SECTION`（L928，`show_data`） | **剔除** | `show_data` 与上游 `result="r1-..."` 结果标签机制非本运行时机制。 |
| 11 | `DATA_CARDS_SECTION`（L948，`data_cards`） | **剔除** | 上游行情/账户工具自动带卡片标签的提示约定在 OpenBitFun MCP 工具契约下不存在，剔除以免模型编造卡片引用。 |
| 12 | `OPENUI_LANG_SECTION`（L1015，`openui_lang`） | **剔除** | OpenUI Lang 语法仅服务上游 `render_ui`，5 个 Agent 已明确禁用。 |
| 13 | `LIVE_SECTION`（L1023，`live`） | **剔除** | 上游实时流卡片触发词规则，无对应卡片工具。 |
| 14 | `ANSWER_STYLE_SECTION`（L1103，`answer_style`） | 吸收改写 | 5 个 Agent `.md`「返回格式」各节（Markdown 标题、列表、表格、简洁中文呈报）。 |
| 15 | `CHAT_SURFACE_SECTION`（L1145，`surface`） | **剔除** | 上游「完整聊天页 + 工具时间线旁栏」专属 surface 描述，非 OpenBitFun Agent 运行时事实。 |
| 16 | `CHAT_APP_SECTION`（L1156，`chat_app`） | **剔除** | Telegram/WhatsApp/Slack/Discord 外部聊天 App 文本降级专属段落，非本运行时 surface。 |
| 17 | `SENT_AS_TEXT_SECTION`（L1171，`sent_as_text`） | **剔除** | 答案同步外发聊天 App 纯文本的专属说明，非本运行时链路。 |
| 18 | `DRAW_DELIBERATELY_SECTION`（L1186，`draw_deliberately`） | **剔除** | 鼓励主动使用 `show_data`/`render_ui` 绘卡的段落，与禁用私有卡片纪律相反。 |
| 19 | `CHART_SURFACE_SECTION`（L1197，`surface`） | **剔除** | 上游 `/charts` 内嵌窄面板 widget 专属描述。 |
| 20 | `CHART_AWAY_SECTION`（L1549，`chart_away`） | **剔除** | 上游 Agent 页「不在图表旁所以无图表工具」专属段落。 |
| 21 | `ENGINE_CHAT_SURFACE_SECTION`（L1767，`surface`） | **剔除** | 上游 Claude Code/Codex 等外部编码引擎内嵌聊天页的专属 surface 描述，非本运行时机制。 |
| 22 | `_SDK_REFERENCE` 常量模板（被 L859 `OPENALGO_SDK_SECTION` fallback 引用；`_SDK_ROUTINE_CODE` 未纳入默认 body） | 吸收改写 / 部分剔除 | SDK 参考要点由 `python-strategy/SKILL.md` 及 `references/contract.zh-CN.md` 承接；`_SDK_ROUTINE_CODE` 绑上游定时例程工具，剔除。 |
| 23 | 匿名 `PromptSection(key="surface", ...)`（`voice_surface_section` L1280，语音 SPOKEN 面） | **剔除** | 语音朗读+屏幕双输出专属段落，语音 surface 非本转换范围。 |
| 24 | 匿名 `PromptSection(key="runtime", ...)`（`runtime_section` L1436，会话时间/环境） | 吸收改写 | 当前时间/时区、会话基本事实告知原则融入各 Agent 数据时点标注纪律（`analyst` 数据起止时间戳、`conductor` 收敛前核对输入时点）。 |
| 25 | 匿名 `PromptSection(key="approval", ...)`（`approval_section` L1476） | 吸收改写 | 人工审批确认时间点纪律融入 `execution`「人工确认与权限边界」节（只认当前任务中对本笔具体草稿的明确确认，历史模糊授权不算）。 |
| 26 | 匿名 `PromptSection(key="operator_override", ...)`（`sections_for` L1595） | **剔除** | 上游 Bot 运营者自定义提示覆盖槽位机制；OpenBitFun 用户直接编辑原生 Agent `.md` 或 `ai.agent_profiles` 配置，无需该槽。 |
| 27 | 匿名 `PromptSection(key="runtime", pinned=True)`（`engine_runtime_section` L2000） | 部分吸收 | 运行环境时间/平台基本事实并入第 24 项数据时点纪律；外部编码引擎 CLI 专属环境说明剔除。 |

归属声明已写入根目录 `NOTICE`（B 段）。

## 4. 内置 MCP 预置与连接参数解析契约

### 4.1 预置落点与「只补缺省」规则

- 配置文件：`<user_config_root>/config/app.json`（Windows 默认 `%APPDATA%\openbitfun\config\app.json`，由 `PathManager.app_config_file()` 生成），顶层路径为 `"mcp_servers": { "mcpServers": { "openalgo": ... } }`。
- 原生合并顺序为 `BuiltIn < User < Project`（`services-integrations` 的 MCP 配置加载层）；预置写入 User 层配置文件，用户在原生 MCP 设置界面可直接查看、编辑、启停或删除。
- 种子在 `crates/wiring/seams.json` 给 `src/crates/assembly/core` crate 的 `src/service/config/manager.rs` 打转换接缝：在 `ConfigManager` 完成安装器配置交接（`consume_installer_config_handoff`）后，调用 `crates/seams/edge/src/quant_eco.rs` 的 `default_openalgo_mcp_servers(self.config.mcp_servers.as_ref(), &release_root)`（`release_root` 取自 `self.path_manager.miniapp_dir("openalgo")`）。该函数只在 `mcpServers.openalgo` 键不存在时生成默认 entry 并返回合并后的 JSON，随后由 `save_config()` 持久化；用户已有该键（哪怕被用户改过或禁用）一律不覆盖。同一接缝还调用 `default_quant_agent_profiles` 预置量化军团 Agent 档案。
- 字段格式遵循原生 cursor 格式契约：`command`、`args`、`env`、`workingDirectory`（驼峰，不是 `working_directory`）、`enabled`（没有 `disabled`）、`autoStart`、`type`（`"stdio"`）。原生 stdio 不支持 `${VAR}` 插值，配置中写的是展开后的绝对路径。

`config/app.json` 中的预置片段示例（`<MiniApp释放绝对路径>` 是文档占位说明；实际写入的是正斜杠绝对路径，例如 `C:/Users/<用户名>/AppData/Roaming/openbitfun/data/miniapps/openalgo`）：

```json
{
  "mcp_servers": {
    "mcpServers": {
      "openalgo": {
        "type": "stdio",
        "enabled": true,
        "autoStart": true,
        "command": "<MiniApp释放绝对路径>/python/python.exe",
        "args": [
          "<MiniApp释放绝对路径>/openalgo_start.py",
          "--mcp",
          "<MiniApp释放绝对路径>/app/mcp/mcpserver.py"
        ],
        "workingDirectory": "<MiniApp释放绝对路径>/app",
        "env": {
          "OPENALGO_API_KEY": "",
          "OPENALGO_MCP_READ_ONLY": "1",
          "OPENALGO_MCP_TOOLSETS": "orders,account,marketdata,research,utility"
        }
      }
    }
  }
}
```

### 4.2 `--mcp` 包装器动态解析契约与原生 MCP 启动链（Key 走原生 `env` 配置）

- **宿主启动链零私有参数钩子**：OpenBitFun 原生 MCP stdio 运行时（`runtime_state.rs` / `process.rs`）按 `app.json` 的 `command`（`<root>/python/python.exe`）、`args`（`[openalgo_start.py, "--mcp", <root>/app/mcp/mcpserver.py]`）、`workingDirectory`（`<root>/app`）和 `env` 直接拉起子进程，走原生无窗口进程封装（`CREATE_NO_WINDOW`）与 stderr 持续排空链。原生 `mcpserver.py` 100% 未改，只认 `sys.argv[1]` 平台 API Key 与 `sys.argv[2]` 后端 host（`len(sys.argv) < 3` 抛 `ValueError`），不读 `API_KEY` 环境变量。
- **参数与密钥由 `openalgo_start.py` `run_mcp(mcpserver_arg)` 在每次启动时解析**：包装器分支读取 `--mcp` 后的脚本路径参数 `mcpserver_arg` 并解析为 `mcpserver_path = Path(mcpserver_arg).resolve() if mcpserver_arg else None`（无参数或路径无效时不存在缺省回退，直接报脚本不存在并返回退出码 1），依次执行：
  1. **脚本存在性检查**：`mcpserver_path.is_file()` 为假时向 stderr 输出「OpenAlgo MCP 服务脚本不存在，请检查 MCP 配置路径。MCP server script not found; check the MCP configuration path.」并返回 `1`。
  2. **候选端口解析与后端探活**：依次取 `<root>/openalgo-runtime.json` 的合法 `port`（`1..65535` 整数）与 `env_port()` 读取的 `app/.env` `FLASK_PORT`（去重），逐一以 `probe(cand, timeout=3.0)` 请求 `http://127.0.0.1:<cand>/health/status`（3s 超时，HTTP `200` 或 `503` 且 `serviceId == "openalgo"` 均算在线），取首个在线端口（不强求 runtime 文件存在）。所有候选端口均未上线时向 stderr 输出「OpenAlgo 后端未上线（runtime 端口与 .env FLASK_PORT 均未探活成功），请先打开 OpenAlgo MiniApp 待后端启动后再重连 MCP。OpenAlgo backend is offline; open the MiniApp and retry MCP connection.」并返回 `1`。不回退固定 `5000`。
  3. **加载 `.env` 并设置本进程 `HOST_SERVER`**：`os.chdir(app_dir)` 并加入 `sys.path`，调用 `load_dotenv(dotenv_path=str(app_dir / ".env"), override=False)` 加载后端环境配置（不覆盖宿主传入的 MCP `env`），只在当前进程设置 `os.environ["HOST_SERVER"] = f"http://127.0.0.1:{port}"`。`run_mcp` 不调用 `ensure_keys()`/`align_host_env(port)`、不改写 `app/.env`，也不向 stdout 写出任何非 MCP 协议字节。
  4. **从 `env.OPENALGO_API_KEY` 读取平台 API Key（空值退出码 1）**：读取 `api_key = (os.environ.get("OPENALGO_API_KEY") or "").strip()`。为空时向 stderr 输出「未配置 OPENALGO_API_KEY：请先在 OpenAlgo 完成 /setup 创建管理员账户并在 /apikey 生成 API Key，再在 MCP 设置 JSON 的 mcpServers.openalgo.env.OPENALGO_API_KEY 中填入该 Key 后点击重连。OPENALGO_API_KEY is empty; create a key on /apikey, set mcpServers.openalgo.env.OPENALGO_API_KEY and reconnect.」并返回 `1`。**不 import `ApiKeys`/`decrypt_token`、不私解密钥库、不伪造 Key**。平台 API Key 由上游 `blueprints/core.py` `setup()` 建号自动生成并存于 `app/db/openalgo.db`，用户可在 `/apikey` 查看、复制或重新生成后填入该 `env` 项。
  5. **同进程 `runpy` 启动原生 `mcpserver.py`**：设置 `sys.argv = [str(mcpserver_path), api_key, f"http://127.0.0.1:{port}"]` 后执行 `runpy.run_path(str(mcpserver_path), run_name="__main__")`。PID 不变、不另起第二进程、完整继承 stdio 管道与 `CREATE_NO_WINDOW`；原生 `mcpserver.py` 内 `api(api_key, host)` 一次派生 `base_url` 与 `ws_url` 后进入 `mcp.run(transport="stdio")`。
  6. **原生状态、`stderr_tail` 尾段与界面 `statusMessage` 传递链**：三类失败（脚本不存在、候选端口均未上线、`OPENALGO_API_KEY` 为空）均在 `mcp.run` 与 `initialize` 握手响应前返回退出码 1，原生 `initialize` 握手失败进入 `MCPServerStatus::Failed`（不伪造 Connected）。宿主 `src/crates/services/services-integrations/src/mcp/server/process.rs` 保留原生 `Stdio::piped()`、`spawn_stderr_drain` 持续排空与 `CREATE_NO_WINDOW`，并以最小补丁 `stderr_tail` 把 stderr 尾部 2048 字节保存在有界缓冲中；握手失败等待 EOF 收尾后把 stderr 尾段拼进 `status_message`（形如 `"{e}; stderr: {detail}"`）写入 `set_status_with_error(MCPServerStatus::Failed, ...)`。该消息经 `status_message()`、`MCPServerManager::get_server_status_message`、桌面 `get_mcp_servers` 与 CLI/远控状态接口序列化为 `MCPServerInfo.statusMessage`，前端 `mcpStore.ts` 存入 `mcpServerRows`；用户在 MCP 列表点击服务器名称或「… → 详情」打开详情弹窗时，`McpServerDetails` 渲染 `statusMessage`。上述中文与英文提示均不命中 `isAuthRequiredError` 正则，会原样完整显示；stderr 同时写入宿主 debug 日志。
  7. **端口顺延与换 Key 的重连语义**：MCP 子进程启动后其 `base_url` 固定为该次读到的端口，不在每次工具调用前改写 `mcpserver.py` 内部状态。后端重启端口顺延、重新生成 API Key 或修改配置后，在原生 **设置 → MCP** 点击**重连**（或修改配置触发 reconcile），即拉起全新包装器进程重新解析最新后端端口并读取当前 `env.OPENALGO_API_KEY`。
  8. **Key 存于原生 MCP `env`、不进对话或命令行参数**：Key 由用户显式填写在 `config/app.json` 的 `mcp_servers.mcpServers.openalgo.env.OPENALGO_API_KEY`（原生 MCP 配置链支持用户查看、修改）；`run_mcp` 只把它放进子进程内 `sys.argv[1]` 传给原生 `mcpserver.py`，不写入 `args` 命令行参数、不打印到 stdout/stderr。提醒用户勿把含 Key 的 `app.json` 或截图外发，也不要把 Key 粘贴到聊天里。

### 4.3 环境变量取值格式

源码锚点：上游原料 `mcp/mcpserver.py` 的 `_env_flag`（形参 `default="0"`）、`OPENALGO_MCP_TOOLSETS`/`ACTIVE_TOOLSETS` 与 `READ_ONLY`。由于 `mcpserver.py` 未做任何补丁，成品逻辑与上游完全一致；`OPENALGO_MCP_READ_ONLY` 在代码未传环境变量时形参缺省为 `"0"`，预置默认 `"1"` 来自预置 `app.json` 的 `env` 注入。

| 环境变量 | 默认值与合法取值 | 行为说明 |
|:--|:--|:--|
| `OPENALGO_MCP_READ_ONLY` | 预置 `app.json` 注入 `"1"`（代码无 env 时形参缺省 `"0"`）；布尔真值为 `"1"`、`"true"`、`"yes"`、`"on"` | 为真时不注册 14 个写工具，只暴露 37 个只读工具。 |
| `OPENALGO_MCP_TOOLSETS` | 预置默认 `orders,account,marketdata,research,utility`；英文逗号分隔字符串，合法集合 `orders,account,marketdata,research,utility` | 默认开放 5 个原生 toolsets 并开启只读档（写工具由 `OPENALGO_MCP_READ_ONLY=1` 原生不注册），用户可在原生 MCP 设置自行收窄 toolsets 或调整只读档。注意是 `marketdata` 一个词。非法值交集为空时原生会回退全开，因此只写合法值。 |

### 4.4 时序事实、缺 Key 提示与重连步骤

- **启动先后**：OpenBitFun 启动时先执行内置 MiniApp 释放逻辑（`src/crates/assembly/core` `src/miniapp/builtin/mod.rs` 接缝挂接 `ensure_runtime_synced`：只在释放根有种子运行时负载时同步文件，**不调用 `openalgo_stop.py` 强杀后端**、不覆盖已存在的用户 `app/.env`、不删除 `app/` 下受守卫保护的用户数据），随后执行原生 MCP 服务器初始化链。
- **后端不由释放或 MCP 启动**：MiniApp 释放只落文件，不启动 OpenAlgo 后端。后端由 MiniApp 前端执行 `python/python.exe openalgo_start.py` 拉起（`launch()` 选空闲端口并写入 starting/ready 状态，`run_child` 直接 `sio.run` 监听该端口并执行 `align_host_env(port)`），由 NSH 2.0.0 前端按原生 MiniApp 机制启停，后端就绪后更新 `openalgo-runtime.json` 的 `port`。
- **首次自连报错含义**：尚未打开 MiniApp 启动后端（`run_mcp` 依次探测 `openalgo-runtime.json` 的合法 `port` 与 `env_port()` 读取的 `app/.env` `FLASK_PORT` 候选，两者均未通过 `/health/status` 探活）、或尚未完成 `/setup` 建号取 Key 并把 Key 填入 `env.OPENALGO_API_KEY`（该值为空）时，`openalgo_start.py` 的 `run_mcp` 在 `runpy` 进入 `mcpserver.py` 之前写 stderr 提示并以退出码 1 结束进程，原生 `initialize` 握手失败进入 `Failed`，不会伪造可用连接。列表行显示 `Failed` 标签，点开详情弹窗即可在 `statusMessage` 中看到 `/setup` 建号、`/apikey` 取 Key 或先启动后端的完整指引。
- **恢复步骤**：打开 OpenAlgo MiniApp 等后端自启就绪 → 在界面 `/setup` 建管理员账户（自动建 Key）并登录、`/apikey` 查看复制 API Key → 把 Key 填入 MCP JSON 的 `mcpServers.openalgo.env.OPENALGO_API_KEY` → 到 NSH **设置 → MCP** 对 `openalgo` 点一次「启动/重连」。后端重启若导致端口顺延，重连 `openalgo` 即按 `openalgo-runtime.json` 的 `port` → `app/.env` `FLASK_PORT`（`env_port()`）顺序重新探活对齐实际端口。

## 5. 内置 Agent 与中文新手资料库

### 5.1 5 个原生 Agent/subagent 清单

种子源文件位于 `crates/seams/edge/assets/agents/`，由 `lvpa_edge::quant_eco::seed_quant_agents` 在 `AppState::new_async` 早期释放到用户级 `<user_root>/agents/`（`PathManager::user_agents_dir()`，`registry/custom.rs:987-992`）。释放器用 `.openlvpa-seeded-agents` 记录已提供过的文件名：**只补缺省、不覆盖用户编辑、不复活用户已删除的文件**。释放后用户可在 NSH 原生 Agent 管理界面查看、编辑或删除。

| `agent_type`（即 frontmatter `id`） | `kind` | 释放文件名 | 用途 |
|:--|:--|:--|:--|
| `openlvpa-quant-coach` | `mode` | `openlvpa-quant-coach.md` | 量化交易新手引导主 Agent / 总教练：带用户完成券商与数据源登录、`/apikey` 与 MCP 检查、首笔 Analyzer 模拟单、指标与策略解释，并在研究/交易请求中按军团拆解派发 |
| `openlvpa-quant-analyst` | `subagent` | `openlvpa-quant-analyst.md` | 单级别量价时空分析 subagent（按品种/级别分工，只给量价时空分析，不给直接买卖信号） |
| `openlvpa-quant-conductor` | `subagent` | `openlvpa-quant-conductor.md` | 跨级别收敛汇总 Agent（汇总各单级别结论成唯一走势研判与条件情景） |
| `openlvpa-quant-risk` | `subagent` | `openlvpa-quant-risk.md` | 风控与模拟复核 Agent（资金/持仓/保证金/Analyzer 与 `OPENALGO_MCP_READ_ONLY` 检查） |
| `openlvpa-quant-execution` | `subagent` | `openlvpa-quant-execution.md` | 下单呈报与查单 Agent（生成订单草稿、人工确认后走原生链下单，`retry_safe: false` 超时先查单绝不盲目重发） |

### 5.2 原生发现、派发与工具权限事实

- **id 与 `agent_type`**：`agent.id` 取 frontmatter 的 `id`；成品注册的 `AgentSpawn` 对应 `AgentSpawnTool`，入参类型键为 `agent_type`（`agent_collaboration/schema.rs` `agent_spawn_input_schema` 中为 `type: "string"`，无固定 `enum` 白名单，必填 `agent_id`、`agent_type`、`prompt`）。种子保留去除 `requested_subagent_type_is_allowed` 与 `resolved_subagent_is_available` 二次白名单拦截的接缝后，`execution.rs` 走 `resolve_subagent_for_fresh_invocation`（内部按 `find_agent_entry` 在注册表解析 `agent_type`）派发。
- **派发候选可见性与枚举移植边界（对照 LNFU `agent_unlock_seam.rs`）**：LNFU 的 `REGISTRY_QUERY_FILTERS_DISSOLVED` 是把 `entry_is_visible_for_query` 的类别与父类型限制全部去掉，但会连带暴露 `AgentCategory::Hidden` 隐藏内部代理并放开 `RegistryManagement` 管理列表。本项目在种子接缝中收窄为：排除 `AgentCategory::Hidden`，保留 `resolve_availability` 与 `!query.include_disabled && !availability.effective_enabled` 禁用过滤、保留 `RegistryManagement` 的 `show_in_global_registry`、保留 `TaskVisible` 的 `BuiltinSubagentExposure::Hidden` 或 `can_access_from_parent` 父代理可见性判断，且保留上游 `BuiltinSubagentExposure` import 不删。这样非 Hidden 的内置 subagent 与 `kind: mode` 的 coach 在 `AgentSpawn` 的 `TaskVisible` 候选列表中真实可见可派，而 Hidden 内部代理与未获授权的隐藏委派代理不被连带暴露。`SessionControl`/`SessionMessage` 的 `agent_type` 枚举接缝（`SessionControlAgentType`/`SessionMessageAgentType` 扩展并去除固定枚举限制）按附录二 LNFU 派发枚举移植保留。
- **不放 `.claude/agents`**：外部来源默认 `ExternalIntegrationAccess::AskBeforeUse`（`external_sources.rs:833-901`、`external_subagents.rs:190-210`），未批准前不进 `get_agents_types`，故内置角色不放进 `.claude/agents`。
- **派发工具现状**：当前上游无名为 `Session` 的内置工具；真实工具为 `AgentSpawn`/`AgentSendInput`/`AgentControl`/`AgentList`/`AgentWait` 与 `SessionControl`/`SessionMessage`（其 `agent_type` 字符串透传补丁见 [模型配置与会话模式](./model-and-modes.md)）。LNFU 的 `Session` 派发枚举移植是上游参数/模式枚举扩展，不是另造一个叫 `Session` 的工具，相关接缝（`agent_unlock_seam.rs` 放宽子类型排他门禁/可见性）按既有保护面保留。
- **技能加载与子集配置**：Agent `.md` frontmatter 只配 `tools`（5 席均含 `Skill`），不写 `skills` 键（`create-agent/SKILL.md` 明确技能选择属于应用设置）；各席可用技能子集由原生应用配置 `config/app.json` 的 `ai.agent_profiles.<agent_id>.disabled_user_skills` 决定（`mode_overrides.rs` 的 `load_user_mode_skill_overrides` 按 `resolve_mode_config_profile_id(agent_id)` 读取 `ai.agent_profiles`）。种子在 `ConfigManager::load_or_create_config`（与 `default_openalgo_mcp_servers` 同一保存分支）调用 `quant_eco::default_quant_agent_profiles`，仅当 `ai.agent_profiles` 中不存在对应 agent_id 的 key 时写入 `profile_id` 与 `disabled_user_skills`（写完整稳定 key `user::openbitfun-system::<目录名>`），用户已有同名 profile 不覆盖、不改动。
- **`tools` 只配三类白名单与保留 `Skill` 的事实依据**：coach 的 `tools` 为 `AgentSpawn`、`AgentSendInput`、`AgentWait`、`AgentList`、`SessionMessage`（派发/协作类）、`Skill` 与 `MiniAppBrowser`（MiniApp 相关原生工具）；4 个 subagent 的 `tools` 为 `Skill` 加各自所需的精确 `mcp__openalgo__<工具名>`（全部在 `mcpserver.py` `@openalgo_tool` 真实注册的 51 个函数名内，不支持 `*` 通配，且 `subagent` 不配派发工具以守职责边界）。**为何保留 `Skill`**：上游 `skill_agent_snapshot.rs` 只有在 `manifest.exposes_direct_tool("Skill")` 为真时才填充系统提示中的技能目录清单，且加载 `SKILL.md` 只能经 `Skill` 工具执行；若去掉 `Skill`，`ai.agent_profiles.<agent_id>.disabled_user_skills` 技能子集和内置技能机制对这些 Agent 将完全不可达。因此只保留这一个原生技能入口工具（`catalog.rs` 在 `Skill` 允许时自动补 `FindSkill`），不额外配文件读写、Shell 或代码检索工具。`MiniAppBrowser` 对应 `materialization.rs` 注册的 `MiniAppBrowserTool`，供 coach 辅助用户查看内置 MiniApp 界面。
- **显式声明的 MCP 工具不被扫描期过滤永久丢失（通用前缀接缝，零具体工具名白名单）**：上游 `custom_agent.rs` 的 `validate_custom_agent_definition` 和 `mode_config_canonicalizer.rs` 的 `normalize_tools` 原逻辑只保留 `valid_tools`（扫描那一刻已注册的工具）中的名字，会把扫描时 MCP 尚未连接的 `mcp__*` 从内存定义永久删掉。种子用两条最小通用接缝解决（`seams.json` 全文零 `mcp__` 字面量）：
  - `custom_agent.rs` 在 `canonical` 分支增加 `else if tool.split_once("__").is_some_and(|(prefix, _)| prefix == "mcp") { Some(tool.as_str()) }`；
  - `mode_config_canonicalizer.rs` 的 `normalize_tools` 过滤条件改为 `valid_tools.contains(tool) || tool.starts_with(DYNAMIC_MCP_TOOL_PREFIX)`（直接复用文件已有的常量名，与上游 `normalize_added_tool_overrides` 写法一致）。
  运行时 `get_agent_tool_policy`（mode）或 `default_tools()`（subagent）给出的 `allowed_tools` 仍经 `resolve_product_tool_manifest` → `resolve_contextual_tool_manifest` 与实时 `ToolRegistry` 快照求交后出 schema。所以只有真实连接并注册的 MCP 工具才会出现在模型工具列表里；用户在原生 MCP 设置连接 `openalgo`（或关闭只读后重连）后，新开会话即可用上已声明的工具，无需通过改动 `.md` 文件触发重扫。默认 `OPENALGO_MCP_READ_ONLY=1` 时服务端不注册 14 个写工具，运行时自然不会对模型暴露它们；`execution` 的 6 个下单/改撤单写工具需用户在原生 MCP 设置把 `OPENALGO_MCP_READ_ONLY` 改为 `"0"` 并确认 `OPENALGO_MCP_TOOLSETS` 含 `orders`、重连后才会真实可用。
- **`mode` 与 `subagent` 的动态并入差异**：4 个 `subagent` 在 `tools` 中显式列出的工具就是 `default_tools()`，不自动并入其他 MCP 工具。`coach` 为 `kind: mode`（保留主模式选择地位），上游 `CustomMode` 默认 `include_dynamic_mcp_tools() == true` 会让 `merge_dynamic_mode_tools` 把所有已注册 `mcp__*`/`acp__*` 等未声明工具并入；种子在 `src/agentic/agents/definitions/custom/mode.rs` 给 `CustomMode` 增加最小接缝覆写 `fn include_dynamic_mcp_tools(&self) -> bool { false }`（与上游 `MinimalHarness`、`PaperWriting` 原生先例一致），`merge_dynamic_mode_tools` 首行即返回 `resolved_tools`。因此 coach 只拿到 frontmatter `tools` 中显式声明的工具，**不会混入任何未声明的 MCP/ACP 工具**，行情/账户/Analyzer 核实全部由 coach 用 `AgentSpawn` 派给子席完成。`readonly` 字段本身不过滤 MCP 写工具，写工具是否注册取决于 MCP 侧 `OPENALGO_MCP_READ_ONLY`。
- **`mode` 与 `subagent` 工具差异**：`subagent` 在 `tools` 中显式列出的工具精确替换默认表，不自动并入其他 MCP 工具；`mode` 即便显式写了非 MCP `tools` 白名单，`merge_dynamic_mode_tools` 仍按 `include_dynamic_mcp_tools` 自动并入当前全部已注册的 `mcp__*` 工具（`query.rs:160–171`）。`readonly` 字段本身不过滤 MCP 写工具；写工具是否注册取决于 MCP 侧 `OPENALGO_MCP_READ_ONLY`（默认 `"1"` 时不注册 14 个写工具）。

### 5.3 `AgentSpawn` 派发示例

```json
{
  "agent_id": "rb-15m",
  "agent_type": "openlvpa-quant-analyst",
  "prompt": "分析 rb2605（exchange=SHFE）15m 单级别量价时空。用 mcp__openalgo__get_historical_data 拉 bars=120 的 K 线，按需调只读研究工具。只给本级别量价时空分析，不给买卖信号；缺 OI/delta 写 null 并说明原因。"
}
```

用户也可直接在会话选择或切换到 `openlvpa-quant-coach`（`kind: mode`）作为总教练会话，由它自动调用 `AgentSpawn` 派发上述 4 个 `subagent`。

### 5.4 中文新手资料库与「关于」弹窗入口

- **存放位置**：中文新手资料库作为内置技能 `quant-onboarding` 的 `references/` 承载在 OpenBitFun 侧，随原生内置技能释放到 `%APPDATA%\openbitfun\skills\.system\quant-onboarding\references\`。未往 OpenAlgo MiniApp 私有目录重复存放第二份资料，MiniApp 原有文档与免责声明入口保持不变。
- **许可与来源**：24 篇教程均带来源 URL（或上游路径）与整理入库日期 `2026-12-31`（`retrieved_at` 字段）及版权许可说明，索引文件为同目录 `index.json`（保持 24 元素列表）。其中：20 篇衍生自上游仓内文档，属 `AGPL-3.0-only`，`source_url` 固定到上游 commit `59a10bb488eda1c590c1013a6da795e5a1c4a957` 并附该源文件最后提交日期 `upstream_commit_date`；1 篇（`cn-brokers-and-crypto.md`）为 OpenLVPA 自有券商插件整理稿（随插件 `AGPL-3.0-only`）；3 篇网页摘录（`openvarsity-openscript-syllabus.md`、`user-responsibilities.md`、`openvarsity-intro.md`）保留原站作者版权、来源 URL 与原站条款，不主张 OpenAlgo 仓库 AGPL-3.0 授权。

| 序号 | 文件名 | 中文主题 | 主要来源 URL / 路径 |
|:--:|:--|:--|:--|
| 1 | `what-is-openalgo.md` | OpenAlgo 是什么：平台定位与能力地图 | `docs/userguide/01-what-is-openalgo/README.md` |
| 2 | `key-concepts.md` | 新手核心概念速通：Key、会话、模式与接口契约 | `docs/userguide/03-key-concepts/README.md` |
| 3 | `installation.md` | 安装、更新与运行目录：上游方式与 OpenLVPA MiniApp 形态对照 | `docs/userguide/04-installation/README.md` |
| 4 | `first-time-setup.md` | 首次启动：建管理员账户、登录与首次安全设置 | `docs/userguide/05-first-time-setup/README.md` |
| 5 | `broker-connection.md` | 通用券商连接机制：密钥来源、登录会话与切换规则 | `docs/userguide/06-broker-connection/README.md` |
| 6 | `cn-brokers-and-crypto.md` | OpenLVPA 国内与加密数据源实操指南 | OpenLVPA `crates/seams/edge/assets/openalgo/brokers/` |
| 7 | `dashboard-and-apikey.md` | 仪表盘总览与 API Key 管理 | `docs/userguide/07-dashboard-overview/README.md` |
| 8 | `symbol-format.md` | 合约代码（Symbol）与交易所（Exchange）格式 | `docs/userguide/symbol-format/README.md` |
| 9 | `placing-first-order.md` | 下第一笔订单：从安全模拟到接口调用与订单常量 | `docs/userguide/10-placing-first-order/README.md` |
| 10 | `order-types.md` | 订单类型详解：市价、限价、SL、SL-M、产品与 GTT 触发单 | `docs/userguide/11-order-types/README.md` |
| 11 | `smart-basket-split-orders.md` | 智能单、篮子单与拆单：批量下单语义与部分失败风控 | `docs/userguide/12-smart-orders/README.md`（多来源合并整理） |
| 12 | `positions-and-holdings.md` | 持仓、资金、策略归属标签与平仓安全 | `docs/userguide/14-positions-holdings/README.md` |
| 13 | `market-data-and-history.md` | 行情与历史数据：history 接口、K 线周期与 OI/delta 口径 | `docs/api/market-data/history.md` |
| 14 | `option-chain-basics.md` | 期权链基础：optionchain 参数、Greeks 与字段解读 | `docs/api/options-services/optionchain.md` |
| 15 | `analyzer-mode.md` | Analyzer 模拟模式：安全练单、参数边界与手续费核算 | `docs/userguide/15-analyzer-mode/README.md` |
| 16 | `action-center-and-security.md` | Action Center 审批模式与安全设置面板 | `docs/userguide/27-security-settings/README.md` |
| 17 | `custom-indicators.md` | 原生自定义指标机制与四象乾坤使用边界 | `docs/custom-indicators.md` |
| 18 | `charting-terminal.md` | 图表终端使用指南：布局、OI、模板与回放边界 | `docs/userguide/32-charting-terminal/README.md` |
| 19 | `openscript-guide.md` | OpenScript 完整指南：Study、Strategy、回测与部署边界 | `docs/openscript.md` |
| 20 | `openvarsity-openscript-syllabus.md` | OpenScript 官方 46 章学习路径导读 | `https://www.openalgo.in/learn/openscript` |
| 21 | `python-strategies.md` | Python 策略托管指南：目录契约、调度与生命周期 | `docs/userguide/20-python-strategies/README.md` |
| 22 | `troubleshooting-faq.md` | 故障排查与常见问题：登录、下单、行情与恢复 | `docs/userguide/29-troubleshooting/README.md` |
| 23 | `user-responsibilities.md` | 使用者责任与平台边界（官方 Responsibilities 导读） | `https://docs.openalgo.in/responsibilities.md` |
| 24 | `openvarsity-intro.md` | Open Varsity 新手投资与风控入门导读 | `https://www.openalgo.in/learn` |

上表 `docs/...` 源路径对应链接前缀均为 `https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/`；逐篇精确 `source_url`、`source_path`、`upstream_commit` 与 `retrieved_at` 以 `references/index.json` 为唯一数据源。

- **界面入口**：NSH 原生「关于」弹窗（`src/nsh-ui/src/ui/AboutDialog.tsx`）新增 3 个原生按钮，三语文案走原生 `en-US.ts`/`zh-CN.ts`/`zh-TW.ts`：
  1. **本地量化新手资料（打开目录）**：点击后前端经原生桥调 `get_skill_configs`（传 `{ forceRefresh: true }` 触发原生技能刷新与内置技能懒释放，并返回含真实绝对路径 `path` 的列表），取 `quant-onboarding` 技能目录下 `references` 路径调原生 `reveal_in_explorer` 打开系统资源管理器；找不到技能或调用失败时弹出原生 `shell.about.openFailed` 错误 toast，不写死 `%APPDATA%` 字面量。
  2. **`OpenAlgo 官方文档`**：经原生 `openUrl` 打开 `https://docs.openalgo.in`。
  3. **`OpenVarsity 官方教程`**：经原生 `openUrl` 打开 `https://www.openalgo.in/learn`。

## 相关文档

- [Agent 提示词与角色文件配置](./agent-roles-and-prompts.md)
- [OpenAlgo stdio MCP 配置](./openalgo-mcp.md)
- [模型配置与会话模式](./model-and-modes.md)
- [多 Agent 量化交易全链路实操](./multi-agent-trading-workflow.md)
- [文档导航](../INDEX.md)
- [NOTICE（许可归属）](../../NOTICE)
