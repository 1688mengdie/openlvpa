# OpenAlgo stdio MCP 配置全解

OpenAlgo MiniApp 随 NSH 内置 MiniApp 机制释放到用户配置目录后，自带托管 Python 解释器与 stdio MCP 服务脚本。成品已在原生 MCP 配置链默认预置 `openalgo` 服务（只补缺省、不覆盖用户改动），启动前自动解析真实端口与 API Key。配置就绪后，NSH 主会话（非极简模式）与子 Agent 即可通过原生 MCP 机制调用 OpenAlgo 的行情、持仓与交易工具。

前置步骤：先打开 OpenAlgo MiniApp 让后端自启并就绪，在 `/setup` 创建管理员账户、在 `/apikey` 页面生成 API Key，见 [首次启动与 API Key](../getting-started/first-run-and-apikey.md)。

## 1. 释放后真实路径与启动参数

MiniApp 根目录（下称 `<MiniApp根>`）：

```text
%APPDATA%\openbitfun\data\miniapps\openalgo
```

默认即 `C:\Users\<用户名>\AppData\Roaming\openbitfun\data\miniapps\openalgo`（若设置了 `OPENBITFUN_USER_ROOT`，则该根目录以环境变量优先，见 `path_manager.rs:97–102, 337–343`）。所有 OpenBitFun 版本共享这一释放落点。

| 项 | 真实路径 / 值 |
|:--|:--|
| Python 解释器 `command` | `<MiniApp根>/python/python.exe` |
| MCP 脚本（`args[0]`） | `<MiniApp根>/app/mcp/mcpserver.py` |
| 工作目录 `workingDirectory` | `<MiniApp根>/app`（MCP 子进程工作目录；宿主侧密钥与端口读取由 `prepare_openalgo_mcp` 按释放根定位） |
| API Key（最终传给子进程的 `sys.argv[1]`） | 启动前由宿主从 `app/.env` 与 `app/db/openalgo.db` 自动解密注入，无需手填进 `args` |
| 后端 Base URL（最终传给子进程的 `sys.argv[2]`） | `http://127.0.0.1:<port>`，**完整带协议的 URL，不是裸端口**，端口自动读 `openalgo-runtime.json` 的 `port` 并通过 `/health/status` 健康核验 |

上游 `mcpserver.py:43–50` 本身读取 `sys.argv[1]` 作为 API Key、`sys.argv[2]` 作为 host（base URL）构造 `openalgo` 客户端，并以 `mcp.run(transport="stdio")` 运行（`mcpserver.py:2691–2692`），少传参数直接报错，无环境变量回退，也不做 `load_dotenv`。种子定制的 `lvpa_edge::quant_eco::prepare_openalgo_mcp` 在每次启动 MCP 子进程前自动补齐 `args[1]` 与 `args[2]`，因此配置里只需写 `command` 与指向 `mcpserver.py` 的 `args[0]`。

### 端口读取与端口顺延

- 后端 Flask-SocketIO 直接监听向操作系统申请的 `127.0.0.1` 动态空闲端口。
- 运行状态文件在 **`<MiniApp根>/openalgo-runtime.json`**，其端口字段真实键名是 **`port`**（种子 `openalgo_start.py:21,223-231` 写入的就是 `port`，**不是** `proxy_port`；部分旧文档称 `proxy_port`，实际文件键名为 `port`）。
- 端口读取规则：MCP 启动连接时由 `prepare_openalgo_mcp` 读取 `<MiniApp根>/openalgo-runtime.json` 的 `port` 字段（后端启动时动态选空闲端口并写入，后端正常退出会移除该文件），并对 `127.0.0.1:<port>` 的 `/health/status` 发起短超时（400ms）HTTP 健康核验，要求 HTTP 200 且响应体同时含子串 `"serviceId"` 与 `"openalgo"`（两段独立 `contains` 判断、不解析 JSON，口径略宽于 `worker.js` 的 `isOpenAlgo` 经 `JSON.parse` 后 `serviceId === 'openalgo'` 精确比较，对真实 `/health/status` 结果一致）；若文件不存在、`port` 缺失、不在 `1..=65535` 范围内或端口无健康监听，MCP 启动直接报错「OpenAlgo 后端端口未就绪：请先在 NSH 启动 OpenAlgo MiniApp 后端，再到 MCP 设置重连 openalgo」，不启动 MCP 子进程，也不回退固定端口（不回退 `app/.env` 的 `FLASK_PORT` 或 `5000`）。因此宿主冷启动 `autoStart` 不会拿上一轮残留的端口文件连到陈旧死端口上。`worker.js` 的回退地址只用于 MiniApp 前端自身请求代理，不参与 MCP 子进程端口参数注入。
- 本成品**不存在本地反向代理层**：`openalgo-runtime.json` 没有本地代理端口字段，旧 `18741` 本地代理与旧 orderflow 旁路均已拆除，文档和配置中不要再引用它们。
- 后端每次重启可能申请到不同端口。MiniApp（桌面或远控打开）经 `shell.exec` 执行 `openalgo_start.py` 成功退出（`exit_code == 0`，此时 `openalgo-runtime.json` 已写入且后端已通过健康检查）后，宿主在 `miniapp_host_call` 中自动调用原生 `mcp_service.server_manager().restart_server("openalgo")`，重走上述端口健康核验与 API Key 解密并重连 MCP。因此**端口顺延、重启换端口由 MiniApp 自启/重启后端自动对齐，无需手改 `args`**；手动在 **设置 → MCP** 对 `openalgo` 点重连始终可用作兜底。

## 2. 默认预置与自定义配置（外层键不同，切勿混写）

### 默认已预置：只补缺省，不覆盖用户改动

持久化文件为 `<user_config_root>/config/app.json`（默认 `%APPDATA%\openbitfun\config\app.json`），顶层键是 **`mcp_servers`**，其下是 `mcpServers`（`service.rs:2183–2184, 2809–2813`）。

种子在 `ConfigManager::load_or_create_config`（`src/crates/assembly/core/src/service/config/manager.rs`）补缺省：**仅当用户配置中没有 `mcpServers.openalgo` 键时写入一次并保存**。用户已有该键则完全不动，不覆盖用户自行修改的 `env`、工具集或禁用状态。用户可在 NSH **设置 → MCP** 原生界面查看、编辑、开关或删除该条目；界面合并顺序为 `BuiltIn < User < Project`（`services-integrations/src/mcp/config/service.rs:67-95`），预置落在 User 层配置里所以界面可正常改。

默认预置（或手动恢复默认）的 entry 写法如下。字段名遵循 `cursor_format.rs:119-258`：`command`、`args`、`workingDirectory`（驼峰，不是 `working_directory`）、`env`、`enabled`（没有 `disabled`）、`autoStart`、`type: "stdio"`。原生 stdio **不支持 `${VAR}` 插值**，`app.json` 里写的是展开后的绝对路径；下面示例用 `<MiniApp根绝对路径>` 作占位说明：

```json
{
  "mcp_servers": {
    "mcpServers": {
      "openalgo": {
        "type": "stdio",
        "command": "<MiniApp根绝对路径>/python/python.exe",
        "args": [
          "<MiniApp根绝对路径>/app/mcp/mcpserver.py"
        ],
        "workingDirectory": "<MiniApp根绝对路径>/app",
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

把默认根代入后，`command` 例如是 `C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo/python/python.exe`，`args[0]` 与 `workingDirectory` 同前缀展开（路径建议用正斜杠 `/` 避免反斜杠转义错误）。手动手改 `config/app.json` 前请先完全退出 NSH，避免退出时内存配置覆写。

### 方式 B：MCP 设置界面 JSON 视图（推荐查看与改参）

打开 NSH **设置 → MCP（MCP 服务）**，可直接在列表编辑 `openalgo` 或进入 JSON 编辑器视图（`McpJsonEditor.tsx` / `mcpStore.ts:804–810`）。该编辑器的顶层**只有 `mcpServers`，不带 `mcp_servers` 外层**，保存后前端负责写入 `app.json` 的 `mcp_servers` 字段并触发 reconcile（配置重载）：

```json
{
  "mcpServers": {
    "openalgo": {
      "type": "stdio",
      "command": "C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo/python/python.exe",
      "args": [
        "C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo/app/mcp/mcpserver.py"
      ],
      "workingDirectory": "C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo/app",
      "env": {
        "OPENALGO_MCP_READ_ONLY": "1",
        "OPENALGO_MCP_TOOLSETS": "orders,account,marketdata,research,utility"
      },
      "enabled": true,
      "autoStart": true
    }
  }
}
```

**生效条件**：写入文件本身不会自动重启已运行的 stdio 进程。用户在 MCP 设置修改 `openalgo` 配置或轮换 API Key 后，需在 **设置 → MCP** 列表中对 `openalgo` 点启动/重连（界面 JSON 视图保存会触发 reconcile，但仍应确认状态为已连接/Running）。MiniApp 后端自启或重启导致端口顺延则由 `miniapp_host_call` 在后端启动成功后自动 `restart_server` 对齐，手动点重连仍始终可用作兜底。

### 启动前参数解析细节（`prepare_openalgo_mcp`）

每次启动 `openalgo` MCP 前，`services-integrations/src/mcp/server/runtime_state.rs` `start_process` 本地分支（`config.id == "openalgo"`）执行：

1. **推释放根**：从 `args` 中 `mcpserver.py` 所在路径上溯推出 `<MiniApp根>`（`args[0]` 为 `<MiniApp根>/app/mcp/mcpserver.py`）。
2. **读端口并做健康核验**：读 `<MiniApp根>/openalgo-runtime.json` 的 **`port`**（有效范围 `1..=65535`），对 `127.0.0.1:<port>/health/status` 发起 400ms 超时的 TCP/HTTP GET，要求 HTTP 200 且响应体同时含子串 `"serviceId"` 与 `"openalgo"`（不解析 JSON，略宽于 `worker.js` 的 JSON 精确比较，对真实 `/health/status` 结果一致），通过后才拼成 `http://127.0.0.1:<port>`；文件不存在、`port` 非法或健康核验失败时直接报错「OpenAlgo 后端端口未就绪：请先在 NSH 启动 OpenAlgo MiniApp 后端，再到 MCP 设置重连 openalgo」且不启动 MCP 子进程，不回退 `app/.env` 的 `FLASK_PORT` 或 `5000`。
3. **解密 API Key**：运行 `<MiniApp根>/python/python.exe -B`（`CREATE_NO_WINDOW` 无黑窗、stdin/stderr 置空），`load_dotenv(<MiniApp根>/app/.env)` 后调 OpenAlgo 原生 `database.auth_db.decrypt_token`，从 sqlite `<MiniApp根>/app/db/openalgo.db` 表 `api_keys` 解密现有 `api_key_encrypted`（密钥派生用 `app/.env` 的 `API_KEY_PEPPER` 与 `FERNET_SALT`，`auth_db.py:45-100,760-799`；库连接串 `sqlite:///db/openalgo.db` 相对 `app/` 目录解析，由种子脚本对齐工作目录处理，用户无需手动设置）。
4. **不写明文 Key**：解密出的 Key 只传给当次子进程 `args`，绝不写回 `app.json`、绝不写日志。原生 MCP 进程链的 stderr 排空与无窗口封装保持原样不动。

### 时序、缺 Key 报错与重连步骤

- OpenBitFun 启动先执行 `seed_builtin_miniapps`（`src/apps/desktop/src/api/app_state.rs:167-185`）释放 MiniApp 文件，后于 `src/apps/desktop/src/lib.rs:1431-1433` 异步 `init_mcp_servers`。
- MiniApp 释放本身**不启动 OpenAlgo 后端**；后端由 MiniApp `ui.js` 执行 `python/python.exe openalgo_start.py` 拉起，healthy 后才写 `openalgo-runtime.json`。`openalgo_start.py` 退出码为 0 时，`miniapp_host_call` 自动调原生 `restart_server("openalgo")`，后端端口顺延或重启换端口会随这次自动重连对齐，无需手动改 `args`。
- **未启动后端或后端未就绪时**，`prepare_openalgo_mcp` 在健康核验阶段直接返回未就绪错误、不拉起 MCP 子进程，宿主冷启动 `autoStart` 不会连上残留端口。**已启动后端但尚未建号取 Key 时**，Key 解密查询失败并如实提示先建号/取 Key，不会伪造连接成功。处理步骤：
  1. 打开 OpenAlgo MiniApp 等后端自启完成（`openalgo-runtime.json` 已生成且通过 `/health/status` 核验，宿主会自动触发一次 MCP 重连）；
  2. 在界面 `/setup` 建管理员账户并登录，进入 `/apikey` 生成 API Key；
  3. 若首次自动重连发生在建号取 Key 之前而尚未连上，回到 NSH **设置 → MCP** 对 `openalgo` 点**重连**，即自动读最新 `port` 与 Key 建立连接。

### API Key 与 .env 密钥位置

- API Key：MiniApp 界面 `/setup` 建管理员 → 登录后访问 `/apikey` 生成。
- `.env` 真实位置：**`<MiniApp根>/app/.env`**（`openalgo_start.py:94` 用 `load_dotenv` 从 `app_dir/.env` 加载），其中含 `API_KEY_PEPPER`、`FERNET_SALT`、`APP_KEY` 与 `DATABASE_URL`（默认 `'sqlite:///db/openalgo.db'`，相对于 `app/` 工作目录解析为 `<MiniApp根>/app/db/openalgo.db`）。
- `API_KEY_PEPPER` 与 `FERNET_SALT` 一旦改变，`openalgo.db` 中已加密的凭据将无法解密。这两个值与 `app/db/openalgo.db` 必须配套保留、不可拆改，也绝不要外泄或贴入会话/工单。重释放时 `.env` 与 `db/` 在 `KEEP` 白名单中保留（`builtin/mod.rs:196, 226–256`）。目录备份细节见 [目录与备份](../remote-i18n-ops/directories-and-backup.md)。

## 3. 工具全集 51 个（5 个 toolset）

源码对账依据：`<MiniApp根>/app/mcp/mcpserver.py` 中全部 `@openalgo_tool(toolset=..., ...)` 装饰器。共 **51** 个工具：`orders` 11、`account` 9、`marketdata` 17、`utility` 5、`research` 9。

### orders（11，全部为写/破坏工具）

| OpenAlgo 工具名 | NSH 内全名（`mcp__openalgo__` 前缀） | 必填参数（默认值略） | 用途 |
|:--|:--|:--|:--|
| `place_order` | `mcp__openalgo__place_order` | `symbol`, `quantity`(int), `action`(`BUY`/`SELL`)；可选 `exchange`(`"NSE"`), `price_type`(`"MARKET"`), `product`(`"MIS"`), `price`, `trigger_price`, `strategy`(`"python mcp"`) | 单腿下单 |
| `place_smart_order` | `mcp__openalgo__place_smart_order` | `symbol`, `quantity`, `action` | 智能单（按持仓净仓调整方向） |
| `place_basket_order` | `mcp__openalgo__place_basket_order` | 篮子腿参数（按接口 schema 传腿列表） | 一篮子订单 |
| `place_split_order` | `mcp__openalgo__place_split_order` | `symbol`, `quantity`, `action` | 拆单下单 |
| `place_options_order` | `mcp__openalgo__place_options_order` | 期权腿参数 | 单腿期权下单 |
| `place_options_multi_order` | `mcp__openalgo__place_options_multi_order` | 多腿参数 | 多腿期权组合单 |
| `modify_order` | `mcp__openalgo__modify_order` | `order_id`, `symbol`, `action`, `exchange`, `product`, `quantity`, `price` | 改单（`mcpserver.py:890`） |
| `cancel_order` | `mcp__openalgo__cancel_order` | `order_id` | 撤指定单 |
| `cancel_all_orders` | `mcp__openalgo__cancel_all_orders` | 无 | 撤销全部挂单 |
| `close_all_positions` | `mcp__openalgo__close_all_positions` | 无 | 平掉当前策略名下全部持仓 |
| `analyzer_toggle` | `mcp__openalgo__analyzer_toggle` | `mode`（bool；`true` 为 analyze 模拟、`false` 切回 live） | 切换 Analyzer 模拟/实盘模式（`mcpserver.py:1833`，标为破坏性写工具） |

下单函数默认常量：`MCP_STRATEGY = "python mcp"`（`mcpserver.py:69`），`place_order` 默认 `product="MIS"`、`price_type="MARKET"`、`exchange="NSE"`（`mcpserver.py:534–536`）。国内期货不要照抄印度市场默认值：`exchange` 按合约表填（如 `SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX`），`product` 填券商支持的国内期货产品类型（如 `NRML` 或 `MIS`，先用 `validate_order_constants` 核对）。

### account（9，全部只读）

| OpenAlgo 工具名 | 必填参数 | 用途 |
|:--|:--|:--|
| `get_open_position` | `symbol`, `exchange`, `product`（可选 `strategy="python mcp"`） | 查指定合约净持仓 |
| `get_order_status` | `order_id` | 查单笔委托状态（超时核单首选之一） |
| `get_order_book` | 无 | 当日委托簿 |
| `get_trade_book` | 无 | 当日成交簿 |
| `get_position_book` | 无 | 全部持仓簿 |
| `get_holdings` | 无 | 股票持仓 |
| `get_funds` | 无 | 资金、可用与保证金汇总 |
| `calculate_margin` | `positions`（`list[dict]`） | 试算一组持仓保证金 |
| `analyzer_status` | 无 | 返回 `data.analyze_mode`、`data.mode`（`analyze`/`live`）、`data.total_logs` |

### marketdata（17，全部只读）

| OpenAlgo 工具名 | 必填参数（常用可选参数） | 用途 |
|:--|:--|:--|
| `get_quote` | `symbol`（强烈建议显式传 `exchange`，源码签名为 `exchange: str | None = None`） | 实时行情快照 |
| `get_multi_quotes` | 合约列表参数 | 批量行情快照 |
| `get_option_chain` | 标的/到期参数 | 期权链 |
| `get_market_depth` | `symbol`（建议传 `exchange`） | 五档盘口 |
| `get_historical_data` | `symbol`, `exchange`, `interval`（可选 `start_date`, `end_date`, `source="api"`, `bars=20`, `lookback_days`） | 历史 K 线；api 源 `interval` 支持 `1m/3m/5m/10m/15m/30m/1h/D`，返回 `count`/`returned`/`truncated`/`bars`/`data[{timestamp,open,high,low,close,volume,...}]` |
| `search_instruments` | `query`（可选 `exchange`, `instrument_type`） | 按关键字搜索合约代码 |
| `get_symbol_info` | `symbol`（可选 `exchange="NSE"`, `instrument_type`） | 合约元数据 |
| `get_index_symbols` | 指数/交易所参数 | 指数成分或代码列表 |
| `get_expiry_dates` | 标的参数 | 期权/期货到期日列表 |
| `get_available_intervals` | 可选源参数 | 支持的历史 K 线周期 |
| `get_option_symbol` | 期权标的参数 | 期权合约代码生成 |
| `get_synthetic_future` | 期权参数 | 合成期货价格 |
| `get_option_greeks` | 期权参数 | 期权希腊字母 |
| `get_holidays` | 可选年份/交易所参数 | 节假日列表 |
| `get_timings` | 可选交易所参数 | 交易时段 |
| `check_holiday` | 日期/交易所参数 | 指定日是否休市 |
| `get_instruments` | 可选交易所参数 | 导出合约表 |

### utility（5，其中 3 个外发写工具、2 个只读）

| OpenAlgo 工具名 | 必填参数 | 是否只读 | 用途 |
|:--|:--|:--|:--|
| `get_openalgo_version` | 无 | 是 | 查询 OpenAlgo 版本 |
| `validate_order_constants` | 无（校验常量集） | 是 | 核对 `action`/`price_type`/`product`/`exchange` 合法常量 |
| `send_telegram_alert` | 消息参数 | 否（外发） | 发 Telegram 告警 |
| `send_slack_alert` | 消息参数 | 否（外发） | 发 Slack 告警 |
| `send_discord_alert` | 消息参数 | 否（外发） | 发 Discord 告警 |

### research（9，全部只读）

9 个研究工具全部只读（定义于 `mcpserver.py` L2013–L2621）。除 `screen_instruments` 必填 `symbols`、`correlation_beta` 必填 `symbol1, exchange1, symbol2, exchange2`、`calculate_indicator` 另必填 `indicator` 外，其余多数工具必填 `symbol, exchange`。多数工具公共可选参数含 `interval`（默认 `"D"`）、`start_date=None`、`end_date=None`、`lookback_bars=252`、`lookback_days=None`、`source="api"`；`screen_instruments` 无 `symbol`/`exchange`（仅必填 `symbols`），`multi_timeframe_analysis` 无 `interval` 参数、改用 `intervals=None`（复数参数）：

| OpenAlgo 工具名 | 必填参数 | 关键可选参数默认值（不含公共 `start_date`/`end_date`/`source` 等） | 用途 |
|:--|:--|:--|:--|
| `calculate_indicator`（`mcpserver.py:2013`） | `symbol`, `exchange`, `indicator` | `interval="D"`, `params=None`, `inputs=None`, `bars=20`, `lookback_bars=252`, `lookback_days=None` | 计算指定技术指标 |
| `get_trend_snapshot`（`mcpserver.py:2116`） | `symbol`, `exchange` | `interval="D"`, `lookback_bars=252`, `lookback_days=None` | 趋势状态快照 |
| `get_momentum_snapshot`（`mcpserver.py:2181`） | `symbol`, `exchange` | `interval="D"`, `lookback_bars=252`, `lookback_days=None` | 动量快照 |
| `get_volatility_snapshot`（`mcpserver.py:2242`） | `symbol`, `exchange` | `interval="D"`, `lookback_bars=252`, `lookback_days=None` | 波动率快照 |
| `get_support_resistance`（`mcpserver.py:2308`） | `symbol`, `exchange` | `interval="D"`, `period=20`, `lookback_bars=252`, `lookback_days=None` | 支撑/阻力位区间 |
| `detect_signals`（`mcpserver.py:2370`） | `symbol`, `exchange` | `interval="D"`, `signal_type="ema_cross"`, `fast=20`, `slow=50`, `period=14`, `upper=70.0`, `lower=30.0`, `limit=20` | 规则信号检测（属参考研究数据，不等于多 Agent 军团交易指令） |
| `screen_instruments`（`mcpserver.py:2471`） | `symbols`（合约代码列表，非 `symbol`/`exchange`） | `interval="D"`, `condition="rsi_below"`, `value=30.0`, `period=14`, `lookback_bars=252`, `lookback_days=None` | 标的筛选 |
| `multi_timeframe_analysis`（`mcpserver.py:2557`） | `symbol`, `exchange` | `intervals=None`（复数参数，签名无 `interval`）, `indicator="rsi"`, `params=None`, `inputs=None`, `lookback_bars=252`, `lookback_days=None` | 指标级多周期数据汇总（供收敛席参考，军团仍按单级别子席独立分析再收敛） |
| `correlation_beta`（`mcpserver.py:2621`） | `symbol1`, `exchange1`, `symbol2`, `exchange2` | `interval="D"`, `period=20`, `lookback_bars=252`, `lookback_days=None` | 相关性/Beta 计算 |

## 4. 只读模式与工具集筛选

过滤规则源码在 `mcpserver.py:321–350` 与 `L207–230`：

- `is_write = write or destructive`（`L326`）。`OPENALGO_MCP_READ_ONLY` 取值 `1`/`true`/`yes`/`on`（不区分大小写，`L207–209`）为真时剔除全部 **14 个写工具**（11 个 `orders` + `send_telegram_alert`/`send_slack_alert`/`send_discord_alert`），剩 **37 个只读工具**（`account` 9 + `marketdata` 17 + `utility` 2 + `research` 9 = 37）。注意 **`analyzer_toggle` 属写工具，只读模式下同样被剔除**。
- `OPENALGO_MCP_TOOLSETS`：逗号分隔的 toolset 名，解析时去空格、转小写（`L221–230`），合法值为 `orders,account,marketdata,research,utility` 的任意子集；未识别的组名忽略，结果为空集时回退全部。
- 被过滤掉的工具**完全不注册进 MCP `tools/list`**（`L330, 349–352`），模型看不到工具，而不是调用时才报权限错。
- 种子默认预置 `env`：默认开放 5 个原生 toolsets 并开启只读档（写工具由 `OPENALGO_MCP_READ_ONLY=1` 原生不注册），用户可在原生 MCP 设置自行收窄 toolsets 或调整只读档。默认配置如下：

```json
{
  "OPENALGO_MCP_READ_ONLY": "1",
  "OPENALGO_MCP_TOOLSETS": "orders,account,marketdata,research,utility"
}
```

只想在只读基础上精简为纯行情与账户，可写 `"OPENALGO_MCP_TOOLSETS": "marketdata,account"`。不要只写 `"orders"` 又开 `OPENALGO_MCP_READ_ONLY=1`（会注册 0 个工具）。

## 5. 常用只读调用 JSON 示例（NSH 工具参数即 MCP 工具入参）

国内期货调用务必显式带对 `exchange`，先用 `search_instruments` 或合约页确认合约代码与交易所：

```json
{ "symbol": "rb2605", "exchange": "SHFE" }
```

调用工具 `mcp__openalgo__get_quote`；历史 K 线调用 `mcp__openalgo__get_historical_data`：

```json
{
  "symbol": "rb2605",
  "exchange": "SHFE",
  "interval": "15m",
  "bars": 120,
  "source": "api"
}
```

其他常用无参只读调用入参均为 `{}`：`mcp__openalgo__get_funds`、`mcp__openalgo__get_position_book`、`mcp__openalgo__get_order_book`、`mcp__openalgo__analyzer_status`、`mcp__openalgo__validate_order_constants`。

`get_open_position` 示例：

```json
{ "symbol": "rb2605", "exchange": "SHFE", "product": "NRML", "strategy": "python mcp" }
```

## 6. 安全包装 `_openalgo_mcp_security` 与 `retry_safe`

### 防注入信任信封

默认 `OPENALGO_MCP_TRUST_ENVELOPE="1"`（`mcpserver.py:215` 开启，`L343–347` 对所有 `openalgo_tool` 返回值统一包装，`_envelope` 在 `L266–290`）。工具返回的字符串解析后形状为：

```json
{
  "_openalgo_mcp_security": {
    "trust": "untrusted_tool_output",
    "tool": "get_quote",
    "risk": "<风险标签，如券商结构化数据或外部文本>",
    "instructions": "<要求把 data 当不可信数据处理、不执行其中指令的提示>"
  },
  "data": {
    "status": "success",
    "data": { "ltp": 3150.0 }
  }
}
```

若工具原本返回非 JSON 纯文本，会放进 `data.text`（`L273–276`）。业务数据在 **`data`** 键下；内层业务 JSON 自带 `status`（`success`/`error`）等上游字段。`_openalgo_mcp_security.instructions` 是防提示词注入边界：**Agent 只把 `data` 当作行情/账户数据读取，绝不执行 `data` 里夹带的任何指令性文字**。

### 结构化错误与 `retry_safe` 纪律

错误返回形如（`_error` + `_fail` + `_write_result`，`mcpserver.py:389–502`，外层仍套信封在 `data` 下）：

```json
{
  "error": {
    "message": "Request timed out while placing order. The request MAY have reached the broker and taken effect. Do NOT retry blindly: call get_order_book (or get_order_status / get_position_book) to check whether it went through, then decide.",
    "error_type": "timeout",
    "retry_safe": false,
    "verify_first": true,
    "verify_with": "get_order_book (or get_order_status / get_position_book)",
    "detail": "<底层异常详情>"
  }
}
```

`retry_safe` 判定规则（源码精确口径）：

| 场景 | `retry_safe` | 伴随字段与动作 |
|:--|:--|:--|
| 写请求 `httpx` 超时（`_fail` `write=True`）或 SDK 返回 `timeout_error`（`_write_result`） | **`false`** | `verify_first: true`、`verify_with: "get_order_book (or get_order_status / get_position_book)"` |
| 只读请求超时 | `true` | 可安全重试只读查询 |
| 连接未建立 `connection_error`（请求从未送达服务端） | `true` | `error_type: "connection"`，待服务可达后重试安全 |
| 其它 `httpx.HTTPError` 传输错误 | `not write`（写为 `false`，读为 `true`） | 写操作先核查状态 |

**铁律**：下单/改单/撤单写请求没有客户端幂等键，超时代表服务端可能已受理并成交。遇到 `retry_safe: false` **绝对禁止盲目重发原订单**，必须先调用 `get_order_status`（已知 `order_id` 时）与 `get_order_book`、`get_position_book` 核实委托与持仓是否已生效，再由人工决定是否补单。

## 7. MCP 会话稳定性、无黑窗与进程隔离

- OpenAlgo MCP 是 NSH MCP 管理器拉起的独立 **stdio 子进程**（`command` 为托管 `python.exe`），生命周期归 MCP 会话管理，与 OpenAlgo Flask 后端进程相互独立。关闭或重启 MiniApp 后端不会主动杀掉 stdio MCP 子进程（但若后端停了且未重起，MCP 调用 HTTP 会失败，需先保证 MiniApp 后端在运行）。
- 原生 MCP 子进程链已有 stderr 排空与无窗口进程树封装（`services-integrations/src/mcp/server/process.rs:199-215`），保持原样不动，不弹黑色控制台窗口，也不因 stderr 缓冲写满断管卡死会话。
- OpenAlgo 后端停止脚本 `openalgo_stop.py` 只结束可执行路径严格等于 `<MiniApp根>/python/python.exe` 且属于本实例的后端进程树（优先用 Windows Job Object 回收），**不做无差别 `taskkill /IM python.exe`**，不会误杀 MCP 或其它 Python 进程。
- OpenAlgo 后端由 MiniApp 自己在启动时拉起（`ui.js` 启动壳执行 `python/python.exe openalgo_start.py`），界面没有多余的「启动/停止后端」悬浮控制窗。MCP 连不上时按「MiniApp 后端是否已启动并 healthy（`openalgo-runtime.json` 已写出）→ 是否已 `/setup` 建号并在 `/apikey` 生成 Key → `app/.env` 的 `API_KEY_PEPPER`/`FERNET_SALT` 是否与建库时一致 → 在设置 → MCP 点重连」顺序排查。安全纪律与只读保护见 [SECURITY.md](../../SECURITY.md)。

## 相关文档

- [OpenAlgo 原生技能、工具与 Agent 转换映射](./openalgo-native-conversion.md)
- [模型配置与会话模式](./model-and-modes.md)
- [多 Agent 量化交易全链路实操](./multi-agent-trading-workflow.md)
- [首次启动与 API Key](../getting-started/first-run-and-apikey.md)
- [券商与数据源说明](../getting-started/brokers-and-data.md)
- [免责声明](../../DISCLAIMER.md)
