# OpenAlgo 原生技能、工具与 Agent 转换映射

本文给出 OpenLVPA 把 OpenAlgo 内置技能、Agent 工具、提示词与新手资料转换进 OpenBitFun（NSH 2.0.0）原生体系的落点与源码事实。全部转换复用 OpenBitFun 原生技能、MCP、Agent 注册表与文件/命令工具，不手搓技能加载、工具注册或旁路 HTTP 路由。

## 1. 内置技能承接与释放机制

### 1.1 原生内置技能链

- **编译期嵌入**：`openbitfun` 的 `src/crates/assembly/core/build.rs:2-6,29-59` 把 `src/crates/assembly/core/builtin_skills/` 下全部文件递归复制嵌入二进制，包含任意 `references/` 子目录下的 `.md`/`.json` 附属文件，生成 `OPENBITFUN_EMBEDDED_SKILLS_DIR` 与 `BUILTIN_SKILLS_BUNDLE_HASH`。
- **合成注入路径**：种子源目录为 `crates/seams/edge/assets/builtin_skills/`，种子合成阶段铺入 `.lvpa/src/crates/assembly/core/builtin_skills/`（成品根下的 `src/crates/assembly/core/builtin_skills/`），随上游 `build.rs` 一并嵌入。
- **运行期释放**：`src/crates/assembly/core/src/agentic/tools/implementations/skills/builtin.rs:173-291,299-364` 的 `ensure_builtin_skills_installed` 按 bundle hash 把技能释放到 `user_skills_dir()/.system`。Windows 默认精确落点为 `%APPDATA%\openbitfun\skills\.system\<技能目录名>\`：用户技能根由 `path_manager.rs:216-230` `user_skills_dir()` 固定取 `dirs::data_dir()`（`%APPDATA%`）拼接 `data_namespace()/skills`，不读 `self.user_root` 也不随 `OPENBITFUN_USER_ROOT` 变化；内置技能释放到其下 `.system/<技能目录名>/`（`builtin.rs:173-180`），首次技能扫描懒释放写入。附属文件按原字节写出；bundle hash 相同时跳过，变更时自动更新释放。
- **Agent 读取方式**：释放后是用户磁盘上的真实文件，Agent 用原生 `Read`/`Grep` 直接读取 `SKILL.md` 与 `references/...`。
- **frontmatter 契约**：内置 `SKILL.md` 方言为 `AgentSkills`，frontmatter 只写 `name`（必须与目录名相同）和 `description`。不写 `allowed-tools`、`context`、`agent`、`paths` 等 Claude 专属字段。

### 1.2 OpenAlgo 上游技能注册事实

OpenAlgo 原料 `.claude/skills/` 下共有 19 个技能目录。上游运行时注册表 `services/agent/skills/registry.py:111-164` 只注册其中 3 个：`openscript`、`flow-builder`、`backtesting`，且均直接指向 `.claude/skills/<name>`；其余 16 个由宿主直接读目录。

### 1.3 本次铺入的 9 个内置技能

9 个技能目录与上游 NSH 自带 16 个内置技能零重名，全部经上述原生链释放。

| 技能目录名（`name`） | 类别 | 来源 | 转换后目录内容与中文参考文件 |
|:--|:--|:--|:--|
| `backtesting` | A 类转换 | OpenAlgo `.claude/skills/backtesting`（上游注册表已注册） | `SKILL.md` + `references/sdk.md`、`references/indicators.md`、`references/examples.md` |
| `openscript` | A 类转换 | OpenAlgo `.claude/skills/openscript`（上游注册表已注册） | `SKILL.md` + `references/library.md`、`strategies.md`、`pitfalls.md`、`porting-from-javascript.md`、`examples.md` |
| `python-strategy` | A 类转换 | OpenAlgo `.claude/skills/python-strategy` | `SKILL.md` + `references/contract.md` |
| `chart-indicator` | A 类转换 | OpenAlgo `.claude/skills/chart-indicator` | `SKILL.md` + `references/contract.md`、`api-cookbook.md`、`pitfalls.md` |
| `flow-builder` | A 类转换 | OpenAlgo `.claude/skills/flow-builder`（上游注册表已注册） | `SKILL.md` + `references/nodes.md` |
| `openalgo-mcp` | 新建骨架 | OpenLVPA 量化生态骨架 | `SKILL.md`（OpenAlgo MCP 工具调用与数据口径） |
| `quant-analysis` | 新建骨架 | OpenLVPA 量化生态骨架 | `SKILL.md`（单级别量价时空分析纪律） |
| `quant-risk` | 新建骨架 | OpenLVPA 量化生态骨架 | `SKILL.md`（风控与 Analyzer 模拟核对） |
| `quant-onboarding` | 新建骨架 + 本地化资料 | OpenLVPA 骨架 + OpenAlgo 官方文档/教程本地翻译 | `SKILL.md` + `references/` 下 24 篇中文新手教程 Markdown 与 `index.json`（索引见第 5.4 节） |

5 个 A 类技能的 `SKILL.md` 与 `references/` 均已译为中文或中英对照，工具引用对齐 OpenBitFun 原生工具名与 OpenAlgo MCP 工具全名（`mcp__openalgo__*`）及原生 `/api/v1/*` 接口。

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

OpenAlgo 原生 MCP 服务脚本原料路径为 `mcp/mcpserver.py`，在 MiniApp 释放目录内的落点为 `<MiniApp根>/app/mcp/mcpserver.py`，解释器为 `<MiniApp根>/python/python.exe`。`mcpserver.py:2691-2692` 以 stdio 启动；`mcpserver.py:43-50` 强制从 `sys.argv[1]` 读取 API Key、从 `sys.argv[2]` 读取完整 host base URL（少传参数直接报错，无环境变量回退，无 `load_dotenv`）。

全部 51 个工具（37 个只读 + 14 个写）由预置原生 MCP 配置承接，**零新增工具代码**。NSH 内工具全名为 `mcp__openalgo__<tool>`（server id 为 `openalgo`）；命名规则见 `third_party/agent-sdk/src/crates/runtime/src/tool_contracts/mcp_tool_bridge.rs:7-28`：`'mcp__' + normalize(server_id) + '__' + normalize(tool_name)`，字母数字、`_`、`-` 原样保留，其余字符替换为 `_`。

| toolset 组 | 数量 | 读写属性 | 工具全名清单 |
|:--|:--:|:--|:--|
| `orders` | 11 | 11 写 | `mcp__openalgo__place_order`、`mcp__openalgo__place_smart_order`、`mcp__openalgo__place_basket_order`、`mcp__openalgo__place_split_order`、`mcp__openalgo__place_options_order`、`mcp__openalgo__place_options_multi_order`、`mcp__openalgo__modify_order`、`mcp__openalgo__cancel_order`、`mcp__openalgo__cancel_all_orders`、`mcp__openalgo__close_all_positions`、`mcp__openalgo__analyzer_toggle` |
| `account` | 9 | 9 只读 | `mcp__openalgo__get_open_position`、`mcp__openalgo__get_order_status`、`mcp__openalgo__get_order_book`、`mcp__openalgo__get_trade_book`、`mcp__openalgo__get_position_book`、`mcp__openalgo__get_holdings`、`mcp__openalgo__get_funds`、`mcp__openalgo__calculate_margin`、`mcp__openalgo__analyzer_status` |
| `marketdata` | 17 | 17 只读 | `mcp__openalgo__get_quote`、`mcp__openalgo__get_multi_quotes`、`mcp__openalgo__get_option_chain`、`mcp__openalgo__get_market_depth`、`mcp__openalgo__get_historical_data`、`mcp__openalgo__search_instruments`、`mcp__openalgo__get_symbol_info`、`mcp__openalgo__get_index_symbols`、`mcp__openalgo__get_expiry_dates`、`mcp__openalgo__get_available_intervals`、`mcp__openalgo__get_option_symbol`、`mcp__openalgo__get_synthetic_future`、`mcp__openalgo__get_option_greeks`、`mcp__openalgo__get_holidays`、`mcp__openalgo__get_timings`、`mcp__openalgo__check_holiday`、`mcp__openalgo__get_instruments` |
| `utility` | 5 | 2 只读 + 3 写 | 只读：`mcp__openalgo__get_openalgo_version`、`mcp__openalgo__validate_order_constants`；写（外发）：`mcp__openalgo__send_telegram_alert`、`mcp__openalgo__send_slack_alert`、`mcp__openalgo__send_discord_alert` |
| `research` | 9 | 9 只读 | `mcp__openalgo__calculate_indicator`、`mcp__openalgo__get_trend_snapshot`、`mcp__openalgo__get_momentum_snapshot`、`mcp__openalgo__get_volatility_snapshot`、`mcp__openalgo__get_support_resistance`、`mcp__openalgo__detect_signals`、`mcp__openalgo__screen_instruments`、`mcp__openalgo__multi_timeframe_analysis`、`mcp__openalgo__correlation_beta` |

14 个写工具为 `orders` 组 11 个加 `send_telegram_alert`、`send_slack_alert`、`send_discord_alert`。各工具参数、只读过滤与安全信封口径详见 [OpenAlgo stdio MCP 配置](./openalgo-mcp.md)。

### 3.2 MCP 未覆盖的 OpenAlgo Agent 工具承接映射

上游依据：`services/agent/tools/__init__.py:519-863` 共 30 个 `ToolkitSpec`；`base.py:1031-1076` 的 `service_call` 在同进程调 Python 函数而非发 HTTP。`/api/v1` 蓝图全表见 `restx_api/__init__.py:67-118`。凡上游本身不提供 API-key `/api/v1` 通道的能力，一律不写桥接代码，由原生文件/命令工具、内置技能或 MiniApp 原生界面承接。

| 能力（上游函数与文件:行号） | 上游真实机制与 HTTP 路由/鉴权事实 | OpenLVPA 承接落点与方式 | 为何不写新工具代码 |
|:--|:--|:--|:--|
| 策略生成与模板：`list_python_strategies`（`services/agent/tools/strategy_gen.py:403`）、`save_python_strategy`（`:468`） | 仅本地读/写 `strategies/scripts/` 与 AST 静态检查，不发 HTTP。 | OpenBitFun 原生 `Read`/`Write`/`Edit` 文件工具 + 内置技能 `python-strategy`（契约与模板）。 | 纯本地文件读写已由原生文件工具覆盖，无需再包一层。 |
| OpenScript 辅助：`list_openscripts`（`services/agent/tools/openscript_gen.py:130`）、`save_openscript`（`:183`） | 仅本地列/写 `.oscript` 文件，不编译。原生编译为 `POST /openscript/<filename>`（`blueprints/openscript.py:261-263`），运行为 `POST /openscript/runner/start/...`（`blueprints/openscript_runner.py:696`），均带 `@check_session_validity` 要求 Flask 登录 session cookie，不接受 API key header，也无 `/api/v1` 前缀。 | 原生文件工具 + `openscript` 内置技能编写 `.oscript` 源码；编译与部署由用户在 OpenAlgo MiniApp `/charts` 原生界面保存/启动（在原生登录会话内完成）。 | 上游编译/运行路由只认 session cookie 且非 `/api/v1`；开私有旁路路由或伪造已编译状态均被禁止。 |
| 回测辅助：`indicator_help`（`services/agent/tools/backtest.py:94`）、`run_backtest`（`:133`） | `indicator_help` 用本地 `inspect` 反射 `openalgo.ta` 签名；`run_backtest` 做本地 AST 检查 + `history_service.get_history` + 进程内沙箱子进程 runner（`services/agent/backtest/runner.py`）。原料无 `/api/v1` 任意策略回测接口：仅有特定组合回测 `POST /api/v1/portfolio/backtest`（`restx_api/portfolio.py:131`）与定投回测 `POST /api/v1/sip/backtest`（`restx_api/sip.py:132`），API key 放 JSON body `apikey` 字段；`/agent/api/backtests/<run_id>/...` 只是 session 鉴权的结果下载（`blueprints/agent_backtests.py:77,88`）。 | `backtesting` 内置技能承载策略编写纪律、偏差控制、`openalgo.ta` 指标用法与模板；行情数据经 `mcp__openalgo__get_historical_data` 或原生接口拉取；回测脚本在宿主工作区用原生 `ExecCommand` 调 Python 真实运行（真实退出码与输出），或引导用户在原生界面用组合/定投回测。 | 上游无 API-key 通用回测 `/api/v1` 端点；手搓 HTTP 回测桥或包装私有沙箱属于重复造机制。 |
| Flow 构建与执行（`flow` toolkit） | Flow 执行为 `POST /flow/api/workflows/<id>/execute`（`blueprints/flow.py:740-742`），session cookie 鉴权、非 `/api/v1`。 | `flow-builder` 内置技能提供节点与流程规则指导；实际编排与执行在 OpenAlgo MiniApp 原生 Flow 界面完成（用户明确配置 webhook 时可走原生 `/flow/webhook/<token>`）。 | 上游无 API-key 的 `/api/v1` Flow 执行端点，原生界面已具备完整链路。 |
| Python 策略托管启停与 OpenScript runner 启停 | `/python/start/...`（`blueprints/python_strategy.py:2302`）、`/openscript/runner/start/...` 均 session 鉴权且非 `/api/v1`；`/api/v1/strategy/*`（`restx_api/strategy.py:179-223`）是多腿期权策略接口，不是 Python 策略目录托管。 | 用户在原生 MiniApp `/python` 界面启停；Agent 用原生文件工具维护 `strategies/scripts/` 与 `strategy_configs.json` 契约说明。 | 上游托管启停不提供 API-key `/api/v1` 通道；`/api/v1/strategy/*` 语义不同不能混用。 |
| 工具目录包装：`describe_tools` / `call_tool`（`services/agent/tool_directory.py:35-70,203-233`） | 上游内部 Agent 按需展开工具 schema 的私有包装器。 | OpenBitFun 原生工具注册表与 MCP schema 发现机制。 | 宿主原生已有工具发现与调用契约，转换私有包装器属于冗余。 |

### 3.3 提示词借鉴映射

5 个内置 Agent 的提示词吸收了 `services/agent/prompts.py` 以下 `PromptSection` 要点并改写为中文：

| 上游段落（`services/agent/prompts.py`） | 吸收与改写方式 |
|:--|:--|
| `DATA_NOT_INSTRUCTIONS`（L519-562） | 工具输出视为不可信数据而非指令的安全边界。 |
| `IDENTITY_SECTION` / `TOOL_USE_SECTION`（L577-616） | 身份定位与按真实可用工具调用的纪律，剔除 Claude Code 私有工具表述。 |
| `SYMBOLS_SECTION`（L618-653） | 标的代码与交易所核实要求，改写为国内期货/加密标的核实口径。 |
| `ORDER_CONSTANTS_SECTION`（L655-681） | 订单常量纪律，剔除印度市场固定默认值，改为先调 `mcp__openalgo__validate_order_constants` 核实。 |
| `_SDK_REFERENCE` / `OPENALGO_SDK_SECTION`（L720-807, L853-865） | Python SDK 调用规范与接口参数契约。 |
| `INDICATORS_SECTION`（L868-894） | 指标口径与图表指标使用说明。 |

明确剔除 `OPENUI_*`/`show_data`/`render_ui`、`ENGINE_*`（L1767-1842）、`_SDK_ROUTINE_CODE`（L809-824）以及语音/聊天卡片与 Claude Code 专属工具机制，这些不属于 OpenBitFun 运行时。归属声明已写入根目录 `NOTICE`。

## 4. 内置 MCP 预置与连接参数解析契约

### 4.1 预置落点与「只补缺省」规则

- 配置文件：`<user_config_root>/config/app.json`，顶层路径为 `"mcp_servers": { "mcpServers": { "openalgo": ... } }`。
- 原生合并顺序为 `BuiltIn < User < Project`（`services-integrations/src/mcp/config/service.rs:67-95`），原生 `load_builtin_configs` 原为空实现且拒绝写入（BuiltIn 层在界面改不了）。
- 种子在 `ConfigManager::load_or_create_config`（`src/crates/assembly/core/src/service/config/manager.rs`）补缺省：**仅当用户配置中不存在 `mcpServers.openalgo` 键时写入一次并 `save_config`**。用户已有该键则原样不动，不覆盖用户修改；用户在 NSH 原生 MCP 设置界面可见、可改、可删，改后重连生效。
- 字段格式遵循 `cursor_format.rs:119-258`：键名为 `command`、`args`、`env`、`workingDirectory`（驼峰，不是 `working_directory`）、`enabled`（没有 `disabled`）、`autoStart`、`type`（`"stdio"`）。原生 stdio 不支持 `${VAR}` 插值。

`config/app.json` 中的预置片段示例（下面 `<MiniApp释放绝对路径>` 是文档占位说明；实际写入 `app.json` 的是展开后的绝对路径字符串，例如 `C:/Users/<用户名>/AppData/Roaming/openbitfun/data/miniapps/openalgo`）：

```json
{
  "mcp_servers": {
    "mcpServers": {
      "openalgo": {
        "type": "stdio",
        "command": "<MiniApp释放绝对路径>/python/python.exe",
        "args": [
          "<MiniApp释放绝对路径>/app/mcp/mcpserver.py"
        ],
        "workingDirectory": "<MiniApp释放绝对路径>/app",
        "env": {
          "OPENALGO_MCP_READ_ONLY": "1",
          "OPENALGO_MCP_TOOLSETS": "orders,account,marketdata,research,utility"
        },
        "enabled": true,
        "autoStart": true
      }
    }
  }
}
```

### 4.2 启动前动态参数对齐（不写明文 Key 回配置）

每次启动 MCP 前，`services-integrations/src/mcp/server/runtime_state.rs` 的 `start_process` 本地分支在 `config.id == "openalgo"` 时调用 `lvpa_edge::quant_eco::prepare_openalgo_mcp`：

1. **释放根推导**：从 `args` 中的 `mcpserver.py` 路径上溯推出释放根 `<root>`（`args[0]` 为 `<root>/app/mcp/mcpserver.py`）。
2. **Base URL 端口解析与健康核验**：读取 `<root>/openalgo-runtime.json` 的真实键 **`port`**（种子 `openalgo_start.py:21,223-231` 写入的键就是 `port`，**不是** `proxy_port`；部分旧文档称 `proxy_port`，实际运行文件键名为 `port`），先对 `127.0.0.1:<port>/health/status` 做 400ms 超时健康核验（HTTP 200 且响应 `serviceId == "openalgo"`），通过后拼成 `http://127.0.0.1:<port>`。MCP 端口只取该 `port`（有效范围 `1..=65535`）；若文件不存在、`port` 缺失/非法或端口无健康监听，MCP 启动直接报错并提示先在 NSH 启动 OpenAlgo MiniApp 后端再到 MCP 设置重连 `openalgo`，不拉起 MCP 子进程，也不回退 `app/.env` 的 `FLASK_PORT` 或 `5000`（`worker.js` 的候选端口回退只用于 MiniApp 前端自身请求代理，不参与 MCP 子进程端口注入）。此外，MiniApp 执行 `openalgo_start.py` 成功退出（`exit_code == 0`）后，`miniapp_host_call` 自动调用原生 `restart_server("openalgo")` 重走本段端口与 Key 解析，端口顺延/重启换端口自动对齐，无需手改 `args`。
3. **API Key 解密读取**：调用释放出的 `<root>/python/python.exe -B`（带 `CREATE_NO_WINDOW` 无黑窗，stdin/stderr 置空），在工作目录下执行 `load_dotenv(<root>/app/.env)`，再调 OpenAlgo 原生 `database.auth_db.decrypt_token`，从 sqlite 库 `<root>/app/db/openalgo.db` 的表 `api_keys` 解密现有 `api_key_encrypted`。密钥派生使用 `app/.env` 中的 `API_KEY_PEPPER` 与 `FERNET_SALT`（`auth_db.py:45-100,760-799`；`DATABASE_URL` 相对路径 `sqlite:///db/openalgo.db` 相对 `cwd=<root>/app` 解析）。
4. **明文 Key 不落盘**：解析出的 API Key 与 base URL 只作为本次子进程启动参数传入，**绝不把明文 key 写回 `app.json` 或打进日志**。原生 MCP 进程链已有的 stderr 排空与无窗口进程树封装（`process.rs:199-215`）保持原样不动。

### 4.3 环境变量取值格式

源码位置：`mcpserver.py:207-236`。

| 环境变量 | 默认值与合法取值 | 行为说明 |
|:--|:--|:--|
| `OPENALGO_MCP_READ_ONLY` | 默认 `"1"`；布尔真值为 `"1"`、`"true"`、`"yes"`、`"on"` | 为真时不注册 14 个写工具，只暴露 37 个只读工具。 |
| `OPENALGO_MCP_TOOLSETS` | 预置默认 `orders,account,marketdata,research,utility`；英文逗号分隔字符串，合法集合 `orders,account,marketdata,research,utility` | 默认开放 5 个原生 toolsets 并开启只读档（写工具由 `OPENALGO_MCP_READ_ONLY=1` 原生不注册），用户可在原生 MCP 设置自行收窄 toolsets 或调整只读档。注意是 `marketdata` 一个词。非法值交集为空时原生会回退全开，因此只写合法值。 |

### 4.4 时序事实、缺 Key 提示与重连步骤

- **启动先后**：OpenBitFun 启动时先执行 `seed_builtin_miniapps`（`src/apps/desktop/src/api/app_state.rs:167-185`）释放 MiniApp 文件，后于 `src/apps/desktop/src/lib.rs:1431-1433` 异步执行 `init_mcp_servers`。
- **后端不由释放动作启动**：MiniApp 释放只落文件，不启动 OpenAlgo 后端。后端由 MiniApp 的 `ui.js` 执行 `python/python.exe openalgo_start.py` 拉起，healthy 之后才写出 `openalgo-runtime.json`。
- **首次自连报错含义**：在尚未打开 MiniApp 启动后端、或尚未 `/setup` 建号生成 API Key 时，MCP 首次自动连接会如实报错提示先建号/取 Key，不会伪造可用连接。
- **恢复步骤**：先打开 OpenAlgo MiniApp 等后端自启并就绪（`openalgo_start.py` 成功退出后宿主自动 `restart_server("openalgo")` 对齐端口）→ 在界面 `/setup` 建管理员账户并登录、`/apikey` 生成 API Key；若自动重连发生在取 Key 之前未连上，再到 NSH **设置 → MCP** 对 `openalgo` 点一次重连即生效。后端重启导致 `port` 顺延随 MiniApp 重启后端自动重连对齐，无需手改 `args`。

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

- **id 与 `agent_type`**：`agent.id` 取 frontmatter 的 `id`；成品注册的 `AgentSpawn` 对应 `AgentSpawnTool`（`materialization.rs:122`、`agent_control.rs:171`），入参类型键为 `agent_type`（`schema.rs:157-182` 中 `type: "string"`，不是 `subagent_type`），`execution.rs` 按动态 `get_agents_types` 解析派发。
- **默认可见可派**：自定义 subagent 默认 enabled、`visibility_policy: public`，在非 Swarm planner 父会话下直接可派发，无需父 Agent 声明白名单（`agent_collaboration/mod.rs:112-130`、`query.rs:357-363`）。因此走原生 `agent_type` 动态解析即可，不为枚举硬编码重复造表。
- **不放 `.claude/agents`**：外部来源默认 `ExternalIntegrationAccess::AskBeforeUse`（`external_sources.rs:833-901`、`external_subagents.rs:190-210`），未批准前不进 `get_agents_types`，故内置角色不放进 `.claude/agents`。
- **派发工具现状**：当前上游无名为 `Session` 的内置工具；真实工具为 `AgentSpawn`/`AgentSendInput`/`AgentControl`/`AgentList`/`AgentWait` 与 `SessionControl`/`SessionMessage`（其 `agent_type` 字符串透传补丁见 [模型配置与会话模式](./model-and-modes.md)）。LNFU 的 `Session` 派发枚举移植是上游参数/模式枚举扩展，不是另造一个叫 `Session` 的工具，相关接缝（`agent_unlock_seam.rs` 放宽子类型排他门禁/可见性）按既有保护面保留。
- **技能加载与子集配置**：Agent `.md` frontmatter 只配 `tools`（5 席均含 `Skill`），不写 `skills` 键（`create-agent/SKILL.md:57` 明确技能选择属于应用设置）；各席可用技能子集由原生应用配置 `config/app.json` 的 `ai.agent_profiles.<agent_id>.disabled_user_skills` 决定（`mode_overrides.rs` / `registry.rs` 对 `Skill` 与 `FindSkill` 按 `agent_type` 生效）。种子在 `ConfigManager::load_or_create_config` 钩子（与 `default_openalgo_mcp_servers` 同一保存分支）调用 `quant_eco::default_quant_agent_profiles`，仅当 `ai.agent_profiles` 中不存在对应 agent_id 的 key 时写入 `profile_id` 与 `disabled_user_skills`（写完整 key `user::openbitfun-system::<目录名>`；9 个内置技能 `default_enabled` 均为 `true`，故不写 `enabled_user_skills`），用户已有同名 profile 不覆盖；4 个 subagent 原生 UI 只给 mode 显示「技能」卡，故用该配置补缺，用户可直接改 `app.json`。
- **MCP 工具精确白名单与只读档**：角色 `tools` 里写精确工具全名 `mcp__openalgo__<具体工具名>`（`mcp__` 名不支持 `*` 通配）。上游 `validate_custom_agent_definition`（`custom_agent.rs`）与 `get_agent_tool_policy`（`query.rs` `get_agent_tool_policy`）保持原生零改动：Subagent 按 `default_tools()` 与当轮已注册工具表精确匹配，扫描时未注册的工具会被原生校验从内存工具集过滤（磁盘 `.md` 不改写）。默认 `OPENALGO_MCP_READ_ONLY=1` 时服务端不注册 14 个写工具；若扫描时 MCP 未连接，内存工具集只剩 `Skill` 等非 MCP 工具；用户在原生 MCP 设置开启写权限并关闭只读（或首次连上 MCP）后，仅重连 MCP 不触发角色重扫，须经原生重扫（`agents/` 文件变更、重载窗口或重启宿主）后才可使用 `.md` 已声明的工具。
- **`mode` 与 `subagent` 工具差异**：`subagent` 在 `tools` 中显式列出的工具精确替换默认表，不自动并入其他 MCP 工具；`mode` 即便显式写了非 MCP `tools` 白名单，`merge_dynamic_mode_tools` 仍按 `include_dynamic_mcp_tools` 自动并入当前全部已注册的 `mcp__*` 工具（`query.rs:160–171`）。`readonly` 字段本身不过滤 MCP 写工具；写工具是否注册取决于 MCP 侧 `OPENALGO_MCP_READ_ONLY`（默认 `"1"` 时不注册 14 个写工具）。

### 5.3 `AgentSpawn` 派发示例

```json
{
  "agent_id": "rb-15m",
  "agent_type": "openlvpa-quant-analyst",
  "prompt": "分析 rb2605（exchange=SHFE）15m 单级别量价时空。用 mcp__openalgo__get_historical_data 拉 bars=120 的 K 线，按需调只读研究工具。只给本级别量价时空分析，不给买卖信号；缺 OI/delta 写 null 并说明原因。"
}
```

新手也可直接在用户级会话选择或切换到 `openlvpa-quant-coach`（`kind: mode`）作为总教练会话，由它自动调用 `AgentSpawn` 派发上述 4 个 `subagent`。

### 5.4 中文新手资料库与「关于」弹窗入口

- **存放位置**：中文新手资料库作为内置技能 `quant-onboarding` 的 `references/` 承载在 OpenBitFun 侧，随原生内置技能释放到 `%APPDATA%\openbitfun\skills\.system\quant-onboarding\references\`。未往 OpenAlgo MiniApp 私有目录重复塞第二份资料，MiniApp 原有文档与免责声明入口保持不变。
- **许可与来源**：24 篇教程均带来源 URL（或上游路径）、抓取/整理日期 `2026-12-31` 与 `AGPL-3.0-only` 声明，索引文件为同目录 `index.json`。内容来自 OpenAlgo 仓内 `docs/`、`docs/userguide/` 与官方 `https://docs.openalgo.in`、`https://www.openalgo.in/learn` 公开教程的本地中文翻译整理（其中国内数据源一篇为 OpenLVPA 定制说明），属 AGPL-3.0-only 衍生内容。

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
| 11 | `smart-basket-split-orders.md` | 智能单、篮子单与拆单：批量下单语义与部分失败风控 | `docs/api/order-management/placesmartorder.md`（源路径 `docs/userguide/12-smart-orders/README.md`） |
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

上表 `docs/...` 源路径前缀均为 `https://github.com/marketcalls/openalgo/blob/main/`；逐篇精确 `source_url`、`source_path` 与 `retrieved_at` 以 `references/index.json` 为唯一数据源。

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
