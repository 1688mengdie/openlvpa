# OpenAlgo 券商契约、登录会话链与 OpenBitFun MiniApp 桥接技术说明

## 1. 取证基线

- **取证日期时间**：2027-01-01 12:11:14 UTC+8（UTC+8）。
- **原料 `openalgo`（只读）**：分支 `main`，commit `bad7503d0450a88715bb0a7088d3973f9f5efdfb`，本地路径 `E:/lvpa-baselines/openalgo`。
- **原料 `openbitfun`（只读）**：分支 `main`，commit `3dab058366d460e6ec142852211cc2a9bebefc6f`，本地路径 `E:/lvpa-baselines/openbitfun`；上游仓 `https://github.com/GCWing/BitFun.git`。
- **种子 `openlvpa`**：分支 `fix/45-miniapp-broker-agent`，审计基线 commit `d06cf20e5c23ae185fba437a6eb609e80e793fcc`（与 `d951cd3e66223620eb3efcd40d2df1dc2081c653` 相比仅 `AGENTS.md` 文档规则变动，代码、脚本与资产逐字节相同），上游仓 `https://github.com/1688mengdie/openlvpa`。

### 1.1 路径与定位约定

- **全文定位纪律**：所有代码与资产定位一律只用「文件相对路径 + 类/函数/方法/常量/字段签名」，不使用行号或字节偏移量。
- 除各节特别说明外，路径归属如下：
  - `broker/...`、`blueprints/...`、`services/...`、`restx_api/...`、`database/...`、`utils/...`、`websocket_proxy/...`、`frontend/...`、`mcp/...` 与根级 `app.py`、`cors.py`、`csp.py`、`limiter.py` 等，相对 OpenAlgo 原料根 `E:/lvpa-baselines/openalgo`（标注「上游」时亦指该根）。
  - `src/...` 与标注「NSH 上游」的路径，相对 OpenBitFun 原料根 `E:/lvpa-baselines/openbitfun`。
  - `crates/...`、`scripts/...` 与「种子」标注路径，相对种子仓根 `E:/openlvpa`；第 7 节表格中的 `brokers/` 均指种子 `crates/seams/edge/assets/openalgo/brokers/`。

### 1.2 网络官方文档核实记录（docs.openalgo.in）

以下网络页面均通过 `curl.exe -sSL --max-time 15` 实际拉取 GitBook Markdown 正文并逐页正读核对。注意 `docs.openalgo.in` 的多个 URL slug 与页面 H1 标题不一致，引用时须以实际读到的 H1 与正文主题为准：

| 核实 URL | 实际读到的 H1 / 页面标题 | 备注 |
|:--|:--|:--|
| `https://docs.openalgo.in/llms.txt` | `Documentation` 全站索引 | 确认 `.md` 后缀取 Markdown 与 `llms-full.txt`；另记失效 404 地址 |
| `https://docs.openalgo.in/developers/design-documentation/33-broker-folder-explanations.md` | `33 - Broker Folder Explanations` | URL 与标题一致 |
| `https://docs.openalgo.in/developers/design-documentation/broker-integration-checklist.md` | `09 - REST API Documentation` | **slug 与 H1 不符**（slug 像 checklist，正文是 REST API） |
| `https://docs.openalgo.in/developers/design-documentation/broker-integerations.md` | `04 - Cache Architecture` | **slug 与 H1 不符且 slug 拼写为 integerations**（正文是缓存架构，非券商开发指南） |
| `https://docs.openalgo.in/developers/design-documentation/52-broker-factory-implementation.md` | `52 - Broker Factory Implementation` | URL 与标题一致 |
| `https://docs.openalgo.in/connect-brokers/broker-configuration.md` | `Broker Configuration and Switching` | URL 与标题一致 |
| `https://docs.openalgo.in/api-documentation/v1/data-api/history.md` | `History` | URL 与标题一致 |
| `https://docs.openalgo.in/api-documentation/v1/websockets.md` | `Websockets` | URL 与标题一致 |
| `https://docs.openalgo.in/api-documentation/v1/orders-api/placeorder.md` | `Placeorder` | 下单页真实路径（旧猜测地址见下方 404 提醒） |

> **404 失效地址提醒**：`https://docs.openalgo.in/api-documentation/v1/order-api/place-order.md` 已实测返回 Page Not Found，不可引用；下单接口真实文档地址是 `https://docs.openalgo.in/api-documentation/v1/orders-api/placeorder.md`。

以下为各 URL 逐页核实到的关键契约事实明细：

1. URL：`https://docs.openalgo.in/llms.txt`
   - 标题：Documentation 全站索引（列出全部页面的 `.md` 地址）。
   - 核实事实：确认文档站支持在页面 URL 后直接加 `.md` 获取结构化 Markdown 正文，并提供 `https://docs.openalgo.in/llms-full.txt` 全量导出与 GitBook MCP 检索接口。券商集成相关条目落在 `developers/design-documentation/` 下，公开 REST 与 WebSocket 契约落在 `api-documentation/v1/` 下。
   - 已核实为失效地址（返回 Page Not Found，不可引用）：`https://docs.openalgo.in/api-documentation/v1/order-api/place-order.md`；下单页真实路径是 `orders-api/placeorder.md`。

2. URL：`https://docs.openalgo.in/developers/design-documentation/33-broker-folder-explanations.md`
   - 实际 H1 标题：`33 - Broker Folder Explanations`
   - 核实到的关键契约事实：
     - 每个券商目录 `broker/<broker>/` 由 `plugin.json`、`api/`（`auth_api.py`、`order_api.py`、`data.py`、`funds.py` 及可选 `margin_api.py`、`gtt_api.py`）、`database/master_contract_db.py`、`mapping/`（`transform_data.py`、`order_data.py`）、`streaming/<broker>_adapter.py` 组成。
     - 认证入口为 `auth_api.authenticate_broker(request_token)`，部分券商另有可选 `get_feed_token()`；`data.py` 定义为 `class BrokerData`（`__init__(self, auth_token)`、`get_quotes`、`get_depth`、`get_market_depth`、`get_history`），与当前源码一致；`funds.py` 提供 `get_margin_data(auth_token)`。
     - `plugin.json` 被后端读取的能力字段只有 `supported_exchanges`、`broker_type`、`leverage_config` 三个，不放 API URL、密钥或限流参数。页面当时统计 40 个插件中 38 个为 `broker_type: "IN_stock"`、`leverage_config: false`，只有 `coindcx` 与 `deltaexchange` 为 `broker_type: "crypto"`、`leverage_config: true`（本次对当前 commit 全量读取 40 个 `plugin.json` 复核结果相同）。
     - 券商启用受环境变量 `VALID_BROKERS` 白名单控制。
     - `database/master_contract_db.py` 约定 `master_contract_download`、`delete_symtoken_table`、`copy_from_dataframe`、`search_symbols`；`streaming/<broker>_adapter.py` 继承 `websocket_proxy.base_adapter.BaseBrokerWebSocketAdapter`。

3. URL：`https://docs.openalgo.in/developers/design-documentation/broker-integration-checklist.md`
   - 实际 H1 标题：`09 - REST API Documentation`（URL slug 虽为 checklist，正文不是插件清单而是 `/api/v1` REST 契约）。
   - 核实到的关键契约事实：
     - `/api/v1` 由 `restx_api/__init__.py` 注册（Swagger `doc=False` 关闭）；请求 schema 分工在 `restx_api/schemas.py`、`data_schemas.py`、`account_schema.py`，携带未知字段一般返回 400。
     - `/api/v1` 豁免 CSRF；支持 JSON 或 query 中的 `apikey` 或设备 Bearer token（`utils/device_auth/api_gate.py`）。限流变量 `API_RATE_LIMIT`（`.sample.env` 中为 `100/second`）与 `ORDER_RATE_LIMIT`、`SMART_ORDER_RATE_LIMIT`（默认 `10/second`）等必需限流配置缺失时应用拒绝启动。
     - Mode Routing：开启 Analyzer Mode 后下单、查账等走 sandbox；live 模式下对没有 `api/gtt_api.py` 的券商调用 GTT 下单、改单、撤单、GTT 列表返回 HTTP 501（页面点名已有 GTT 的六家：Angel One、Dhan、Fyers、Rupeezy、Upstox、Zerodha）。
     - 数量校验：`CRYPTO` 交易所允许小数 `quantity`，其余交易所要求整数。history 请求 `source` 只接受 `api` 或 `db`。
     - Response Boundaries 明确提醒：并非所有 `/api/v1` 响应外层都是统一的 `{status, data}` 包装（例如 `placeorder` 直接返回 `{"status": "success", "orderid": ...}`），调用方须按端点契约读取。

4. URL：`https://docs.openalgo.in/developers/design-documentation/broker-integerations.md`
   - 实际 H1 标题：`04 - Cache Architecture`（URL slug 写 broker-integerations，正文实为缓存架构，不可当作券商插件开发指南引用）。
   - 核实到的关键契约事实：
     - `database/token_db_enhanced.py` 的合约内存结构 `SymbolData` 字段为 `symbol, brsymbol, name, exchange, brexchange, token, expiry=None, strike=None, lotsize=None, instrumenttype=None, tick_size=None, underlying=None, contract_value=None`；由 `BrokerSymbolCache` 管理。
     - `database/auth_db.py` 维护 `auth_cache`、`feed_token_cache`、`broker_cache`；`database/master_contract_cache_hook.py` 提供 `load_symbols_to_cache` 与 `hook_into_master_contract_download`；`database/cache_invalidation.py` 的 `CacheInvalidationPublisher` 通过 Redis topic `CACHE_INVALIDATE_AUTH_{user_id}`、`CACHE_INVALIDATE_FEED_{user_id}`、`CACHE_INVALIDATE_ALL_{user_id}` 广播跨进程缓存失效。

5. URL：`https://docs.openalgo.in/developers/design-documentation/52-broker-factory-implementation.md`
   - 实际 H1 标题：`52 - Broker Factory Implementation`
   - 核实到的关键契约事实：
     - `websocket_proxy/broker_factory.py` 的 `_get_adapter_class(broker_name)` 解析顺序：先查注册表 `BROKER_ADAPTERS`（`register_adapter` 注册）→ 动态导入 `broker.<broker>.streaming.<broker>_adapter` 中的 `<BrokerNameCap>WebSocketAdapter` 类 → 回退导入 `websocket_proxy.<broker>_adapter` → 仍失败抛 `ValueError`。
     - 连接池开关 `ENABLE_CONNECTION_POOLING=true`；单 WebSocket 最大订阅数 `MAX_SYMBOLS_PER_WEBSOCKET=1000`、最大连接数 `MAX_WEBSOCKET_CONNECTIONS=3`。
     - ZeroMQ 消息总线模型：代理 SUB socket 是唯一 bind 端，各券商 adapter 的 PUB socket 全部 connect 到总线（adapter 只发布不绑定端口）。

6. URL：`https://docs.openalgo.in/connect-brokers/broker-configuration.md`
   - 实际 H1 标题：`Broker Configuration and Switching`
   - 核实到的关键契约事实：
     - 配置入口为 `/broker` 与 `/broker/config`；可同时加密保存多家券商 API Key/Secret，但同一时刻只允许登录一个活跃券商会话。
     - `.env` 中的券商凭据优先于数据库中保存的密钥：`REDIRECT_URL` 指向哪家券商且 `BROKER_API_KEY` 非空即决定当前生效券商；单独写 `BROKER=...` 不是券商选择器。
     - 登录必须由服务端发起（Select Broker 页面点击开始），一次性授权窗口有效期 10 分钟；新券商 token 成功写入数据库后才终止旧券商会话，登录失败不影响原会话。若有运行中的 Live strategy、OpenScript、Python 策略或 scalping，切换券商会被拒绝。
     - 应用登录会话默认每日 03:00 IST 过期；`APP_KEY`、`API_KEY_PEPPER`、`FERNET_SALT` 属于加密安全密钥，切换券商时不能随之改动，否则历史加密数据无法解密。

7. URL：`https://docs.openalgo.in/api-documentation/v1/data-api/history.md`
   - 实际 H1 标题：`History`
   - 核实到的关键契约事实：
     - `POST /api/v1/history` 请求七字段为完整 `HistorySchema`：`apikey`、`symbol`、`exchange`、`interval`、`start_date`（`YYYY-MM-DD`）、`end_date`、`source`（可选默认 `api`）；多传任何字段返回 HTTP 400，`source` 写 `broker` 也返回 400。`source: "db"` 读本地 Historify/DuckDB 存储，无数据时返回 404 并提示先用 Historify 下载。
     - `interval` 精确白名单：秒级 `1s, 5s, 10s, 15s, 30s, 45s`；分钟级 `1m, 2m, 3m, 5m, 10m, 15m, 20m, 30m`；小时级 `1h, 2h, 3h, 4h`；日及以上 `D, W, M, Q, Y`。不在列表内返回 400；在列表内但券商不支持仍可能被券商拒绝（可用 `/intervals` 查询该券商实际支持项）。
     - 响应外层 `{"status": "success", "data": [...]}`，每根 K 线字段为 `timestamp, open, high, low, close, volume, oi`。`timestamp` 是 Unix epoch 秒（官方特别注明是秒而不是格式化日期串，也不要把数值当成 IST 本地时间戳）；`oi` 恒在，无持仓量数据时为 `0`。官方明确「Open interest is always included for F&O symbols; there is no flag to request it.」

8. URL：`https://docs.openalgo.in/api-documentation/v1/websockets.md`
   - 实际 H1 标题：`Websockets`
   - 核实到的关键契约事实：
     - OpenAlgo 对外实时行情 WebSocket 由独立代理提供，不挂在 `/api/v1` 下；本地默认地址为 `ws://127.0.0.1` 端口 `8765`（`WEBSOCKET_HOST` / `WEBSOCKET_PORT`），生产反向代理通常挂 `/ws`（wss）。
     - 连接后须在默认 15 秒宽限期内发送 `{"action": "authenticate", "api_key": "<app_apikey>"}`（也接受字段名 `apikey`）；已登录设备可发 `{"action": "authenticate", "access_token": ...}`。认证成功回包 `type: "auth", status: "success"` 并带 `broker` 与 `supported_features`（`ltp, quote, depth` 布尔位；官方提醒通用布尔位不保证每个交易所/合约/档位都支持）。
     - 订阅：`action: "subscribe"`，`mode` 接受大小写不敏感的 `"LTP"`、`"Quote"`、`"Depth"` 或整数 `1`、`2`、`3`，`depth` 默认 `5`；可传单对 `symbol`/`exchange` 或 `symbols` 数组，可带 `request_id` 并在确认包中原样回传。
     - 行情推送统一外层：`{"type": "market_data", "symbol": ..., "exchange": ..., "mode": <订阅数值mode>, "broker": ..., "data": {...}}`。高 mode 的推送可以分发给低 mode 订阅者（Depth 可满足 Quote/LTP，Quote 可满足 LTP）。
     - 字段可用性提醒：Quote/Depth 流不保证带全 OHLC、昨收、OI、买卖总量或订单数；REST 快照通常用 `prev_close` 与 `bids`/`asks`，而流式数据用 `close` 与 `depth.buy`/`depth.sell`。官方还指出 Python SDK 2.0.5 的 Quote 回调/缓存会把固定字段缺失补零、Depth 回调只保留 `ltp/timestamp/depth`，因此需要区分「上游缺失」与「SDK 补零」时应使用原始 WebSocket 帧并读取 `message["data"]`。

9. URL：`https://docs.openalgo.in/api-documentation/v1/orders-api/placeorder.md`
   - 实际 H1 标题：`Placeorder`
   - 核实到的关键契约事实：
     - `POST /api/v1/placeorder` 成功响应外层直接是 `{"status": "success", "orderid": "..."}`（不套 `data` 层）。
     - 请求体必填：`apikey`、`strategy`、`symbol`、`action`（`BUY`/`SELL`）、`exchange`；可选默认：`pricetype` 默认 `MARKET`（支持 `MARKET, LIMIT, SL, SL-M`）、`product` 默认 `MIS`（支持 `MIS, CNC, NRML`）；限价/止损单另传 `price`（字符串）、`trigger_price`、`disclosed_quantity` 等。

### 1.3 仓内官方文档与安装说明核实（OpenAlgo 原料仓）

10. `README.md`
    - 章节 `## Supported Brokers (40 plugins)` 与 `Unified Broker API`：明确 OpenAlgo 对外宣称统一 `/api/v1/` 接口覆盖 40 个插件（含 Dhan Sandbox、Delta Exchange、CoinDCX 加密券商），同时注明「optional operations varying by adapter」以及「Data availability and supported exchanges vary by plugin and account entitlement」。仓内 `broker/` 目录实读确认为 40 个插件目录，列表为：aliceblue, angel, arrow, coindcx, compositedge, definedge, deltaexchange, dhan, dhan_sandbox, firstock, fivepaisa, fivepaisaxts, flattrade, fyers, groww, hdfcsecurities, hdfcsky, ibulls, iifl, iiflcapital, indmoney, jainamxts, kotak, motilal, mstock, nubra, nuvama, paytm, pocketful, rmoney, rupeezy, sahi, samco, shoonya, tradejini, tradesmart, upstox, wisdom, zebu, zerodha。
    - 原料 `broker/` 下没有 `cngm`、`cntqsdk`、`cnhistory`、`cnquotes`。种子自建券商插件住种子 `crates/seams/edge/assets/openalgo/brokers/`（实读含 `cngm, cntqsdk, cnhistory, cnquotes, binance, bybit, okx, _shared`），须在合成阶段合入成品 `broker/` 并配好 `VALID_BROKERS`、`utils/constants.py` 的 `VALID_EXCHANGES` 等白名单。

11. `INSTALL.md` 与 `docs/userguide/05-first-time-setup/README.md`（`INSTALL.md` 指引落点）
    - `INSTALL.md` 指引首次启动后进入 **Select Broker → Configure** 配置券商；`docs/userguide/05-first-time-setup/README.md` 对应管理员建号与首次券商配置流程。结合 `connect-brokers/broker-configuration.md` 可确认：用户登录态在 OpenAlgo 数据库 `auth` 表，`.env` 中 `BROKER_API_KEY` / `BROKER_API_SECRET` / `REDIRECT_URL` 与 `broker_keys_db` 保存的密钥共同决定当前生效凭据，且 `.env` 优先。

12. `docs/broker-integration-guide.md`（仓内长篇插件开发指南，已全文正读）
    - 有价值且与当前源码一致的部分：各券商 `authenticate_broker` 认证模式（OAuth `request_token`/`code`、密码+TOTP、直接 access token 等）、`plugin.json` 字段示例、`mapping/transform_data.py`（`transform_data(data, tag='openalgo')` 把 OpenAlgo 标准订单参数映射为券商参数）与 `mapping/order_data.py` 的职责说明、40 插件清单。
    - 与当前源码不一致、不可照抄的部分：该指南步骤 7、8 的示例把 `data.py` 写成模块级函数 `get_quotes(symbol, exchange, auth)` 等，而当前源码与官方 33 号设计页一致采用 `class BrokerData` 类方法（`__init__(self, auth_token)` 后由服务层实例化调用）；此外个别 docstring 对 `place_order_api` 返回元组顺序的文字描述不可靠，真实顺序必须以服务层解构 `res, response_data, order_id = answer`（`utils/order_outcome.py`）为准。

## 2. 券商插件目录与 plugin.json、加载发现与前端下发全链

### 2.1 插件目录布局

每个 `broker/<broker>/` 是一个 Python 包（含 `__init__.py`）。以 `broker/zerodha/` 与 `broker/coindcx/` 实读布局为准：

- `plugin.json`：插件元数据与三项能力声明。
- `api/`：
  - 必需：`auth_api.py`（`authenticate_broker`，部分券商另有 `get_feed_token`）、`order_api.py`（下单与四本账）、`data.py`（`class BrokerData`）、`funds.py`（`get_margin_data`）。
  - 可选：`margin_api.py`（`calculate_margin_api`，在 `zerodha`、`angel` 中存在；`coindcx` 没有）、`gtt_api.py`（GTT 四函数，官方 09 号文档确认仅 Angel One、Dhan、Fyers、Rupeezy、Upstox、Zerodha 六家具备）。
  - 券商私有辅助模块（非平台硬契约）：如 `coindcx` 另有 `api/client.py`、`api/baseurl.py`、`api/rate_limiter.py`。
  - 注意命名事实：原料中行情文件叫 `api/data.py`、资金文件叫 `funds.py`、持仓在 `api/order_api.py` 的 `get_holdings(auth)` 中；不存在通用的 `data_api.py`、`funds_api.py`、`holdings_api.py` 文件名。
- `database/master_contract_db.py`：必须提供模块级 `master_contract_download()`；典型还含 `delete_symtoken_table()`、`copy_from_dataframe(df)`、`replace_symtoken_table(df)`、`search_symbols(symbol, exchange)`。`coindcx` 的同文件演示了不建独立表而共用 `symtoken` 表的多类加密合约命名（现货如 `BTCINR`、永续如 `BTCUSDFUT` 配 `instrumenttype` 为 `SPOT`/`PERPFUT`，期货 token 为 `B-BTC_USDT`、现货 token 加 `S:` 前缀防冲突）。
- `mapping/transform_data.py` 与 `mapping/order_data.py`：下单参数正向转换与四本账/持仓返回转换。
- `streaming/<broker>_adapter.py` 与 `streaming/<broker>_mapping.py`、`streaming/<broker>_websocket.py`：WebSocket 适配器与行情帧映射。

### 2.2 `plugin.json` 全部字段含义与真实示例

`broker/zerodha/plugin.json` 实读内容：

```json
{
  "Plugin Name": "Zerodha",
  "Plugin URI": "https://zerodha.com",
  "Description": "...",
  "Version": "...",
  "Author": "...",
  "Author URI": "...",
  "supported_exchanges": ["NSE", "BSE", "NFO", "BFO", "CDS", "MCX", "NCO", "NSE_INDEX", "BSE_INDEX", "MCX_INDEX", "GLOBAL_INDEX"],
  "broker_type": "IN_stock",
  "leverage_config": false
}
```

`broker/coindcx/plugin.json` 的差异化取值：`supported_exchanges: ["CRYPTO"]`、`broker_type: "crypto"`、`leverage_config: true`。

各字段含义与读取方：

- `"Plugin Name"`、`"Plugin URI"`、`"Description"`、`"Version"`、`"Author"`、`"Author URI"`：仅作人类可读的身份与归属元数据（兼容早期 LNFU 风格 plugin.json 体例）。当前后端加载器 `utils/plugin_loader.py` 与 `utils/broker_keys.py` 均不读取这六个字段，前端 `/api/broker/list` 的 `name` 也不取自 `"Plugin Name"`（见 2.4，取自 `utils/broker_setup_guide.py`）。
- `"supported_exchanges"`（数组，字符串列表）：券商声明支持的交易所代码列表。两个读取入口：
  - `utils/plugin_loader.py` 的 `load_broker_capabilities()` 加载进内存缓存 `_broker_capabilities`，供 `/api/broker/capabilities` 下发给前端，驱动 `useSupportedExchanges` 过滤下拉框与 F&O 交易所。
  - `utils/broker_keys.py` 的 `broker_exchanges(broker)` 直接从磁盘 `plugin.json` 读取，供 `/api/broker/list` 的每项 `exchanges` 字段。
- `"broker_type"`（字符串）：取值 `"IN_stock"`（印度股票/期货默认）或 `"crypto"`（当前 40 个插件中只有 `coindcx`、`deltaexchange` 是 `"crypto"`）。影响前端 `useSupportedExchanges` 的 `isCrypto` 标志与默认交易所回退（crypto 默认 `CRYPTO`），以及部分加密合约处理分支。
- `"leverage_config"`（布尔值）：默认 `False`；当前只有 `coindcx` 和 `deltaexchange` 为 `True`。表示该券商/资产类别启用杠杆配置机制。

种子自建券商对照（实读 `crates/seams/edge/assets/openalgo/brokers/`）：

- `cngm/plugin.json`：`supported_exchanges` 为 `["SH","SZ","SHFE","DCE","CZCE","CFFEX","INE","GFEX"]`，`broker_type: "IN_stock"`，`leverage_config: false`。
- `cntqsdk/plugin.json`：`supported_exchanges` 为 `["SHFE","DCE","CZCE","CFFEX","GFEX","INE"]`，`broker_type: "IN_stock"`，`leverage_config: false`。
- 关键冲突事实：这些国内期货代码（`SHFE/DCE/CZCE/CFFEX/INE/GFEX`）以及 `cngm` 的 `SH/SZ` 不在上游 `utils/constants.py` 的 `VALID_EXCHANGES` 列表内（上游默认值为 `["NSE","NFO","CDS","BSE","BFO","BCD","MCX","NCDEX","NCO","NSE_INDEX","BSE_INDEX","MCX_INDEX","GLOBAL_INDEX","CRYPTO"]`），仅写进 `plugin.json` 只能让前端下拉框显示这些交易所，后端 `/api/v1/history` 等接口的 `validate_symbol_exchange` 仍会因 `exchange.upper() not in VALID_EXCHANGES` 直接拒绝（400）。因此上游校验放开属于合成阶段必须处理的接缝，不是改 `plugin.json` 就能生效的。

### 2.3 后端插件发现与加载代码

1. 能力缓存：`utils/plugin_loader.py` 的 `load_broker_capabilities(broker_directory="broker")`
   - 用 `current_app.root_path` 拼出 `<root>/broker`，`os.listdir` 扫描子目录（跳过非目录项与 `__pycache__`）。
   - 读取每个子目录的 `plugin.json`（UTF-8 文本 JSON 解析）。仅当 JSON 中存在 `"supported_exchanges"` 键时才写入全局字典 `_broker_capabilities[broker_name]`，写入值固定为四键字典：
     - `broker_name`（目录名）
     - `broker_type`（缺省 `"IN_stock"`）
     - `supported_exchanges`（缺省 `[]`）
     - `leverage_config`（缺省 `False`）
   - 若 `plugin.json` 缺少 `supported_exchanges` 键，该券商不会进入 `_broker_capabilities`。`json.JSONDecodeError` 或 `IOError` 只记 error 日志并继续扫描其余目录。
   - `get_broker_capabilities(broker_name)` 返回 `_broker_capabilities.get(broker_name)`（无缓存则 `None`）。

2. 认证函数懒加载字典：同文件 `load_broker_auth_functions(broker_directory="broker")` 返回 `_LazyBrokerAuthDict` 实例
   - `app.py` 的 `setup_environment(app)` 在 `with app.app_context():` 内执行 `app.broker_auth_functions = load_broker_auth_functions()` 与 `load_broker_capabilities()`。`blueprints/admin.py` 的相关管理入口也会再调 `load_broker_capabilities()` 刷新能力缓存。
   - `_LazyBrokerAuthDict` 的 `.get(key)`、`__getitem__(key)`、`__contains__(key)` 在遇到以 `_auth` 结尾的键（例如 `"zerodha_auth"`）时触发 `_load_broker(broker_name)`：通过 `importlib.import_module(f"{self._broker_directory}.{broker_name}.api.auth_api")` 导入模块并取 `authenticate_broker` 属性，以 `"{broker_name}_auth"` 为键缓存进字典。
   - 导入失败或缺 `authenticate_broker` 函数时只记日志并视为不存在，调用方拿到 `None`（在回调路由中转为 404）。

3. 启用券商白名单与目录硬条件：`utils/broker_keys.py` 的 `enabled_brokers()`
   - 从环境变量 `VALID_BROKERS` 读取逗号分隔列表，转小写、去重保序。
   - 每项过滤条件是 `(PROJECT_ROOT / "broker" / b / "api" / "auth_api.py").is_file()`。注意：这一启用判断检查的是 `api/auth_api.py` 文件存在，而不是 `plugin.json` 存在；因此自建插件要出现在 Select Broker 列表，必须同时满足「目录在 `broker/` 下 + 有 `api/auth_api.py` + 券商 id 写入环境变量 `VALID_BROKERS`」。

4. 非缓存读取 `plugin.json`：`utils/broker_keys.py` 的 `broker_type(broker)` 与 `broker_exchanges(broker)`（均带 `@functools.lru_cache(maxsize=64)`）
   - 直接读 `PROJECT_ROOT / "broker" / broker / "plugin.json"`。因此改动 `plugin.json` 的 `supported_exchanges` 后，`/api/broker/list` 即时反映（进程内 `lru_cache` 未清除外），而 `/api/broker/capabilities` 依赖启动或 admin 刷新写入的 `_broker_capabilities` 内存缓存。

### 2.4 券商列表与 capabilities 下发及前端消费全链

1. 券商列表接口（Select Broker 页面数据源）
   - Blueprint：`blueprints/broker_config.py` 的 `broker_config_bp`（URL 前缀 `/api/broker`）。
   - 路由与函数：`GET /api/broker/list`（装饰器 `@check_signed_in`）→ `list_brokers()`。
   - 数据组装：先取 `utils.broker_keys.enabled_brokers()` 列表，再逐项调用内部 `_entry(broker, env_values, env_name, live, saved)` 生成字典，字段为：
     `id, name, configured, active, sign_in, exchanges, banner, docs_url, fields, redirect_url, redirect_url_automatic, redirect_url_is_default, redirect_hint, source, rate_plans, rate_plan`。
   - 字段来源：
     - `exchanges` ← `utils/broker_keys.broker_exchanges(broker)`（即 `plugin.json` 的 `supported_exchanges`）。
     - `name`、`sign_in`、`fields`、`banner` ← `utils/broker_setup_guide.py` 的 `guide(broker)`；`docs_url` ← 同模块 `docs_url(broker)`。若新接入券商未在 `broker_setup_guide.py` 配置说明文案，`name`/表单提示等展示字段需一并检查其回退行为。
   - 响应结构：`{"status": "success", "data": {"logged_in": live, "switch_refusal": ..., "brokers": [...]}}`，带响应头 `Cache-Control: no-store`。

2. 当前登录券商 capabilities 接口
   - Blueprint：`blueprints/broker_credentials.py` 的 `broker_credentials_bp`（URL 前缀同为 `/api/broker`）。
   - 路由与函数：`GET /api/broker/capabilities`（装饰器 `@check_session_validity`）→ `get_capabilities()`。
   - 逻辑：读 `session.get("broker")`；无 broker 时返回 `{"status": "error", "message": "No broker in session"}`，HTTP 400。有 session broker 时查 `utils/plugin_loader.get_broker_capabilities(broker)`，命中则返回 `{"status": "success", "data": capabilities}`（含 `broker_name, broker_type, supported_exchanges, leverage_config`）；未命中缓存时回退默认字典 `{"broker_name": broker, "broker_type": "IN_stock", "supported_exchanges": [], "leverage_config": False}`。

3. 前端消费链（`frontend/src/`）
   - 列表 API 封装：`frontend/src/api/broker-config.ts` 导出类型 `BrokerEntry`、`BrokerList`、`BrokerKeyField` 与对象 `brokerConfigApi`。其中 `brokerConfigApi.list()` 请求 `'/api/broker/list'`，内部 `request<T>` 带请求头 `Accept: application/json` 与 `credentials: 'include'`（跨源携带 Cookie）；HTTP 非 ok 或响应体 `status === 'error'` 时抛 `BrokerConfigError(message, res.status)`。配置写入类请求先经 `csrfToken()` 请求 `/auth/csrf-token` 取 token 并带 `X-CSRFToken` 请求头。
   - 消费 `brokerConfigApi.list()` 的页面组件（已在页面源码核实）：
     - `frontend/src/pages/BrokerSelect.tsx`（组件 `BrokerSelect`）：以 React Query `queryFn: brokerConfigApi.list` 拉取券商列表渲染选择页；并在会话/登录状态联动中调用 `useBrokerStore.getState().fetchCapabilities()`，登出/切换清理时调用 `clearCapabilities()`。
     - `frontend/src/pages/BrokerConfig.tsx`（组件 `BrokerConfig`）：同样使用 `queryFn: brokerConfigApi.list` 拉取可配置券商列表，切换/清理时调用 `useBrokerStore.getState().clearCapabilities()`。
     - `frontend/src/pages/Profile.tsx`：`setBrokerList(await brokerConfigApi.list())` 用于 Profile 页券商信息展示。
   - capabilities 状态与消费：
     - `frontend/src/stores/brokerStore.ts`：zustand store `useBrokerStore`。方法 `fetchCapabilities()` 带 inflight Promise 去重，向 `/api/broker/capabilities` 发 GET（`credentials: 'include'`），成功写入 `{ capabilities, isLoaded: true }`；失败静默保留 `capabilities` 为 `null`。另有 `clearCapabilities()` 重置状态。
     - `frontend/src/hooks/useSupportedExchanges.ts`：`useSupportedExchanges()` 通过 `useBrokerStore((s) => s.capabilities)` 订阅能力，输出 `allExchanges`（全部 `supported_exchanges`）、`tradingExchanges`（剔除 `NSE_INDEX, BSE_INDEX, MCX_INDEX, CDS_INDEX, GLOBAL_INDEX`）、`fnoExchanges`（与硬编码集合 `FNO_CODES = {'NFO','BFO','MCX','CDS','BCD','NCO','NCDEX','CRYPTO'}` 取交集）、`toolsFnoExchanges`（再剔除 `CDS, BCD, NCDEX`）、`strategyBuilderExchanges`、`defaultExchange` 等。
     - 前端硬编码接缝事实：`useSupportedExchanges.ts` 中的 `FNO_CODES`、`INDEX_EXCHANGES`、`UNDERLYINGS`（默认标的如 `NIFTY` 等）与 `FALLBACK_EXCHANGES = ['NSE','BSE','NFO','BFO','CDS','MCX','CRYPTO']` 都是写死的前端常量。国内期货代码 `SHFE/DCE/CZCE/...` 即便进入 `plugin.json` 的 `supported_exchanges`，也只能出现在 `allExchanges` / `tradingExchanges`，不会自动进入 `fnoExchanges` 及工具页下拉；若工具页或合约搜索另有后端 `utils/constants.py` `VALID_EXCHANGES` 校验，同样需要在合成阶段统一放开。
     - 页面侧其他消费点（实读 `frontend/src` 引用）：`BrokerSelect.tsx`、`BrokerConfig.tsx`、`StrategyBuilder.tsx` 等通过 `useBrokerStore` 读取或清理 `capabilities`；各交易/行情页面通过 `useSupportedExchanges()` 间接消费。

### 2.5 登录回调、认证函数签名与 `authenticate_broker` 返回契约

- 路由：`blueprints/brlogin.py` 的 `brlogin_bp`，回调路由为 `/<broker>/callback`（`methods=["POST", "GET"]`，函数 `broker_callback(broker, para=None)` 内部转 `_broker_callback(broker, para=None)`），带分钟/小时两级 `LOGIN_RATE_LIMIT` 限流。
- 前置校验：除少数外部回跳特例（如 `compositedge`、`iiflcapital` 及 `mstock` 特定 POST）外要求 `session` 中已有 `"user"`；若已登录同一券商则直接重定向 dashboard。表单 POST（非券商站点回跳）校验 CSRF。`_claim_login(broker)` / `verify_broker_return` 校验本次登录必须由 Select Broker 页面发起、10 分钟内有效且只能用一次。
- 插件函数获取：`_broker_callback` 通过 `broker_auth_functions = app.broker_auth_functions` 与 `auth_function = broker_auth_functions.get(f"{broker}_auth")` 取懒加载的 `authenticate_broker`；取不到返回 `jsonify(error="Broker authentication function not found."), 404`。
- `authenticate_broker` 不是单一签名，而是由 `blueprints/brlogin.py` 按 `broker` 名字分支写死参数与返回值解包长度（自建券商若不命中专门分支，落入最后的通用分支）：
  - 通用 OAuth 分支（`else`）：`code = request.args.get("code") or request.args.get("request_token")`，调用 `auth_function(code)`，期望二元组 `auth_token, error_message = auth_function(code)`。
  - `angel`：从表单取 `clientcode`、`pin`、`totp`，调用 `auth_function(clientcode, broker_pin, totp_code)`，期望三元组 `auth_token, feed_token, error_message`（`angel` 另有 `auth_api.authenticate_broker(clientcode, broker_pin, totp_code)` 签名一致）。
  - `coindcx`：签名 `authenticate_broker(code=None)`，直接 token 模式。
  - 其他专门分支举例：`aliceblue` 为 `auth_function(userId, authCode)` 解三元组 `(auth_token, client_id, error_message)`；`fivepaisaxts`、`compositedge`（传 `access_token`）、`ibulls`、`iifl` 等为 `auth_function(code)` 解四元组 `auth_token, feed_token, user_id, error_message`；`tradejini` 用关键字参数 `auth_function(password=password, twofa=twofa, twofa_type=twofatype)` 解二元组；部分券商先由服务端用 `BROKER_API_KEY`/`BROKER_API_SECRET` 拼登录页 URL 重定向（`utils/config.py` 的 `get_broker_api_key` / `get_broker_api_secret`）。
  - 登录成功后处理：若 `auth_token` 真值，调用 `_complete_login(auth_token, session["user"], broker, feed_token=..., user_id=...)`（内部先 `_claim_login(broker)` 再调 `handle_auth_success`）。特别地，`zerodha` 在 `brlogin.py` 被改写为 `f"{keys.api_key}:{auth_token}"` 形式存入；若 `auth_token` 为空，走 `handle_auth_failure(error_message, forward_url=...)`。
- 代表签名汇总：
  - `broker/zerodha/api/auth_api.py`：`def authenticate_broker(request_token)`
  - `broker/angel/api/auth_api.py`：`def authenticate_broker(clientcode, broker_pin, totp_code)`（返回 `(auth_token, feed_token, error_message)`）
  - `broker/coindcx/api/auth_api.py`：`def authenticate_broker(code=None)`
- `handle_auth_success` 与 token 落库（`utils/auth_utils.py`、`database/auth_db.py`）：
  - 签名：`handle_auth_success(auth_token, user_session_key, broker, feed_token=None, user_id=None)`。
  - 在 `database/auth_db.py` 的 `auth_commit_guard()` 内调 `upsert_auth(name, auth_token, broker, feed_token=None, user_id=None, revoke=False, fence=None, defer=None)` 把 token 加密写入数据库；写入失败时若已发布进程内券商 key 快照则回滚快照并返回失败（AJAX 请求返回 HTTP 500 `{"status":"error","message":"Failed to store authentication token. Please try again."}`，否则重定向回券商选择页）。
  - 新 token 落库成功后才终止旧券商会话（`end_broker_session_for_switch`）；随后写 Flask session 键：`logged_in=True`、`broker`、`user_session_key`、`FEED_TOKEN`（若有）、`USER_ID`（若有）、`session_id`（随机 32 字节 hex），并 `session.permanent = True`、设置过期时间。券商 `auth_token` 明确不放进 Flask cookie session（源码注释说明 Flask session 仅签名不加密），唯一真相是数据库加密记录，业务侧经 `database/auth_db.py` 的 `get_auth_token(name, bypass_cache: bool=False)` 读取。另有 `verify_api_key(provided_api_key)` 校验 OpenAlgo 自身的 API Key（与券商 token 不同概念）。

## 3. 券商 api/ 函数签名、返回结构、错误契约、主合约与 streaming 链

### 3.1 `api/auth_api.py` 与认证辅助

- 必需函数 `authenticate_broker`：精确签名因券商认证模式而异（见 2.5），返回结构是固定位置元组，末位恒为 `error_message`（成功为 `None` 或空串），前面元素按券商分支为 `(auth_token,)`、`(auth_token, feed_token)` 或 `(auth_token, feed_token, user_id)` 等。`brlogin.py` 通过 Python 元组解构接收，数量不匹配会抛 `ValueError`。
- 可选函数 `get_feed_token()`：部分券商提供，供行情 WebSocket 单独取行情 token。

### 3.2 `api/order_api.py` 全部公开函数签名与返回契约

下面对照 `broker/zerodha/api/order_api.py`、`broker/angel/api/order_api.py`、`broker/coindcx/api/order_api.py` 三家源码的公开函数：

```python
# 内部/通用 HTTP 辅助（非直接 REST 契约，但插件内通用）
def get_api_response(endpoint, auth, method='GET', payload=None)          # zerodha
def get_api_response(endpoint, auth, method='GET', payload='', max_retries=2)  # angel

# 四本账读取（必需）
def get_order_book(auth)
def get_trade_book(auth)
def get_positions(auth)                  # coindcx: def get_positions(auth, strict=False)
def get_holdings(auth)

# 单个持仓查询（插件内函数）
def get_open_position(tradingsymbol, exchange, product, auth)  # angel 第三参名为 producttype

# 下单与撤改单（必需）
def place_order_api(data, auth)
def place_smartorder_api(data, auth)
def close_all_positions(current_api_key, auth)
def cancel_order(orderid, auth)
def modify_order(data, auth)
def cancel_all_orders_api(data, auth)
```

各函数返回结构（以 `services/` 调用方解构和 `zerodha` 实现核实）：

1. `place_order_api(data, auth)` → 三元组 `(res, response_data, order_id)`：
   - `res`：必须有 `.status`（或可被服务层读取的 HTTP 状态码属性）的响应对象；`zerodha` 使用共享 `httpx` 响应并把 `response.status = response.status_code`，本地拒单 shim 为带 `.status` 和 `.status_code`（如 `400`）的对象。不能只返回 `dict` 或裸 `int`。
   - `response_data`：`dict`，失败时服务层读 `response_data.get("message", "Failed to place order")`。
   - `order_id`：成功时的券商订单号字符串；返回给最终用户的 `/api/v1/placeorder` 外层为 `{"status": "success", "orderid": order_id}`（HTTP 200）。
2. `place_smartorder_api(data, auth)` → 三元组 `(res, response_data, order_id)`：
   - `services/place_smart_order_service.py` 在 `watch_for_unanswered_writes()` 上下文内解构 `res, response_data, order_id = broker_module.place_smartorder_api(order_data, auth_token)`。
   - 特殊成功分支：当 `res is None` 且 `response_data.get("status") == "success"` 且 `"No action needed"` 出现在 `message` 中时，服务层判定为目标仓位已与当前仓位一致、无需下单，返回 HTTP 200 与 `"message": "Positions Already Matched. No Action needed."`（不视为失败）。
   - 一般成功判定：`if res and res.status == 200:` → `{"status": "success", "orderid": order_id}`，HTTP 200；否则取 `response_data.get("message", "Failed to place smart order")` 作为错误消息。
3. `modify_order(data, auth)` 与 `cancel_order(orderid, auth)` → 二元组 `(response_message: dict, status_code: int)`：
   - `services/modify_order_service.py` 解构 `response_message, status_code = broker_module.modify_order(order_data, auth_token)`；`services/cancel_order_service.py` 解构 `response_message, status_code = broker_module.cancel_order(orderid, auth_token)`。
   - `zerodha` 成功返回 `({"status": "success", "orderid": ...}, 200)`，失败返回 `({"status": "error", "message": ...}, status_code)`。
4. `cancel_all_orders_api(data, auth)` → 二元组 `(canceled_orders, failed_cancellations)`（两个订单号列表）。
5. `close_all_positions(current_api_key, auth)` → 二元组 `(dict, status_code)`：
   - 成功形如 `{"status": "success", "message": "All Open Positions SquaredOff"}, 200`；失败返回带 `"message"` 的 dict 与错误 HTTP 状态码（如 500）。
6. 四本账读取 `get_order_book(auth)`、`get_positions(auth)`、`get_holdings(auth)`、`get_trade_book(auth)`：
   - 上游普遍直接返回券商原始响应 `dict`（例如 Kite `get_holdings`/`get_positions` 经 `get_api_response(...)` 返回 `{"status": "success", "data": [...]}` 结构），插件内或映射层负责把 `symbol`/`brsymbol`/`token` 关联转换；少数插件（如 `coindcx` 的 `get_holdings`）返回 `list`（`[]`），此时映射函数必须兼容 list 入参（上游 `zerodha` `map_portfolio_data` 对 dict 直接调 `.get("data")`，list 入参需由映射函数自行分支处理）。
   - 服务层同时动态导入 `broker.<broker>.api.order_api` 与 `broker.<broker>.mapping.order_data`（各服务 `import_broker_module(broker_name)` 在 `ImportError` 或 `AttributeError` 时返回 `None`，外层报 404/导入失败）：
     - `services/orderbook_service.py`：取 `get_order_book` + `map_order_data` + `calculate_order_statistics` + `transform_order_data`；`get_order_book` 返回 dict 且 `status == "error"` 时服务返回 500。
     - `services/positionbook_service.py`：取 `get_positions` + `map_position_data` + `transform_positions_data`。
     - `services/holdings_service.py`：取 `get_holdings` + `map_portfolio_data` + `calculate_portfolio_statistics` + `transform_holdings_data`。
     - `services/tradebook_service.py`：取 `get_trade_book` + `map_trade_data` + `transform_tradebook_data`。
   - 因此新增券商时，`mapping/order_data.py` 必须同时具备上述函数名（`map_order_data`、`calculate_order_statistics`、`transform_order_data`、`map_position_data`、`transform_positions_data`、`map_portfolio_data`、`calculate_portfolio_statistics`、`transform_holdings_data`、`map_trade_data`、`transform_tradebook_data`），否则 `import_broker_module` 因 `AttributeError` 整体返回 `None`，对应账本不可用。
   - `mapping/transform_data.py` 标准签名（`zerodha` 实例）：`transform_data(data, tag='openalgo')`、`transform_modify_order_data(data)`、`map_order_type(pricetype)`、`map_product_type(product)`、`reverse_map_product_type(exchange, product)`。
7. `get_open_position` 的实际服务路径注意：
   - 虽然 `order_api.py` 普遍实现了 `get_open_position(tradingsymbol, exchange, product, auth)`，但 OpenAlgo REST `/api/v1/openposition` 对应的 `services/openposition_service.py` 的 `get_open_position_with_auth` 在 live 模式下并不调用插件的 `order_api.get_open_position`，而是调用 `from services.positionbook_service import get_positionbook` 的 `get_positionbook(api_key=api_key)` 拉全量 positionbook 后按合约筛选。
   - 找到匹配持仓返回 `{"quantity": position_found["quantity"], "status": "success"}`（HTTP 200）；未找到返回 `{"quantity": 0, "status": "success"}`（HTTP 200）；positionbook 拉取失败原样透传其 `(False, positions_response, status_code)`；异常返回 500 `{"status": "error", "message": str(e)}`。
   - 对持仓读取的真实要求落在 `get_positions(auth)` + `mapping/order_data.py` 的 `map_position_data`/`transform_positions_data` 输出字段（其中列表项必须带可供筛选的 `symbol`/`exchange`/`product`/`quantity`）上。

### 3.3 `api/data.py`（`class BrokerData`）签名与字段契约

实例化与调用方：`services/history_service.py` 的 `get_history_with_auth` 用 `importlib.import_module(f"broker.{broker_name}.api.data")` 后取 `module.BrokerData`。它检查 `data_handler.__init__.__code__.co_argcount`：若 `> 2`（即除 `self` 外有两个形参）则传 `(auth_token, feed_token)`，否则只传 `(auth_token)`。因此标准构造器为：

```python
class BrokerData:
    def __init__(self, auth_token): ...  # 若需行情 token 可扩展为 (self, auth_token, feed_token)
```

代表方法签名（已用 AST 逐家提取，注意参数名在不同券商并不一致）：

```python
# broker/zerodha/api/data.py
class BrokerData:
    def __init__(self, auth_token)
    def get_market_timings(self, exchange: str)
    def get_quotes(self, symbol: str, exchange: str)
    def get_multiquotes(self, symbols: list)
    def get_history(self, symbol: str, exchange: str, timeframe: str, from_date: str, to_date: str)
    def get_market_depth(self, symbol: str, exchange: str)
    def get_depth(self, symbol: str, exchange: str)   # 内部直接转发 get_market_depth

# broker/angel/api/data.py
class BrokerData:
    def __init__(self, auth_token)
    def get_quotes(self, symbol: str, exchange: str)
    def get_multiquotes(self, symbols: list)
    def get_history(self, symbol: str, exchange: str, interval: str, start_date: str, end_date: str)
    def get_oi_history(self, symbol: str, exchange: str, interval: str, start_date: str, end_date: str)  # 券商自选扩展
    def get_depth(self, symbol: str, exchange: str)

# broker/coindcx/api/data.py
class BrokerData:
    def get_quotes(self, symbol, exchange)         # 与 get_multiquotes/get_depth/get_history 等同类方法
    def get_multiquotes(self, symbols: list)
    def get_depth(self, symbol, exchange)
    def get_history(self, symbol, exchange, interval, start_date, end_date)
    def get_intervals(self)
```

契约要点：

- 位置传参约定：服务层调用 `data_handler.get_history(symbol, exchange, interval, start_date, end_date)` 时全部按位置传参，所以第 3～5 个位置参数即使命名为 `timeframe, from_date, to_date` 也能工作，但自定义调用若用关键字参数 `interval=` 会在 `zerodha` 上触发 `TypeError`。
- `timeframe_map` 属性与 `/intervals`：`services/intervals_service.py` 用 `data_handler.timeframe_map.keys()` 并与 `utils/constants.py` 的 `SUPPORTED_INTERVALS` 取交集来回答「该券商支持哪些 K 线周期」。`BrokerData` 应提供 `timeframe_map` 字典（标准 interval 名 → 券商周期标识）。`angel`/`coindcx` 还提供 `get_intervals(self)`。
- `get_quotes(symbol, exchange)` 返回字典字段集（`zerodha` 实现）：`ask, bid, ask_qty, bid_qty, high, low, ltp, open, prev_close, volume, oi`（上游实现对缺失字段默认填 `0`）。
- `get_multiquotes(symbols)` 返回列表，每项为 `{"symbol": ..., "exchange": ..., "data": {上述 quote 字段字典}}`；查询失败/无数据的项带 `error` 键。
- `get_depth(symbol, exchange)` / `get_market_depth(symbol, exchange)` 返回字典字段集（`zerodha` 实现）：
  - `asks` 与 `bids`：各 5 档列表，每档 `{"price": ..., "quantity": ...}`（不足档位的上游实现用 0 补齐，共 5 档）；
  - 标量字段：`high, low, ltp, ltq, oi, open, prev_close, totalbuyqty, totalsellqty, volume`。
  - 注意与流式行情的字段命名差异（REST 用 `bids`/`asks` 与 `prev_close`，WebSocket 流常用 `depth.buy`/`depth.sell` 与 `close`）。
- `get_history(symbol, exchange, interval, start_date, end_date)` 返回结构：
  - 必须返回 `pandas.DataFrame`。`services/history_service.py` 检查非 DataFrame 即抛 `ValueError("Invalid data format returned from broker")` 并返回 HTTP 500 `str(e)`。
  - 标准列名为 `["timestamp", "open", "high", "low", "close", "volume", "oi"]`（无数据时 `zerodha` 也返回带这七列的空 DataFrame）。`services/history_service.py` 将 DataFrame 转成记录列表返回 `(True, {"status": "success", "data": df.to_dict(orient="records")}, 200)`。
  - `timestamp` 单位：epoch **秒**（整数）。`zerodha` 实现中把原始时间戳转为 `int64` 后整除 `10**9` 得到秒级时间戳，按 `timestamp` 排序去重，并把 `volume` 和 `oi` 转为 `int`。日线 `D` 线特殊处理：把 UTC 零点对应时间加 5 小时 30 分转成 IST 墙钟时间。官方 History 页面也明确确认 `timestamp` 是 Unix epoch seconds，客户端不应自行把数值当作 IST 本地时间戳。
  - OI 上游补零冲突（重要）：`services/history_service.py` 在插件返回的 DataFrame 缺少 `oi` 列时会直接执行补列 `df["oi"] = 0`（官方 History 文档亦写明「`oi` Always present; `0` when the instrument or broker has none」）。对自建的 `cngm` 等有真实持仓量数据源，插件应在 `data.py` 中直接输出真实 `oi` 列（带真实持仓量时不触发服务层补零）；而需求中「缺真实数据不补零、不伪造」针对无 `oi` 场景的上游默认补零行为，需按〈附录〉句群在合成阶段裁定改点，不能误认为上游原生支持缺 `oi` 留空语义。同理，`get_quotes`/`get_market_depth` 的上游参考实现也用 `0` 作为缺省值，自建券商应避免用 `0` 冒充缺失的真实行情/持仓量。

### 3.4 `api/funds.py`、`api/margin_api.py`、`api/gtt_api.py`

- `api/funds.py`：必需 `def get_margin_data(auth_token)`（`zerodha`、`angel`、`coindcx` 三家签名一致）。
  - `services/funds_service.py` 调 `broker_module.get_margin_data(auth_token)`，然后原样包装为 `(True, {"status": "success", "data": funds}, 200)`。注意服务层不检查 `funds` 是否为空字典就直接报 `success`：`broker/zerodha/api/funds.py` 在 HTTP 异常、券商返回 `status == "error"` 或字段 `KeyError` 时捕获并返回 `{}`，此时 `/api/v1/funds` 仍会返回 HTTP 200 且 `data: {}`。自建券商若希望「缺真实数据不冒充成功」，不应沿用静默返回 `{}` 的写法，应抛出异常（服务层捕获后返回 HTTP 500 `{"status":"error","message":str(e)}`）或遵循明确的错误路径。
  - 标准资金字典五个字符串键（`zerodha` 正常返回格式化为两位小数字符串）：`availablecash`（可用现金）、`collateral`（抵押品价值）、`m2munrealized`（未实现盈亏/浮动盈亏）、`m2mrealized`（已实现盈亏）、`utiliseddebits`（已用保证金/占用资金）。
- `api/margin_api.py`（可选）：`def calculate_margin_api(positions, auth)`，返回二元组 `(response, response_data)`。
  - `services/margin_service.py` 契约：
    - 模块导入失败：`import_broker_module` 返回 `None` → HTTP 404，`message` 为 `"Margin calculation not supported for broker: {broker}"`。
    - 模块存在但没有 `calculate_margin_api` 属性（`hasattr` 检查）→ HTTP 501，`message` 为 `"Margin calculation not implemented for broker: {broker}"`。
    - 函数内部抛 `NotImplementedError` → 捕获后返回 HTTP 501，`{"status": "error", "message": str(e)}`。
    - 成功解构 `response, response_data = broker_module.calculate_margin_api(positions, auth_token)`，HTTP 状态码优先取 `response.status_code`，其次取 `response.status`。
    - 抛 `BrokerBusyError` 走 `broker_busy_result`（队列忙/背压拒绝）；其他未捕获异常返回 HTTP 500，`message` 为 `"Failed to calculate margin due to internal error"`（不暴露内部异常细节给最终用户，与下单/行情直接回 `str(e)` 不同）。
- `api/gtt_api.py`（可选，GTT 长期有效单四函数）：

```python
def place_gtt_order(data, auth)
def modify_gtt_order(data, auth)
def cancel_gtt_order(trigger_id, auth)
def get_gtt_book(auth, include_history=False)
```

  - 不支持时的显式报错契约：`services/place_gtt_order_service.py`（注释原文为 `# Capability gate: if the broker does not ship a gtt_api module, 501.`）以及 `modify_gtt_order_service.py`、`cancel_gtt_order_service.py`、`gtt_orderbook_service.py` 在导入不到 `gtt_api` 模块时统一返回 HTTP 501；`gtt_orderbook_service.py` 错误消息原文为 `"GTT orders are not supported for broker '{broker}' yet"`。官方 09 号文档确认同一模式覆盖 place/modify/cancel/orderbook 四类 GTT 操作，live 下无模块返回 501（Analyzer 模式则由 sandbox 处理）。
  - 其他显式「功能不支持/参数不支持」抛错实例（源码实读）：`broker/angel/api/data.py` 对不支持的 K 线周期抛 `Exception(f"Interval '{interval}' not supported...")` 与 `Exception(f"Interval '{interval}' not supported for OI data")`；`broker/angel/api/data.py` 与 `broker/fyers/api/data.py` 对不支持的时间框架返回/抛出带 `"Timeframe ... is not supported by ..."` 的错误。`history_service` 捕获异常后返回 HTTP 500 `str(e)`，不专门转换为 400。也就是说上游对「券商不支持某功能」主要有两类显式通道：可选模块/函数/NotImplementedError 对应 HTTP 501 或 404（margin、GTT），以及运行期抛异常由服务层转为 500（history、下单通用异常等）。

### 3.5 错误处理、错误码与下单安全契约汇总

1. 请求入口前置校验（`services/` 层统一执行，插件拿不到不合法参数）：
   - `utils/constants.py` 常量：`VALID_EXCHANGES`、`VALID_PRODUCT_TYPES = ["CNC","NRML","MIS"]`、`VALID_PRICE_TYPES = ["MARKET","LIMIT","SL","SL-M"]`、`VALID_ACTIONS = ["BUY","SELL"]`。
   - `services/history_service.py` 的 `validate_symbol_exchange` 要求 `exchange.upper()` 在 `VALID_EXCHANGES` 中且 `database.token_db.get_token(symbol, exchange_upper)` 非 `None`（即主合约表已入库该合约），否则返回 HTTP 400。下单服务同样先校验 `exchange`、`action`、`pricetype`、`product` 并做 `upper()` 规范化。
   - OpenAlgo `apikey` 校验失败返回 HTTP 403 `{"status": "error", "message": "Invalid openalgo apikey"}`。
   - Analyzer Mode（`database/settings_db.py` 的 `get_analyze_mode()` 为真且调用带 `original_data`）下，下单、查单、资金、持仓等服务直接路由到 `services/sandbox_service.py` 的模拟实现（如 `sandbox_place_order`、`sandbox_get_funds` 等），不调用插件 live 函数；内部直接以 `(auth_token, broker)` 调用的路径绕过 sandbox。
2. 模块导入与券商返回错误的 tuple 约定：
   - 服务层统一模式是函数返回 `(success: bool, response_dict: dict, status_code: int)`（内部函数），由 `restx_api` 端点转成 Flask JSON 响应；插件侧 `place_order_api`/`place_smartorder_api` 返回 `(res, response_data, order_id)` 三元组，`modify_order`/`cancel_order`/`close_all_positions` 返回 `(dict, status_code)`。
   - 插件模块导入失败（`importlib.import_module` 抛 `ImportError`）在下单/资金/历史等服务中普遍返回 HTTP 404 `{"status": "error", "message": "Broker-specific module not found"}`（历史接口为模块找不到同样 404）。
   - `place_order_api` 中 `res.status == 200` 视为成功，其他状态码直接作为 HTTP 状态码返回并附 `response_data.get("message", ...)`。
3. 异常类型与 HTTP 状态映射（服务层捕获）：
   - `BrokerBusyError`（`services/broker_busy.py` 及 `utils/broker_backpressure.py`）：表示券商请求在发出前因并发排队超顶被拒绝，捕获后返回 HTTP 429 `{"status": "error", "message": str(e)}`（或经 `broker_busy_result` 包装）。`history_service`、`funds_service`、`margin_service`、下单服务均有捕获。
   - 一般 `Exception`：history/funds 捕获后返回 HTTP 500 与 `str(e)`；margin 返回固定文案 HTTP 500。
   - `broker/zerodha/api/data.py` 定义了插件内异常类 `ZerodhaPermissionError(Exception)` 与 `ZerodhaAPIError(Exception)`：`get_api_response` 在券商返回 `status == "error"` 时按权限类错误（`PermissionException` 类型或 message 含 permission 字样）抛 `ZerodhaPermissionError`，其余抛 `ZerodhaAPIError`；往上到服务层均被作为 `Exception` 捕获返回 500（插件内自定义异常名不是平台统一接口契约，平台层只认 `BrokerBusyError`、`NotImplementedError`（margin）与普通 `Exception`）。
4. 下单模糊结果与防重发契约（重要）：
   - `utils/order_outcome.py` 定义 `Outcome` 取值常量：`ACCEPTED = "accepted"`、`REFUSED = "refused"`、`UNKNOWN = "unknown"`、`NOT_SENT = "not_sent"`，并提供 `send_order(broker_module, order_data, auth_token)` 与 `watch_order_outcomes()` / `watch_for_unanswered_writes()`。
   - `place_order_service.py` 与 `place_smart_order_service.py` 在 `watch_for_unanswered_writes()` 上下文中调用插件下单函数，用 `unanswered` 列表追踪「请求已发出但未收到明确答复」的传输异常：
     - 若下单明确被拒绝（`res.status != 200`）且没有 unanswered 项，按券商返回 message 与 `res.status` 返回失败（正常拒单）。
     - 若存在 `unanswered` 项且发生异常或返回失败，服务层返回 HTTP 502（`place_smart_order_service.py` 明确 `return False, error_response, 502 if unanswered else 500`，且 `if unanswered: status_code = 502`），对应文档中的 `UNANSWERED_ORDER_MESSAGE` 语义：单子可能已到交易所，结果不明。
   - 核心纪律：只有收到券商明确拒单（`refused`/`not_sent`）才能安全重发；结果不明一律按 `UNKNOWN` 处理，必须先查订单簿确认，绝不能盲目重发。该原则与〈附录〉「超时 `retry_safe: false` 绝不盲目重发」一致，属于上游原生下单结果契约而非后加约束。

### 3.6 主合约表下载、解析、入库与缓存链

1. 触发入口与时机（`utils/auth_utils.py`）：
   - 登录成功后由 `handle_auth_success` 收尾阶段触发主合约流程（内部调 `start_master_contract_for_login(broker)`）；管理后台或刷新接口也可调 `try_start_master_contract_download(broker, *, reset_status: bool=False)`。
   - `start_master_contract_for_login(broker: str) -> str`：先调 `should_download_master_contract(broker)` 返回 `(should_download: bool, reason: str)`，返回三种路径字符串 `"download"`、`"cached"` 或 `"loaded"`：
     - 需下载 → `try_start_master_contract_download(broker, reset_status=True)` 返回 `"download"`。
     - 不需下载但 `symbols_already_loaded(broker)` 为真（内存 `BrokerSymbolCache` 快照的 `active_broker == broker` 且 `check_if_ready(broker)`）→ 后台线程只跑 sandbox 追补任务 `_run_catch_up_tasks_quietly`，返回 `"loaded"`。
     - 不需下载但内存未载 → `try_start_cached_master_contract_load(broker)` 从已入库的 `symtoken` 表加载内存缓存，返回 `"cached"`。
   - 智能下载规则 `should_download_master_contract(broker)`：从未下载过、上次下载日期与今天不同、上次下载的券商与当前券商不同（`get_last_downloaded_broker()` 变化，`symtoken` 表是全局共享单券商表）、或上次下载早于 cutoff 时间，均返回 `True` 需重下；今天 cutoff 之后已下过才复用缓存。默认 cutoff 与参考时区：印度券商为 IST `08:00`，加密券商为 UTC `00:00`（由 `get_master_contract_cutoff(broker)` 给出，对应 `get_master_contract_cutoff` 内部读取 `MASTER_CONTRACT_CUTOFF_TIME` 等配置）。
   - 并发互斥：模块级 `_master_contract_lock` + `_master_contract_running: set[str]`，通过 `_claim_master_contract_download(broker)` / `_release_master_contract_download(broker)` 保证同一券商同时只有一个下载或缓存装载在跑；后台线程名为 `_run_claimed_download`（`daemon=True`）。另有 cutoff 定时刷新机制 `schedule_cutoff_refresh` / `run_cutoff_refresh`（默认 cutoff 后定时补刷新一次）。
   - 状态表：`database/master_contract_status_db.py` 的 SQLAlchemy 表 `MasterContractStatus`（表名 `master_contract_status`，主键 `broker`），列：`broker, status（pending/downloading/success/error）, message, last_updated, total_symbols, is_ready, last_download_time, download_date, exchange_stats, download_duration_seconds`。配套函数：`init_broker_status(broker)`、`update_status(broker, status, message, total_symbols=None)`、`get_status(broker)`、`check_if_ready(broker)`、`get_last_download_time(broker)`、`get_last_downloaded_broker()`、`update_download_stats(broker, duration_seconds, exchange_stats=None)`、`mark_status_ready_without_download(broker)`、`get_exchange_stats_from_db()`。

2. 插件下载与入库函数链：
   - `utils/auth_utils.py` 的 `_download_master_contract(broker)`：先 `update_status(broker, "downloading", ...)`，然后动态导入 `importlib.import_module(f"broker.{broker}.database.master_contract_db")`（导入失败记 `error` 状态并返回 `{"status": "error", "message": "Failed to import master contract module"}`），再调用无参模块级函数 `master_contract_module.master_contract_download()`（位置无参，不接收 `auth_token` 参数；插件模块内部自行从 `database/auth_db.py` 的 `get_auth_token` 或环境变量取 token）。
   - 插件侧标准实现链（`broker/zerodha/database/master_contract_db.py`）：
     - `master_contract_download()` → `download_csv_zerodha_data(output_path)` 下载官方合约 CSV → `process_zerodha_csv(path)` 清洗、重命名列、映射成 `symtoken` 标准列 DataFrame（内部用 `reformat_symbol(row)` 生成 OpenAlgo 展示用 `symbol` 与衍生品命名、`strip_nse_series_suffix(df)` 清理 NSE 后缀）→ `replace_symtoken_table(token_df)` 在单事务内清空旧表并批量写入新表，失败 rollback 保留旧表；空 DataFrame 报错且不覆盖旧表。
     - 完成后通过 `extensions.socketio` 发送 Socket.IO 事件 `'master_contract_download'`（payload 含 `status: 'success'` 等）；异常时 emit `status: 'error'` 并 `raise`。
     - 函数清单（AST 提取）：`init_db()`、`delete_symtoken_table()`、`copy_from_dataframe(df)`、`replace_symtoken_table(df)`、`download_csv_zerodha_data(output_path)`、`reformat_symbol(row)`、`strip_nse_series_suffix(df)`、`process_zerodha_csv(path)`、`delete_zerodha_temp_data(output_path)`、`master_contract_download()`、`search_symbols(symbol, exchange)`。
   - `_download_master_contract` 收到插件正常返回（不抛异常）后依次执行：
     - 调 `database.symbol.normalize_derivative_underlyings()` 统一 `symtoken.name` 中的衍生品标的根（underlying root，消除各券商对 `name` 字段存标的名还是合约描述的不一致）。
     - 从 `database.token_db` 读 `get_symbol_count()` 统计合约数，`update_status(broker, "success", "Master contract download completed successfully", total_symbols)` 并把状态行标为 ready。
     - `update_download_stats` 记录耗时与各交易所数量统计，调 `database.master_contract_cache_hook.py` 的 `hook_into_master_contract_download(broker)` / `load_symbols_to_cache` 把刚入库的合约加载进 `token_db_enhanced` 的内存缓存（`BrokerSymbolCache`）。
     - 异常路径记日志并 `update_status(broker, "error", ...)`。

3. 合约表结构 `symtoken`（`database/symbol.py` 的 `class SymToken`）：
   - `__tablename__ = 'symtoken'`，索引 `idx_symbol_exchange(symbol, exchange)`、`idx_symbol_name(symbol, name)`、`idx_brsymbol_exchange(brsymbol, exchange)`。
   - 列定义：`id`（Integer 主键）、`symbol`（String，非空，OpenAlgo 标准符号，index）、`brsymbol`（String，非空，券商原始交易符号，index）、`name`（String，名称/标的根）、`exchange`（String，OpenAlgo 交易所代码，index）、`brexchange`（String，券商原始交易所代码，index）、`token`（String，券商合约 token，index）、`expiry`（String，到期日字符串）、`strike`（Float，行权价）、`lotsize`（Integer，每手数量）、`instrumenttype`（String，合约类型如 `FUT`/`CE`/`PE`/`EQ`/`SPOT`/`PERPFUT`）、`tick_size`（Float，最小报价单位）、`contract_value`（Float，合约乘数）。
   - 注意 `symtoken` 是单表共享存储当前券商全量合约（换券商重新下载会整体替换表内容，由 `should_download_master_contract` 检查 `last_broker != broker` 保证切换后重下）。部分插件（如 `coindcx`）在自己 `master_contract_db.py` 内重复声明 `SymToken` 映射同一 `symtoken` 表名。

4. 合约查询接口（`database/token_db.py` 是转发层，真实实现在 `database/token_db_enhanced.py`）：
   - `database/token_db.py` 只是从 `database.token_db_enhanced` re-export 符号（另保留一个兼容用的空壳 `token_cache = LockedTTLCache(maxsize=1024, ttl=3600)`），所有查询优先命中 `BrokerSymbolCache` 内存快照，miss 时走 `*_dbquery` 函数查 SQLite/数据库。
   - `database/token_db_enhanced.py` 公开函数精确签名：

```python
def get_token(symbol: str, exchange: str) -> str | None
def get_symbol(token: str, exchange: str) -> str | None
def get_br_symbol(symbol: str, exchange: str) -> str | None
def get_oa_symbol(brsymbol: str, exchange: str) -> str | None
def get_brexchange(symbol: str, exchange: str) -> str | None
def get_symbol_info(symbol: str, exchange: str) -> SymbolData | None
def get_token_dbquery(symbol: str, exchange: str) -> str | None
def get_symbol_dbquery(token: str, exchange: str) -> str | None
def get_br_symbol_dbquery(symbol: str, exchange: str) -> str | None
def get_oa_symbol_dbquery(brsymbol: str, exchange: str) -> str | None
def get_brexchange_dbquery(symbol: str, exchange: str) -> str | None
def get_symbol_info_dbquery(symbol: str, exchange: str) -> SymbolData | None
def get_symbol_count() -> int
def load_cache_for_broker(broker: str) -> bool
def clear_cache()
def get_cache_stats() -> dict
def get_cache()
def get_tokens_bulk(symbol_exchange_pairs: list[tuple[str, str]]) -> list[str | None]
def get_symbols_bulk(token_exchange_pairs: list[tuple[str, str]]) -> list[str | None]
def search_symbols(query: str, exchange: str | None=None, limit: int=10000) -> list[dict]
def fno_search_symbols(query: str | None=None, exchange: str | None=None, expiry: str | None=None, instrumenttype: str | None=None, strike_min: float | None=None, strike_max: float | None=None, underlying: str | None=None, limit: int=10000) -> list[dict]
def get_distinct_expiries_cached(exchange: str | None=None, underlying: str | None=None, instrumenttype: str | None=None) -> list[str]
def get_distinct_underlyings_cached(exchange: str | None=None, include_futures: bool=False) -> list[str]
```

   - `SymbolData`（dataclass）字段：`symbol, brsymbol, name, exchange, brexchange, token, expiry=None, strike=None, lotsize=None, instrumenttype=None, tick_size=None, underlying=None, contract_value=None`。`mapping/order_data.py` 与 `mapping/transform_data.py` 在券商符号与 OpenAlgo 符号之间互转时正是调用 `database.token_db` 的 `get_oa_symbol(brsymbol, exchange)` 和 `get_symbol(token, exchange)`（或 `get_br_symbol` / `get_token`），所以 `symtoken` 表中的 `symbol`、`brsymbol`、`exchange`、`brexchange`、`token` 五元组映射必须准确。

### 3.7 `streaming/` 插件发现与 WebSocket 订阅回调接口签名

1. 适配器发现与实例化（`websocket_proxy/broker_factory.py`）：
   - 全局注册表 `BROKER_ADAPTERS: dict[str, type[BaseBrokerWebSocketAdapter]] = {}`（键为券商小写名），注册函数 `def register_adapter(broker_name: str, adapter_class: type[BaseBrokerWebSocketAdapter]) -> None`。
   - 类查找 `_get_adapter_class(broker_name: str) -> type[BaseBrokerWebSocketAdapter]` 的精确顺序（已读函数全文核实）：
     1. `broker_name = broker_name.lower()`；若已在 `BROKER_ADAPTERS` 直接返回。
     2. 动态导入模块 `f"broker.{broker_name}.streaming.{broker_name}_adapter"`，并用 `getattr(module, f"{broker_name.capitalize()}WebSocketAdapter")` 取类。找到即调 `register_adapter` 缓存后返回。
     3. 上一步抛 `ImportError` 或 `AttributeError` 时回退导入 `f"websocket_proxy.{broker_name}_adapter"` 并取同名类。
     4. 两步都失败时抛 `ValueError(f"Unsupported broker: {broker_name}. No adapter available.")`。
   - 类名命名陷阱：`broker_name.capitalize()` 只对首字母大写、其余字母全部转小写（如 `coindcx` → `Coindcx`，类名必须是 `CoindcxWebSocketAdapter` 而不是 `CoinDCXWebSocketAdapter`；`cngm` → `CngmWebSocketAdapter`，`cntqsdk` → `CntqsdkWebSocketAdapter`，文件名必须分别是 `streaming/cngm_adapter.py` 与 `streaming/cntqsdk_adapter.py`）。种子自建资产 `crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py` 与 `cntqsdk/streaming/cntqsdk_adapter.py` 的文件名符合这一约定，但类名必须严格等于 `CngmWebSocketAdapter` / `CntqsdkWebSocketAdapter`（或者插件包导入时主动调用 `register_adapter` 预注册类对象绕开 `capitalize()` 约定）。
   - 对外创建入口：`create_broker_adapter(broker_name: str, use_pooling: bool | None = None)`。连接池相关：`ENABLE_CONNECTION_POOLING` 开启时按 `(user_id, broker)` 缓存池化 adapter（`_POOLED_ADAPTERS`，键由 `user_id + broker` 组合），并提供 `get_pool_stats(broker_name: str=None)`、`cleanup_all_pools()`、`cleanup_pools_for_user(user_id: str, broker_name: str | None=None)`、`get_resource_health()`。

2. 基类 `websocket_proxy/base_adapter.py` 的 `BaseBrokerWebSocketAdapter` 接口签名：
   - 构造器：`def __init__(self, use_shared_zmq: bool = False, shared_publisher=None)`（无参可构造；池化模式可注入共享 publisher）。
   - 五个抽象方法（`@abstractmethod`，子类必须实现）：

```python
@abstractmethod
def initialize(self, broker_name, user_id, auth_data=None)

@abstractmethod
def subscribe(self, symbol, exchange, mode=2, depth_level=5)

@abstractmethod
def unsubscribe(self, symbol, exchange, mode=2)

@abstractmethod
def connect(self)

@abstractmethod
def disconnect(self)
```

   - 基类提供的非抽象方法与返回辅助函数（子类直接调用）：

```python
def publish_market_data(self, topic, data)
def _create_success_response(self, message, **kwargs)   # 返回 {"status": "success", "message": message, ...kwargs}
def _create_error_response(self, code, message)         # 返回 {"status": "error", "code": code, "message": message}
def get_auth_token_for_user(self, user_id: str, bypass_cache: bool = False)
def get_fresh_auth_token(self, user_id: str)
def clear_auth_cache_for_user(self, user_id: str)
def is_auth_error(self, error_message: str) -> bool
def handle_auth_error_and_retry(self, user_id: str, retry_func, *args, **kwargs)
def cleanup_zmq(self)
```

   - `initialize/subscribe/unsubscribe/connect/disconnect` 的返回约定：基类 docstring 及子类惯例返回上述 dict 结构（成功 `{"status": "success", ...}` 或 `_create_success_response`，失败 `_create_error_response(code, message)`）；上层 `websocket_proxy` 订阅处理会读取返回 dict 中的 `status` 字段判断每个合约订阅成败。
   - 代表实现签名对照：
     - `broker/zerodha/streaming/zerodha_adapter.py` 的 `ZerodhaWebSocketAdapter(BaseBrokerWebSocketAdapter)`：`__init__(self)`、`initialize(self, broker_name: str, user_id: str, auth_data: dict[str, str] | None=None)`、`connect(self)`、`disconnect(self)`、`subscribe(self, symbol: str, exchange: str, mode: int=2, depth_level: int=5)`、`unsubscribe(self, symbol: str, exchange: str, mode: int | None=None, depth_level: int | None=None)`。
     - `broker/coindcx/streaming/coindcx_adapter.py` 的 `CoindcxWebSocketAdapter(BaseBrokerWebSocketAdapter)`：`__init__(self, *args, **kwargs)`、`initialize(self, broker_name: str, user_id: str, auth_data: dict | None=None)`、`connect(self)`、`disconnect(self)`、`subscribe(self, symbol: str, exchange: str, mode: int=2, depth_level: int=5)`、`unsubscribe(self, symbol: str, exchange: str, mode: int=2)`。

3. 内部 ZeroMQ 总线与客户端订阅 topic 格式：
   - `publish_market_data(self, topic, data)` 发布方式：非共享模式通过 `self.socket.send_multipart([topic.encode("utf-8"), json.dumps(data).encode("utf-8")])` 发出两帧（topic 帧 + JSON 字符串 data 帧）；池化/共享 publisher 模式改调 `self._shared_publisher.publish(topic, data)`。总线上 `WebSocketProxy` 的 SUB socket 负责 bind，adapter 端 `_connect_to_zmq_bus` 建立 PUB connect。
   - topic 命名与解析：topic 字符串以交易所、符号、模式拼接（`publish_market_data` docstring 示例 `'NSE_RELIANCE_LTP'`，结构为 `{EXCHANGE}_{SYMBOL}_{MODE}`，`MODE` 段可为 `LTP`/`Quote`/`Depth` 标签或数值）。`WebSocketProxy.zmq_listener`（`websocket_proxy/server.py`）收到消息后拆分 topic，并用 `websocket_proxy/mode_utils.py` 的 `normalize_mode_or_none(value)` 解析 mode——`mode_utils.py` 的 `_MODE_CANONICAL = {1: "LTP", 2: "Quote", 3: "Depth"}` 是全平台唯一的 mode 单一事实源：`normalize_mode(value)` 接受整数 `1/2/3`（非 1/2/3 整数抛 `ValueError`）或大小写不敏感字符串 `"LTP"/"Quote"/"Depth"`（未知串或空串抛 `ValueError`；布尔值与其他类型抛 `TypeError`），非法值由 `normalize_mode_or_none` 返回 `None` 并跳过该消息。由于合约 symbol 本身可能含下划线，解析依赖 topic 分段约定，adapter 发布时应沿用上游 `<broker>_mapping.py` 的标准 topic 生成方式。
   - 推送给 WebSocket 客户端的外层帧（`websocket_proxy/server.py` 组包并核对用户与券商匹配后发送）：
     ```json
     {
       "type": "market_data",
       "symbol": "<symbol>",
       "exchange": "<exchange>",
       "mode": "<客户端订阅的数值 mode：1/2/3>",
       "data": "<adapter publish_market_data 发布的行情字典>",
       "broker": "<当前活跃券商名>"
     }
     ```
     其中 `data` 内部字段由各券商 `streaming/<broker>_mapping.py` 规范化（上游惯例 LTP 含 `ltp`，Quote/Depth 用 `close` 表示最新价/`prev_close` 对应字段及 `depth: {"buy": [...], "sell": [...]}` 等，具体字段以官方 WebSocket 文档提示为准：流式字段不保证齐全，缺失时不应造价格或数量）。

4. 行情 token 与认证缓存：
   - adapter 在 `initialize(broker_name, user_id, auth_data=None)` 内拿券商凭证：通常用基类 `get_auth_token_for_user(user_id)`（默认优先读缓存）或 `get_fresh_auth_token(user_id)` 从 `auth_db` 读 token（部分券商行情 token 还需 session `FEED_TOKEN` 或 `get_feed_token()`，部分券商直接用 auth_token）；遇到行情连接报 401/403 等认证错误时，可用基类 `is_auth_error(error_message)` 判定并调 `handle_auth_error_and_retry(user_id, retry_func, *args, **kwargs)` 清缓存取新 token 重连一次。
   - `cache_invalidation` 跨进程缓存失效：Flask 主进程重新登录或刷新 token 时通过 Redis pub/sub 发 `CACHE_INVALIDATE_AUTH_{user_id}` 等消息，`zmq_listener` 同时监听失效频道并清对应用户 token 缓存，保证 WebSocket 子进程与 Flask 进程看到同一最新会话凭证。

## 4. 登录鉴权与 session/cookie 全链

本节与第 5 节源码事实均以第 1 节所列 OpenAlgo 基线 commit 为正本，下文未加前缀的相对路径均相对 OpenAlgo 原料根。

### 4.1 三类登录模式：标志位、真实配置字段与前端分流

#### 4.1.1 上游是否存在 `auth_type` / `login_type` 之类的 `plugin.json` 标志位

上游 `broker/<broker>/plugin.json` **没有** `auth_type`、`login_type` 或 `auth_mode` 字段。逐个核对原料树 `broker/*/plugin.json`，出现的键只有：

- `Plugin Name`、`Plugin URI`、`Description`、`Version`、`Author`、`Author URI`；
- `supported_exchanges`：数组，如 `["NSE", "NFO", ...]` 或 `["CRYPTO"]`；
- `broker_type`：字符串，取值为 `"IN_stock"` 或 `"crypto"`（如 `broker/coindcx/plugin.json`、`broker/deltaexchange/plugin.json` 为 `"crypto"`）；
- `leverage_config`：布尔值（当前 40 个插件中仅 `coindcx`、`deltaexchange` 为 `true`，其余为 `false`）。

与登录方式相关、且被代码真实读取的分类信息分布在另外三处，不要误找 `plugin.json`：

1. **`utils/broker_setup_guide.py` 的 `GUIDES` 字典中每条记录的 `"sign_in"` 字段**：取值只有三种——`"redirect"`（跳券商站点授权/回调起步）、`"form"`（打开 OpenAlgo 自己的 PIN/TOTP 表单页）、`"saved_keys"`（用已保存的 key/secret 一键登录，无需额外交互）。该字段由服务端直接提供给前端：`blueprints/broker_config.py` 的 `_entry(broker, env_values, env_name, live, saved)` 把 `entry["sign_in"]` 原样放进 `GET /api/broker/list` 的响应项 `"sign_in"`，并在 `entry["sign_in"] == "redirect"` 时额外返回 `"redirect_url"`、`"redirect_url_automatic"`、`"redirect_hint"`。模块 docstring 明确说明这三类对应 `utils/broker_login.py` 与 `blueprints/brlogin.py` 的真实流程，且有测试校验每个券商 `sign_in` 与实际跳转一致。
2. **`utils/broker_login.py` 的集合常量**：`CALLBACK_START_BROKERS`（回调 URL 即登录起点）、`STATE_BROKERS`（回调必须带 `state` 且仅凭 state 匹配 DB 记录）、`BROKER_SITE_POST_BROKERS`（允许券商站点跨站 POST 回本地回调、豁免手动表单 CSRF）。
3. **`utils/broker_keys.py` 的 `broker_type(broker)` 与 `broker_exchanges(broker)`**：读取 `plugin.json` 的 `broker_type` 与 `supported_exchanges`。`utils/plugin_loader.py` 的 `load_broker_capabilities()` 缓存 `plugin.json` 内容，经 `blueprints/broker_credentials.py` 暴露给前端（`GET /api/broker/capabilities`）。

另外，`database/auth_db.py` 的 `LoginAttempt` 模型确实有 `login_type` 列（记录 `"password"`、`"oauth"`、`"resume"` 等本次会话建立方式的审计标签），它是数据库审计字段，**不是**券商插件的登录模式声明。

#### 4.1.2 三类登录模式的源码实证

上游 `broker/` 目录在本 commit 下共 40 个券商子目录（含 `dhan_sandbox` 以及 `coindcx`、`deltaexchange` 两个加密券商，全部 40 个目录均有 `api/auth_api.py`）。**原料基线中不存在 `binance`、`okx`、`bybit`、`cngm`、`cntqsdk` 等目录**；那些属于种子侧合成资产，不在本基线源码事实范围内。上游对应的三类模式实证如下：

| 模式 | 代表券商与文件锚点 | 关键函数/机制 | 对应 `sign_in` 与常量归属 |
| --- | --- | --- | --- |
| A. 直连 key/secret 签名验证换 token（无 OAuth 跳转或 checksum 直换） | `coindcx`：`broker/coindcx/api/auth_api.py`；`groww`：`broker/groww/api/auth_api.py`；`deltaexchange` 同属 `CRYPTO_BROKERS` | `coindcx` 的 `authenticate_broker(code=None)` 忽略授权码参数（`brlogin.py` 调用时传的是字面量字符串 `"coindcx"`），直接用配置的 API key/secret 签名请求 `/exchange/v1/users/info`，成功返回 `(api_key, None)`（secret 每次调用从配置读取，不当作 token 存库）。`groww` 的 `authenticate_broker(code)` 同样忽略传入 `code`（调用时传字面量 `"groww"`），内部调 `get_access_token_via_checksum(api_key, api_secret)` 用本地 checksum 换 access token，然后同样进入统一的 `handle_auth_success` 落库。 | 两者在 `utils/broker_setup_guide.py` 的 `GUIDES` 中 `sign_in` 均为 `"saved_keys"`，同时也都在 `CALLBACK_START_BROKERS` 中：点击登录后 `login_url` 先返回本地 `/coindcx/callback` 或 `/groww/callback`，由回调分支立即同步调 `auth_function` 换 token 并跳 `/dashboard`。`CRYPTO_BROKERS = {"coindcx", "deltaexchange"}` 定义于 `utils/constants.py`。 |
| B. OAuth 授权码回调换 token | `zerodha`：`broker/zerodha/api/auth_api.py`；`fyers`：`broker/fyers/api/auth_api.py`；`upstox`：`broker/upstox/api/auth_api.py`；`pocketful`：`broker/pocketful/api/auth_api.py` | `zerodha` 的 `authenticate_broker(request_token)` 用 `request_token` 调 Kite `generate_session`（成功后 `brlogin.py` 把 `auth_token` 存为 `f"{keys.api_key}:{auth_token}"` 形式）；`fyers` 的 `authenticate_broker(request_token: str)` 收回调 `auth_code` 换 token；`upstox` 的 `authenticate_broker(code)` 以 `client_id`、`client_secret`、`redirect_uri=os.getenv("REDIRECT_URL")`、`grant_type="authorization_code"` POST 换 token（函数开头显式检查 `BROKER_API_KEY`、`BROKER_API_SECRET`、`REDIRECT_URL` 非空）；`pocketful` 为标准 OAuth2 code+state，回调里调 `auth_function(auth_code, state)`。 | `zerodha`/`fyers`/`upstox`/`paytm`/`pocketful` **不在** `CALLBACK_START_BROKERS` 中，`sign_in` 为 `"redirect"`；`login_url()` 为它们返回外部券商授权 URL（`fyers` 和 `upstox` 在 query 中带 `redirect_uri` 与 `state`，`zerodha` 把 `state=` 编码进 `redirect_params`（因 Kite 授权链接本身不带自定义 `redirect_uri` 参数，而是原样回传 `redirect_params`），`pocketful` 在 query 中带 `redirect_uri` 与 `state`），浏览器整页跳到券商站点授权后再重定向回 `/<broker>/callback`。`angel` 等在 `CALLBACK_START_BROKERS` 中的券商，登录起点才是本地 `/<broker>/callback` 路径本身（如 `angel` 进入回调 GET 分支后 302 到 OpenAlgo 自己的 `/broker/angel/totp` 表单页）。 |
| C. 本地表单 PIN/TOTP 或二次凭据类 | `angel`：`broker/angel/api/auth_api.py`；`mstock`：`broker/mstock/api/auth_api.py`；另有 `firstock`、`kotak`、`motilal` 等 | `angel` 的 `authenticate_broker(clientcode, broker_pin, totp_code)` 需要 `clientcode`、交易 PIN 与动态 TOTP；首次进 `/<broker>/callback` 无表单参数时重定向到 OpenAlgo 的 React 中间页（如 `/broker/angel/totp`），用户在 OpenAlgo 页面填表后 POST 回 `/<broker>/callback`（携带 `pin`、`totp` 与 `csrf_token`），服务端走 `_form_csrf_ok()` 校验后调 `authenticate_broker` 换 token。`mstock` GET 进回调时重定向 `/broker/mstock/totp`（`sign_in` 为 `"form"`），POST 分支读取凭据调 `auth_function` 换 token（若 POST 时 session 已丢 `user`，在回调外层与 POST 分支都会给出明确未登录拒绝）。 | 在 `utils/broker_setup_guide.py` 中 `sign_in == "form"`（如 `angel`、`definedge` 等）。上游没有“本机独立交易终端进程桥接”（类似外部 `gmterm-serv`）的内置券商实现；这类模式若由种子新增插件承接，必须同样实现 `broker/<name>/api/auth_api.py` 契约并列入 `enabled_brokers()` 可发现的目录结构。 |

**每次会话级密钥隔离机制（关键）**：`utils/broker_keys.py` 中定义 `BrokerKeys`（frozen dataclass，字段 `broker, source, api_key, api_secret, api_key_market, api_secret_market, redirect_url`）与 `ENV_VARS` 映射（`"redirect_url"` 对应环境变量名 `"REDIRECT_URL"`，其余为 `BROKER_API_KEY` 等）。`stage_broker_keys(broker)` 把某券商的 keys 写入 `contextvars.ContextVar("staged_broker_keys")`（`_staged`），并通过替换 `type(os.environ).__getitem__`（`_overlay_getitem` 等）拦截当前协程/线程内对这五个变量的 `os.getenv` 读取。因此 `upstox` 等模块内直接写 `os.getenv("REDIRECT_URL")` 读到的就是本次登录暂存（staged）的 `redirect_url`，而不是其他并发登录或已登录券商的进程级 key；请求结束由 `unstage_broker_keys` 复位。日常已登录状态下的请求读 token 时，`pin_keys_for(broker)`（由 `database/auth_db.py` 的 `_read_coherently` 调用）会把 token 所属券商的 keys 以 `kind="pin"` 钉在本次上下文，保证 token 与 key/secret 配套。

### 4.2 Flask `SECRET_KEY`、Session Cookie、CSRF 与鉴权装饰器

#### 4.2.1 `SECRET_KEY` 与 Session/CSRF Cookie 配置（`app.py`）

`app.py` 的应用工厂函数在创建 Flask app 后执行以下逻辑：

- **密钥来源**：读取 `os.getenv("APP_KEY")`（变量名局部记作 `APP_KEY`），若为空或长度不足 32 字符直接抛 `RuntimeError`（拒绝启动弱密钥）；赋给 `app.secret_key`。Flask 默认使用基于 HMAC 的签名 cookie session（客户端可读 payload、不可伪造签名，内容**不加密**），`app.py` 注释亦说明 session cookie 是签名而非加密，故代码刻意不把 `auth_token` 放进 session（见 `utils/auth_utils.py` 的 `handle_auth_success`）。
- **Cookie 基础配置**（`app.config.update(...)`）：
  - `SESSION_COOKIE_HTTPONLY = True`（JS 不可读 session cookie）；
  - `SESSION_COOKIE_SAMESITE = "Lax"`（允许跨站顶层 GET 导航携带，跨站 POST 与 iframe 子资源请求不携带）；
  - `SESSION_COOKIE_SECURE = USE_HTTPS`，其中 `USE_HTTPS` 由 `HOST_SERVER` 是否以 `https://` 开头决定（`HOST_SERVER` 默认 `"http://127.0.0.1:5000"`）；
  - `SESSION_COOKIE_NAME = os.getenv("SESSION_COOKIE_NAME", "session")`；当 `USE_HTTPS` 为真时把 cookie 名改为 `f"__Secure-{session_cookie_name}"`（浏览器要求 `__Secure-` 前缀必须带 `Secure` 且来自 HTTPS）。
- **Session 生命周期**：`PERMANENT_SESSION_LIFETIME` 在每次登录成功时由 `utils/auth_utils.py` 的 `handle_auth_success` 动态赋值并设 `session.permanent = True`，取值来自 `utils/session.py`：
  ```python
  def get_session_expiry_time(broker=None):
  ```
  当目标券商属于 crypto 券商（或环境变量 `DISABLE_SESSION_EXPIRY=true` 使 `is_session_expiry_disabled()` 为真）时返回 365 天有效期；否则计算到 IST（`Asia/Kolkata`）时区下一个 `SESSION_EXPIRY_TIME`（默认 `"03:00"`）的秒数。`utils/session.py` 的 `set_session_login_time()` 把当前 UTC ISO 时间写入 `session["login_time"]`。
- **CSRF 配置**：`CSRF_ENABLED` 环境变量（默认 `"TRUE"`）控制 `WTF_CSRF_ENABLED`；CSRF cookie 名由 `CSRF_COOKIE_NAME` 决定（默认 `"csrf_token"`），`WTF_CSRF_COOKIE_HTTPONLY = True`（注意：JS 读不到 CSRF cookie 本身，前端通过后端接口 `/auth/csrf-token` 获取 token 值）、`SAMESITE = "Lax"`、`SECURE = USE_HTTPS`（HTTPS 下同样加 `__Secure-` 前缀），`CSRF_TIME_LIMIT` 环境变量为空时设为 `None`（不单独限时，随 session 失效）。
- **蓝图级 CSRF 豁免**：
  - `app.py` 在 `app.register_blueprint(api_v1_bp)` 后立即调用 `csrf.exempt(api_v1_bp)`，因此 `/api/v1/*` 全部不做表单 CSRF 校验（靠请求体中的 `apikey` 鉴权）；
  - `auth.login`（`POST /auth/login`）**未**在 `app.py` 中做 `csrf.exempt`（`blueprints/auth.py` 内「`POST /auth/login` is exempt」注释是过时注释，源码全局 `CSRFProtect` 仍会拦截无 token 的 POST；前端 `Login.tsx` 与 `api/auth.ts` 从 `/auth/csrf-token` 取 token 后放入 `FormData` 的 `csrf_token` 字段提交）；
  - `app.py` 调用 `csrf.exempt(app.view_functions["brlogin.broker_callback"])` 豁免了券商回调的全局 Flask-WTF CSRF；作为替代，`blueprints/brlogin.py` 在 `_broker_callback` 内部对「非券商站点 POST」（即 `request.method == "POST"` 且券商不在 `BROKER_SITE_POST_BROKERS` 中）手动调用 `_form_csrf_ok()`，内部执行 `validate_csrf(request.form.get("csrf_token") or request.headers.get("X-CSRFToken"))`，失败返回 `_refuse_login(FORM_EXPIRED, ..., 400)`。

#### 4.2.2 鉴权装饰器与 API key 校验

上游**没有**使用 Flask-Login 的 `@login_required`；页面/表单蓝图统一使用 `utils/session.py` 中的自定义装饰器：

- `check_session_validity(f)`：包装视图，先调 `is_session_valid()`。
  - `is_session_valid()` 依次检查：`session.get("logged_in")` 为真；`"login_time" in session`；`not sign_in_revoked()`（后者比对 session 的 `auth_at` 与数据库 `get_sessions_revoked_at` / `get_pre_broker_revoked_at` 撤销时间戳，处理登出、改密、异端登录踢下线）；若 `is_session_expiry_disabled()` 为真直接放行；否则用当前 IST 时间找最近一个 rollover 边界 `_todays_rollover_boundary(now_ist)`（若当前 IST 在该边界之前则取昨日边界），要求 `login_time >= daily_expiry`，否则判过期。
  - 失效处理：若 `session.get("logged_in")` 为真，调用 `revoke_user_tokens()` 撤销 token 并 `session.clear()`；若请求被判定为 AJAX/JSON 请求，返回 HTTP 401 JSON（含 `"status": "error"`、`"error": "session_expired"` 等字段），否则 `redirect(url_for("auth.login"))`。
- `check_signed_in(f)`：允许「已用 OpenAlgo 账号密码登录但尚未连接券商」的会话访问（例如券商配置页、券商选择页）。`session.get("logged_in")` 为真时委托 `check_session_validity`，否则只要 `"user" in session` 且 `not end_session_if_signed_out()`（未被撤销）即放行。
- `invalidate_session_if_invalid(f)`：同文件的会话失效标记装饰器。
- 页面蓝图实例：`blueprints/orders.py` 中 `orders_bp = Blueprint("orders_bp", __name__, url_prefix="/")`，其 `/orderbook`、`/positions`、`/holdings`（`def orderbook():`、`def positions():`、`def holdings():`）与 `/orderbook` 等交易页路由均叠加 `@check_session_validity`（以及 `@track_latency` 等）。前端用于取合约搜索的内部接口在 `blueprints/search.py`：`search_bp = Blueprint("search_bp", __name__, url_prefix="/search")`，含 `/search/`（`def search():`）、`/search/api/search`（`def api_search():`）、`/search/api/expiries`、`/search/api/underlyings`。

**API key 鉴权（用于 `/api/v1/*` 与 MCP/脚本调用）**：
- 核心函数在 `database/auth_db.py`：
  ```python
  def verify_api_key(provided_api_key):
  def get_username_by_apikey(provided_api_key):
  def get_auth_token_broker(provided_api_key, include_feed_token=False):
  ```
- `verify_api_key` 使用 Argon2 校验哈希，并带缓存：无效 key 结果缓存 5 分钟（防暴力破解），有效 key 缓存 1 小时，缓存键为 SHA-256 摘要而非明文；校验通过返回 `username`，失败返回 `None`。`get_username_by_apikey` 直接复用 `verify_api_key`。
- `/api/v1/*` 各业务 service 并不只用 username，而是调 `get_auth_token_broker(api_key, include_feed_token=...)`，一次性取回 `(AUTH_TOKEN, FEED_TOKEN, broker_name)`（读取时由 `_read_coherently` 调 `pin_keys_for` 固定该券商 keys）；取不到 `AUTH_TOKEN` 时 `history` 等 service 返回 HTTP 403 `"Invalid openalgo apikey"`。该机制是 OpenAlgo 的「接口令牌（OpenAlgo API key）」与「券商访问令牌（auth token）」两层分离设计。

### 4.3 `blueprints/brlogin.py` 全文结构、`state` 校验与回调 URL 契约

#### 4.3.1 蓝图对象与全部路由/函数签名

`blueprints/brlogin.py` 定义 `brlogin_bp = Blueprint("brlogin", __name__, url_prefix="/")`。文件中全部 Flask 路由（含非回调辅助路由）如下，限流装饰器均为双层叠加（见 4.5 节限流机制）：

```python
@brlogin_bp.route("/<broker>/callback", methods=["POST", "GET"])
@limiter.limit(LOGIN_RATE_LIMIT_MIN)
@limiter.limit(LOGIN_RATE_LIMIT_HOUR)
def broker_callback(broker, para=None):

@brlogin_bp.route("/dhan/initiate-oauth", methods=["GET", "POST"])
@limiter.limit(LOGIN_RATE_LIMIT_MIN)
@limiter.limit(LOGIN_RATE_LIMIT_HOUR)
def dhan_initiate_oauth():

@brlogin_bp.route("/samco/ip-status", methods=["GET"])
@limiter.limit(LOGIN_RATE_LIMIT_MIN)
@limiter.limit(LOGIN_RATE_LIMIT_HOUR)
def samco_ip_status():

@brlogin_bp.route("/nubra/ip-status", methods=["GET"])
@limiter.limit(LOGIN_RATE_LIMIT_MIN)
@limiter.limit(LOGIN_RATE_LIMIT_HOUR)
def nubra_ip_status():

@brlogin_bp.errorhandler(429)
def ratelimit_handler(e):
```

核心内部辅助函数签名（同文件）：

```python
def _broker_callback(broker, para=None):
def _begin_login_request(broker):
def _end_login_request():
def _claim_login(broker):
def _complete_login(auth_token, username, broker, feed_token=None, user_id=None):
def _refuse_login(code, message, status=403):
def _form_csrf_ok():
def _dhan_initiate_oauth():
```

模块级错误码常量：`LOGIN_NOT_STARTED = "login_not_started"`、`FORM_EXPIRED = "form_expired"`。

`_refuse_login(code, message, status=403)` 的分流规则（影响表单页与外部回调失败时的返回形态）：
- `from_our_form = request.method == "POST" and not is_broker_site_post(broker, request.method)`（即来自 OpenAlgo 自己表单的 POST）或 `is_ajax_request()` 为真时，返回 **JSON**：`{"status": "error", "code": code, "message": message}` 与对应 HTTP 状态码（如 400/403）；
- 其他情况（主要是外部 OAuth 授权后的 GET 回调失败、券商跨站 POST 失败）：返回 302 `redirect(login_error_address(code))`。`login_error_address`（`utils/auth_utils.py`）生成的地址格式为 `f"/broker?error={quote(code, safe='')}"`，若 `broker` 匹配 `^[a-z0-9_]+$` 再追加 `f"&broker={broker}"`。

- `dhan_initiate_oauth`：调内部 `_dhan_initiate_oauth()` 生成 Dhan 外部授权 URL，把 `consent_app_id` 写入 `session["consent_app_id"]`，返回一段内嵌 `<script>window.location.href = "{login_url}";</script>` 的 HTML 触发浏览器跳转。
- `samco_ip_status` / `nubra_ip_status`：登录前的静态/公网 IP 白名单状态检查辅助接口，不参与 token 交换。

#### 4.3.2 `_broker_callback` 内 `session["user"]`、`state` 与换 token 的严格先后顺序

`_broker_callback(broker, para=None)` 的执行顺序是安全契约的核心，按代码执行先后为：

1. **入口 `session["user"]` 检查**：检查 `session` 中是否已有 `"user"`。例外仅两个券商：`compositedge` 与 `iiflcapital` 允许无 `"user"` 进入后续流程；`mstock` 若是 POST 且缺 `"user"` 则重定向 `url_for("auth.broker_login")`。其余券商缺 `"user"` 一律直接 `redirect(url_for("auth.login"))`（即密码登录页）。
2. **重复登录短路**：若 `session.get("logged_in") and session.get("broker") == broker`，直接重定向到 dashboard，不再重复换 token。
3. **POST 表单 CSRF 校验**：若 `request.method == "POST"` 且非券商站点 POST（`is_broker_site_post(broker, request.method)` 为 False，即券商不在 `BROKER_SITE_POST_BROKERS`（`frozenset({"compositedge", "iiflcapital"})`）中），调 `_form_csrf_ok()`；返回 False 时执行 `return _refuse_login(FORM_EXPIRED, "This login form has expired. Reload the page and try again.", 400)`。`is_broker_site_post` 定义于 `utils/broker_login.py`，签名为 `def is_broker_site_post(broker, method):`，返回 `method == "POST" and broker in BROKER_SITE_POST_BROKERS`。`_form_csrf_ok()` 内部先检查 `app.config.get("WTF_CSRF_ENABLED", True)`（若 `CSRF_ENABLED` 关闭则直接返回 True），否则取 `request.form.get("csrf_token") or request.headers.get("X-CSRFToken")` 调 Flask-WTF 的 `validate_csrf(token)`，捕获 `wtforms.validators.ValidationError` 返回 False。券商站点跨站 POST 回来的两家（compositedge、iiflcapital）因浏览器 `SameSite=Lax` 本来就不带 session cookie，故豁免表单 CSRF，改用 `state` 兜底。
4. **换 token 之前的前置 state/nonce 检查（只查不消费）**：先调 `has_pending_login(broker, state=request.args.get("state"))`。返回 `False` 立即 `raise BrokerLoginRefused(broker)`（外层 `broker_callback` 捕获后调 `_refuse_login(LOGIN_NOT_STARTED, "This broker login was not started from OpenAlgo, or it took longer than 10 minutes. Start the broker login again.", 403)`；默认 `status=403`）。**该校验发生在进入任何券商分支、跳转 TOTP 表单页或向券商请求换 token 之前**——未先通过 `/auth/broker/login` 生成 pending 记录而直接访问回调 URL 会被这里拒绝。
5. **暂存券商 keys、分支处理与换取 token**：执行 `keys = _begin_login_request(broker)`（内部调 `utils/auth_utils.py` 的 `begin_broker_login(broker)`：占用券商登录槽位并 `stage_broker_keys(broker)` 把 keys 暂存到当前上下文），从 `app.broker_auth_functions.get(f"{broker}_auth")` 取 `auth_function`（`app.broker_auth_functions` 由各券商插件加载时注册）；若取不到返回 `jsonify(error="Broker authentication function not found."), 404`。随后按 `if/elif broker == ...` 分支处理：
   - **表单类 GET 短路跳转（不消费 pending 记录）**：如 `angel`、`fivepaisa`、`mstock`、`sahi` 等分支在 `if request.method == "GET":` 下直接 `return redirect("/broker/<b>/totp")`（如 `redirect("/broker/angel/totp")`）。该 `return` 位于第 4 步 `has_pending_login` 通过之后、第 6 步 `_claim_login`（消费记录）之前，因此跳转去 TOTP 页面**不会用掉** DB 里的 pending 记录；用户随后在 React TOTP 页填表 POST 回 `/<broker>/callback` 时重新走第 1→4 步（nonce 再次匹配），再进入该券商 POST 分支调 `auth_function` 换 token。`angel` POST 分支取 `clientcode = request.form.get("userid") or request.form.get("clientid")`、`broker_pin = request.form.get("pin")`、`totp_code = request.form.get("totp")`，调 `auth_function(clientcode, broker_pin, totp_code)` 返回 `(auth_token, feed_token, error_message)`；`mstock` POST 分支若仍无 `session["user"]` 返回 JSON `401` `"Session expired. Please login again."`。
   - **直连 key 类分支**：`coindcx`/`deltaexchange`/`groww` 直接把局部变量 `code` 设为券商名字符串（如 `code = "coindcx"`）并调 `auth_token, error_message = auth_function(code)`。
   - **OAuth 回调分支**：从 `request.args` 取 `code`/`request_token`/`auth_code` 等调 `auth_function(...)` 换 `auth_token`（部分券商另得 `feed_token`、`user_id`）。若失败（`auth_token` 为空或带 `error_message`）走 `handle_auth_failure(error_message, forward_url="broker.html")`（非 AJAX 重定向 `/broker?error=login_failed...`，AJAX 返回 401 JSON）。
6. **拿到 `auth_token` 后弹出并消费 `state`/`nonce`（`_claim_login`）**：`_claim_login(broker)` 的函数体为 `if g.get("broker_login_started_at") is None: g.broker_login_started_at = verify_broker_return(broker, state=request.args.get("state"))`（即每次请求最多消费一次，并把登录开始时间记入 `g.broker_login_started_at` 供 `_commit_refusal` 判断期间是否发生过登出）。`verify_broker_return` 从数据库**弹出并一次性消费**匹配记录（详见 4.3.3），不匹配则抛 `BrokerLoginRefused`。所有登录成功路径都经 `_complete_login` 调用（其内部先 `_claim_login(broker)` 再调 `handle_auth_success(...)`），不会绕过 `_claim_login` 直接落库。
7. **写入 session 与落库**：走到 `_broker_callback` 尾部公共收尾段时，先设 `session["broker"] = broker`，并按券商做 token 包装（如 `if broker == "zerodha": auth_token = f"{keys.api_key}:{auth_token}"`），随后：对 `broker in ["angel", "compositedge", "pocketful", "definedge", "dhan", "motilal", "rmoney", "iiflcapital", "nuvama"]` 调 `_complete_login(auth_token, session["user"], broker, feed_token=feed_token, user_id=user_id)`；若 `broker in ("compositedge", "iiflcapital")` 且 `"user" not in session`，先调 `database.user_db.find_user_by_username()` 查 admin 用户并写 `session["user"] = admin_user.username`（查不到 admin 则 `handle_auth_failure("No user account found. Please login first.")`），随后进 `_complete_login` 内部先 `_claim_login` 消费记录、再调 `handle_auth_success`。`paytm` 调 `_complete_login(auth_token, session["user"], broker, feed_token=feed_token)`，其余券商在公共尾部同样汇入 `_complete_login`。
8. **`finally` 清理保护与异常兜底**：外层 `broker_callback(broker, para=None)` 进入 `try` 前先记 `had_user = "user" in session`，`finally` 块执行 `if not _end_login_request() and not had_user: session.pop("user", None)`。其中 `_end_login_request()` 就是 `end_broker_login()`（释放本次登录槽位并撤销 staged keys），其返回值表示**本次登录是否已完成**（对应 `handle_auth_success` 里置位的 `g.broker_login_completed`）。因此：原本没有 `session["user"]` 的浏览器（如跨站 POST 回来的 XTS），只有真正完成登录、响应已带新 session 的路径才保留 `session["user"]`；被拒绝、失败或中途跳去 TOTP 页而未完成登录的请求，`finally` 会把临时写入的 `user` 弹掉（TOTP 跳转场景不受影响，因为 TOTP 场景进入回调前用户已密码登录、`had_user` 为 True）。此外外层还捕获 `BrokerKeysRefused` 返回 `_refuse_login("broker_unavailable", str(exc), status=409)`，捕获 `BrokerLoginRefused` 返回 `_refuse_login(LOGIN_NOT_STARTED, ..., 403)`。

`session["user"]` 的常规赋值位置：不在 `brlogin.py`（除上述两家补写外），而是在密码登录环节 `blueprints/auth.py` 的 `login()` 与 `login_totp()` 中写入，用户随后访问 `/auth/broker/login` 或 `/<broker>/callback` 时已持有 `session["user"]`。

#### 4.3.3 `STATE_BROKERS` 与 `state`/`nonce` 生成、存储、比对（`utils/broker_login.py` + `database/broker_keys_db.py`）

`utils/broker_login.py` 相关常量：

```python
BROKER_SITE_POST_BROKERS = frozenset({"compositedge", "iiflcapital"})
CALLBACK_START_BROKERS = frozenset({
    "fivepaisa", "fivepaisaxts", "aliceblue", "angel", "mstock", "indmoney",
    "coindcx", "deltaexchange", "jainamxts", "dhan_sandbox", "definedge",
    "firstock", "samco", "motilal", "nubra", "groww", "sahi", "ibulls", "iifl",
    "kotak", "shoonya", "tradejini", "tradesmart", "wisdom", "zebu",
    "iiflcapital", "rmoney",
})
STATE_BROKERS = frozenset({
    "fyers", "pocketful", "compositedge", "iiflcapital", "zerodha",
    "upstox", "paytm",
})
_STATE_CALLBACK_START_BROKERS = frozenset({"iiflcapital"})
_SESSION_KEY = "broker_login"
```

分类语义：
- `STATE_BROKERS`：回调**强制要求 URL 携带 `state` 参数**，凭 DB 中匹配该 `state` 的未消费记录放行（浏览器 nonce cookie/session 存在与否不是必要条件）。其中 `iiflcapital`（`_STATE_CALLBACK_START_BROKERS`）允许登录从带 `state` 的回调侧起步；`compositedge`/`iiflcapital` 同时属于 `BROKER_SITE_POST_BROKERS`，可无 session cookie 跨站 POST 回来。
- 非 `STATE_BROKERS`：不强制要求回调 URL 带 `state`，而是依赖浏览器携带的签名 session cookie 中 `_SESSION_KEY`（`"broker_login"`）里的 `nonce` 去 DB 查匹配记录。因此这类券商对 session cookie 的依赖是硬性的。
- `CALLBACK_START_BROKERS`：`login_url()` 对这些券商返回本地路径 `f"/{broker}/callback"` 作为起步入口。源码注释定义其语义：`Brokers whose sign-in starts at the callback route: the form brokers, whose callback shows the login form, and those whose sign-in address the callback builds itself.`（即表单类券商在回调里展示登录表单、以及回调内自己拼授权地址的券商）。因为起步时 `_open_login` 已把 `nonce` 写入 session 和 DB，回调首次 GET 访问（即使随后 302 去 TOTP 页）也能通过 `has_pending_login`。

`_open_login(broker)`（`utils/broker_login.py` 内部函数）的生成与写入：
- 生成 `nonce = secrets.token_urlsafe(32)` 与 `state = secrets.token_urlsafe(24)`；
- 调 `database.broker_keys_db.record_login_state(broker, nonce, state)` 落库（**数据库只存 SHA-256 摘要，不存明文**）；
- 同时写 session：`session["broker_login"] = {"broker": broker, "nonce": nonce, "state": state}`（`session` 里的 `state` 字段会被保存，但后续 `has_pending_login`/`verify_broker_return` 对 `STATE_BROKERS` 比对的是 **DB 中的 state 摘要记录**，而不是 `session["broker_login"]["state"]`；session 里的 nonce 用于非 `STATE_BROKERS` 的匹配）。

`database/broker_keys_db.py` 的对应函数签名（底层表为 `broker_login_states`）：

```python
def record_login_state(broker, nonce, state):
def find_open_login(broker, nonce=None, state=None):
def find_login_state(broker, nonce=None, state=None):
def consume_login_state(state_id):
```

- 有效期为 10 分钟，且**一次性消费**：`consume_login_state` 保证并发两个请求只有一个能消费成功（返回 `bool`）；`record_login_state` 每次写入前清理过期行并把超出上限的最旧记录裁掉。

`utils/broker_login.py` 中检查与消费的函数：

```python
def has_pending_login(broker, state=None):
def verify_broker_return(broker, state=None):
def login_url(keys, state):
def start_broker_login(keys):
def state_for(broker):
```

- `has_pending_login(broker, state=None)`（前置非破坏性检查，不消费记录）：
  - `broker in STATE_BROKERS`：若 `state` 非空，查 `find_login_state(broker, state=state)` 是否存在；若 `state` 为空且 `broker not in _STATE_CALLBACK_START_BROKERS`，直接返回 `False`（`_STATE_CALLBACK_START_BROKERS` 仅针对回调侧起步的特殊分支）。
  - 非 `STATE_BROKERS`：从 session 取 `_marker(broker)`（即 `session.get(_SESSION_KEY)` 且 `broker` 字段匹配当前 `broker`），取其 `nonce` 调 `find_login_state(broker, nonce=...)`；无 marker 即返回 `False`。
- `verify_broker_return(broker, state=None)`（换到 token 后执行消费）：先取 `marker = _marker(broker)` 并 `session.pop(_SESSION_KEY, None)`（弹出 session 中的登录标记），随后 `STATE_BROKERS` 用 `find_open_login(broker, state=state)`、非 `STATE_BROKERS` 用 `find_open_login(broker, nonce=marker["nonce"])` 查记录；查到则调 `consume_login_state(found[0])` 消费并返回开始时间，查不到（state 缺失、错误、过期、已消费、重放）一律抛 `BrokerLoginRefused`。
- `login_url(keys, state)` 生成起步 URL 的规则：
  - `broker in CALLBACK_START_BROKERS`：返回 `f"/{broker}/callback"`；
  - `dhan`：返回 `/dhan/initiate-oauth`；
  - `compositedge`：调 `xts_login_url(broker, keys.api_key, keys.redirect_url, state)`，内部拼 `return_url = quote(f"{redirect_url}?state={state}", safe="")` 放进 XTS `thirdparty` 链接的 `returnURL` 参数（state 编码进回调地址）；
  - `flattrade`/`fyers`/`upstox`/`zerodha`/`paytm`/`pocketful` 等：拼各券商外部授权 URL（`redirect_uri` 取 `_url_value(keys.redirect_url)`，即 `keys.redirect_url`；`zerodha` 把 `state=` 编进 `redirect_params`）；`nuvama`/`arrow`/`rupeezy`/`hdfc*` 等不带 state；未特判的兜底返回 `f"/{broker}/callback"`。
- `start_broker_login(keys)` 即 `login_url(keys, _open_login(keys.broker))`（先生成 nonce/state 再拼 URL）；`state_for(broker)` 复用已有未过期 marker 或新建 `_open_login`，供 `iiflcapital` 等 `get_login_url(state=...)` 使用。

#### 4.3.4 `REDIRECT_URL` 从 `.env` 到回调地址的拼接契约

涉及文件与函数：`utils/broker_keys.py`（`ENV_VARS`、`env_file_values()`、`env_broker(values=None)`、`default_redirect_url(broker)`、`resolve(broker)`、`broker_from_redirect_url(redirect_url)`、`_CALLBACK_PATTERN`）与 `utils/config.py` 的 `build_external_url(path: str) -> str`。

契约要点：
1. **`.env` 键名**：`REDIRECT_URL`（在 `ENV_VARS` 中映射 `BrokerKeys.redirect_url` 字段）。`env_file_values()` 用 `dotenv_values(PROJECT_ROOT / ".env")` 直接读 `.env` 文件（文件不存在时回落启动时的 `_STARTUP_VALUES`），避免读到运行时 staged 覆盖值。
2. **`.env` 指定券商（env broker）的判定条件**：`env_broker()` 要求 `.env` 同时具有非空 `BROKER_API_KEY`，且 `broker_from_redirect_url(values["redirect_url"])` 能解析出券商名。`broker_from_redirect_url` 用正则 `_CALLBACK_PATTERN` 匹配 URL **路径末尾必须是 `/<broker>/callback`**（且不是 `<...>` 占位符，券商名转小写并属于已知券商）。
3. **`REDIRECT_URL` 是完整回调地址，不是主机前缀**：例如 `.env` 写 `REDIRECT_URL=http://127.0.0.1:5000/zerodha/callback`（示例：`http://127.0.0.1:5000/zerodha/callback`）。`login_url()` 把 `keys.redirect_url` 原样作为 OAuth `redirect_uri` 参数传给券商；`upstox` 的 `authenticate_broker` 同样把 `os.getenv("REDIRECT_URL")`（经 staged overlay 解析为 `keys.redirect_url`）原样作为 `redirect_uri` 传给 token 端点。**因此若 `.env` 或保存的 `redirect_url` 少了 `/<broker>/callback` 后缀，券商授权后不会落到 `brlogin_bp` 的 `/<broker>/callback` 路由上。**
4. **缺省值拼接**：当 DB 保存的券商 key 没有 `redirect_url` 或 `.env` 未配置时，`default_redirect_url(broker)` 计算为 `f"{(os.getenv('HOST_SERVER') or 'http://127.0.0.1:5000').strip().rstrip('/')}/{broker}/callback"`；`resolve(broker)` 对此回落做了统一处理。`blueprints/broker_config.py` 的 `_entry` 对 `sign_in == "redirect"` 的券商返回 `redirect_url_automatic = default_redirect_url(broker)` 供前端展示。
5. **不信任 Host 头的外部绝对地址**：`utils/config.py` 提供 `build_external_url(path: str) -> str`，用 `get_host_server()`（即 `HOST_SERVER` 配置）拼接根相对路径，而不是 Flask 的 `url_for(..., _external=True)`，防止攻击者伪造 `Host` 头把 OAuth 回调或邮件链接引到攻击者域名。

### 4.4 Token 加密落库链（`database/auth_db.py`）

密钥与加密工具（全部在 `database/auth_db.py` 模块级）：

- **必需环境变量 `API_KEY_PEPPER`**：模块导入时检查非空且长度 ≥ 32，否则抛 `RuntimeError`；存为模块常量 `PEPPER`。
- **盐值 `_resolve_fernet_salt() -> bytes`**：优先读环境变量 `FERNET_SALT`（hex 字符串，长度 ≥ 32 时 `bytes.fromhex(...)` 解码），否则回落硬编码常量 `b"openalgo_static_salt"` 并向 stderr 打印安全警告。
- **密钥派生 `get_encryption_key()`**：使用 `cryptography` 的 `PBKDF2HMAC(algorithm=SHA256(), length=32, salt=_resolve_fernet_salt(), iterations=100000)` 对 `PEPPER.encode()` 派生 32 字节密钥，`urlsafe_b64encode` 后构造 `Fernet(key)`。模块级实例 `fernet = get_encryption_key()`。
- 加解密函数签名：
  ```python
  def encrypt_token(token):
  def decrypt_token(encrypted_token):
  def safe_decrypt_token(value):
  ```
  `encrypt_token` 对空值返回 `""`，否则返回 `fernet.encrypt(...)` 密文（字符串形式）；`decrypt_token` 解密失败记去重错误日志并返回 `None`（不抛裸异常打断请求）。

**存储表与字段**：模型类 `database/auth_db.py` 的 `class Auth(Base)`，`__tablename__ = "auth"`。核心列：
- `name`：用户名（唯一索引，即 OpenAlgo 账户名）；
- `auth`：**加密后的券商主访问 token（`auth_token`）所在列**；
- `feed_token`：加密后的行情 feed token 列（nullable）；
- `broker`：券商名字符串；
- `user_id`：券商侧用户 ID（nullable）；
- `is_revoked`：token 是否已被撤销（布尔标记，resume 检查它）。

读写函数签名：

```python
def upsert_auth(
    name, auth_token, broker, feed_token=None, user_id=None, revoke=False, fence=None, defer=None
):
def get_auth_token(name, bypass_cache: bool = False):
def get_auth_token_dbquery(username):
def get_auth_token_broker(provided_api_key, include_feed_token=False):
def verify_api_key(provided_api_key):
```

`upsert_auth` 内部调 `encrypt_token` 写入 `auth` 与 `feed_token` 列，并通过 ZeroMQ 发布缓存失效事件供多进程部署（如 WebSocket 代理进程）清理旧 token 缓存。`handle_auth_success`（`utils/auth_utils.py`）是唯一在登录成功后调用 `upsert_auth` 的收口点：

```python
def handle_auth_success(auth_token, user_session_key, broker, feed_token=None, user_id=None):
```

其内部步骤为：`_commit_refusal` 检查（登录槽位未变、配置 key 未变、未被并发登出、未切换到别的券商）→ 在 `auth_commit_guard()` 保护下 `upsert_auth(...)` → `mark_signed_in()`（清理撤销标记）→ 写 `session`：`session["logged_in"] = True`、可选 `session["FEED_TOKEN"]`、可选 `session["USER_ID"]`、`session["user_session_key"]`、`session["broker"] = broker`（**刻意不写 `session["auth_token"]`**）→ 设 `app.config["PERMANENT_SESSION_LIFETIME"]`（通过 `current_app` 会话过期设置）与 `session.permanent = True`、`set_session_login_time()` → 生成 `session["session_id"] = secrets.token_hex(32)` 并 `register_session(...)` 登记设备会话（支持异端互踢追踪）→ 触发 `start_master_contract_for_login(broker)` 主合约表下载/更新 → 若 `is_ajax_request()` 为真返回 HTTP 200 JSON `{"status": "success", "message": "Authentication successful", "redirect": "/dashboard"}`，否则 `redirect(url_for("dashboard_bp.dashboard"))`。另外 `handle_auth_success` 还会设置 `g.broker_login_completed = True`（供回调 `finally` 中 `end_broker_login()` 判断本次登录已完成、保留 `user` session），在事务保护内执行 `publish_broker_keys(keys, ...)` 把新登录券商的 keys 发布为进程当前 keys（若前一个登录的是不同券商 `previous != broker`，在同一事务里调 `end_broker_session_for_switch` 结束旧券商在其他设备上的会话——即“同一账户同一时刻只连一个券商”），并用 `register_session(...)` 登记活跃设备会话和 `socketio.emit("active_sessions_update", ...)` 广播会话列表。`upsert_auth` 若抛 `AuthCommitRefused` 则走 `_refused_login` 拒绝本次登录提交，旧券商连接保持不断。

另外，用户在 OpenAlgo 界面保存的券商 API key / secret / `redirect_url` 存于 `database/broker_keys_db.py`（`broker_keys` 表），docstring 说明其加密密钥同样由 `API_KEY_PEPPER` 与 `FERNET_SALT` 派生（HMAC-SHA256 / PBKDF2 体系），读取时经 `resolve(broker)` 组装为 `BrokerKeys`。因此 `.env` 与 `FERNET_SALT`、`API_KEY_PEPPER` 必须与 `data/openalgo.db` 配对保留，换盐或换 pepper 会导致历史密文 `decrypt_token` 返回 `None` 而需重新登录。

### 4.5 `_try_resume_broker_session`、`/auth/broker/resume`、`autologin` 与限流规则

#### 4.5.1 相关路由与函数签名（`blueprints/auth.py`）

`blueprints/auth.py` 定义 `auth_bp = Blueprint("auth", __name__, url_prefix="/auth")`。与登录/恢复相关的路由与签名：

```python
@auth_bp.route("/login", methods=["GET", "POST"])
@limiter.limit(LOGIN_RATE_LIMIT_MIN)
@limiter.limit(LOGIN_RATE_LIMIT_HOUR)
def login():

@auth_bp.route("/login/totp", methods=["POST"])
@limiter.limit(LOGIN_RATE_LIMIT_MIN)
@limiter.limit(LOGIN_RATE_LIMIT_HOUR)
def login_totp():

@auth_bp.route("/broker/login", methods=["POST"])
@limiter.limit(LOGIN_RATE_LIMIT_MIN)
@limiter.limit(LOGIN_RATE_LIMIT_HOUR)
def start_broker_login():

@auth_bp.route("/broker/resume", methods=["POST"])
@limiter.limit(LOGIN_RATE_LIMIT_MIN)
@limiter.limit(LOGIN_RATE_LIMIT_HOUR)
def resume_broker_session():
```

`/auth/broker/resume` 对应的核心恢复函数（同文件内部函数）签名为：

```python
def _try_resume_broker_session(username):
```

各路由行为细节：
- `login()`（即 `POST /auth/login`）：
  - 受 Flask-WTF 全局 CSRF 保护（须带表单字段 `csrf_token` 或请求头 `X-CSRFToken`）；账号密码从表单字段读取（`request.form["username"]`、`request.form["password"]`），调用方须提交 `application/x-www-form-urlencoded` 或 `multipart/form-data`（前端 `Login.tsx` 用 `FormData` 同时附 `csrf_token`），只发 JSON body 会触发缺字段异常；
  - 密码校验通过后 `session.clear()` 并写 `session["user"] = username`（若开启登录 2FA 则先挂起 `pending_totp_user` 待 `login_totp()` 验证后才写 `user`）；随后自动调 `_try_resume_broker_session(username)`，成功直接返回 resume 的 200 JSON；未恢复时返回 `{"status": "success"}`（此时 `session` 仅有 `"user"`、尚未 `logged_in`，前端跳 `/broker`）。
- `start_broker_login()`（即 `POST /auth/broker/login`）：
  - 要求 `"user" in session`（已密码登录，否则 401 JSON）；受 Flask-WTF 全局 CSRF 保护（前端必须带 `X-CSRFToken` 或 `csrf_token`）；
  - 从 JSON（`request.get_json(silent=True)`）或表单取 `broker`（`relogin` 取 `data.get("relogin", False)` 且必须为 bool），硬校验 `broker in enabled_brokers()`，不在列表直接返回 400；
  - 若请求的 `broker` 就是当前 `session.get("broker")` 且 `_browser_session_live()` 为真且未要求 `relogin`，直接返回 `{"status": "success", "url": "/dashboard"}`；
  - 否则调 `keys_for_login` / `refusal_for_login` 校验配置完整性，执行 `begin_login(keys)`。注意 `blueprints/auth.py` 顶部的 `begin_login` 是导入别名：`from utils.broker_login import start_broker_login as begin_login`，其实体就是 `utils/broker_login.py` 的 `start_broker_login(keys)`，函数体即 `return login_url(keys, _open_login(keys.broker))`（先 `_open_login` 写 DB 摘要与 session marker，再拼 URL）。最终 `start_broker_login()` 返回 JSON `{"status": "success", "url": url}`，由前端做页面跳转。
- `resume_broker_session()`（即 `POST /auth/broker/resume`）：
  - 要求 `"user" in session`，否则返回 HTTP 401 JSON `{"status": "error", "message": "Sign in to OpenAlgo first."}`；
  - 若已经 `session.get("logged_in")` 且 `_browser_session_live()`（券商 session 未被异端撤销等）为真，直接返回 `{"status": "success", "redirect": "/dashboard"}`；
  - 否则调 `_try_resume_broker_session(session["user"])`，成功返回 HTTP 200 JSON `{"status": "success", "message": "Broker session resumed", "redirect": "/dashboard", "broker": broker}`（源码键名是 `redirect` 而非 `url`），失败返回 HTTP 409 JSON（带具体失败原因 `message`）。
- `_try_resume_broker_session(username)` 恢复条件与流程：
  1. `get_auth_token_dbquery(username)` 查数据库 `auth` 表有记录且 `is_revoked` 为假（未撤销）；
  2. `decrypt_token(...)` 解出非空 `auth_token`；
  3. `begin_broker_login(broker, exclusive=True)`（`utils/auth_utils.py`）以独占模式占用登录槽位并 `stage_broker_keys`；
  4. `token_still_current(username, broker)` 校验该 token 未因日切 rollover 等原因过期，否则 `_revoke_dead_session` 撤销并置 `g.broker_resume_outcome = "ended"` 返回 None；
  5. `_token_check(broker, auth_token)` 调券商轻量接口（funds 资金接口）实测 token 活性：返回 `"refused"`（券商明确拒绝，token 已死）→ 撤销 DB token 并置 `"ended"`；返回 `"unknown"`（网络超时/券商服务暂不可达，不能据此断定 token 失效）→ 保留 DB token 不撤销、置 `"unknown"` 并返回 None；
  6. 再次 `_stored_session_unchanged` 二次核对期间记录未被并发修改，通过后调 `handle_auth_success(...)` 建立新的 `logged_in` session 并返回 dashboard URL。
- **自动恢复（autologin）触发点**：上游没有单独名为 `autologin` 的配置项或后台定时刷新 OAuth token 的守护逻辑，其「自动登录/免重登」由两处自动调用 `_try_resume_broker_session` 实现：
  1. `blueprints/auth.py` 的 `login()` 密码验证通过后（以及 `login_totp()` TOTP 验证通过后）自动尝试 `_try_resume_broker_session`：若库中存有未撤销且实测仍活的券商 token，用户输完 OpenAlgo 密码即可直接进 dashboard，无需再去券商 OAuth 页授权；
  2. 前端券商选择页在打开 dashboard 前主动调 `POST /auth/broker/resume`（见 4.6 节）。
  真正需要券商重新授权时，前端拿到 resume 失败才走 `startBrokerLogin` 的 OAuth/表单流程。`handle_auth_success` 每次成功都会触发 `start_master_contract_for_login(broker)`。

#### 4.5.2 限流机制与真实限流字符串

限流器实例定义在根目录 `limiter.py`：

```python
limiter = Limiter(key_func=get_remote_address, storage_uri="memory://", strategy="moving-window")
```

- 使用 `flask-limiter` 库；按客户端 IP（`get_remote_address`）计数；存储为进程内存 `memory://`（多 worker 部署时各进程独立计数）；算法为 `moving-window`（滑动窗口）。
- 装饰器 `@limiter.limit(...)` 按被装饰的路由函数分别计额（同一路由同时叠加分钟与小时两条限制，任一触发即返回 429；`brlogin.py` 与 `auth.py` 均注册了 `@...errorhandler(429)` 的 `ratelimit_handler(e)` 返回 429 JSON）。

限流字符串来源与默认值：
- `blueprints/auth.py` 模块常量（环境变量可覆盖）：
  - `LOGIN_RATE_LIMIT_MIN = os.getenv("LOGIN_RATE_LIMIT_MIN", "5 per minute")`
  - `LOGIN_RATE_LIMIT_HOUR = os.getenv("LOGIN_RATE_LIMIT_HOUR", "25 per hour")`
  - `RESET_RATE_LIMIT = os.getenv("RESET_RATE_LIMIT", "15 per hour")`（密码重置等路由）
- `blueprints/brlogin.py` 从 `utils.config` 导入 `get_login_rate_limit_min` 与 `get_login_rate_limit_hour` 并以其返回值作为装饰器参数（`utils/config.py` 中 `def get_login_rate_limit_min() -> str:` 返回 `os.getenv("LOGIN_RATE_LIMIT_MIN", "5 per minute")`，`def get_login_rate_limit_hour() -> str:` 返回 `os.getenv("LOGIN_RATE_LIMIT_HOUR", "25 per hour")`；默认字符串同为 `"5 per minute"` 与 `"25 per hour"`）。
- 回调路由 `/<broker>/callback` 与 `/auth/login`、`/auth/broker/login`、`/auth/broker/resume` 全部在上述双重限流覆盖之下，因此高频重试回调或暴力刷 resume 会被 429 拦截。

### 4.6 前端登录页 / 券商选择页的分流处理

前端目录 `frontend/src`，为 React + TypeScript（Vite 构建），通过普通 HTTP `fetch` 与后端通信，**不使用 `window.app` 桥**（`window.app` 是 OpenBitFun MiniApp 宿主注入的桥，OpenAlgo 原生前端代码里没有调用它）。

关键文件与符号：
1. `frontend/src/lib/brokerProfiles.ts` 的 `postJson(url, payload)`：
   - 内部使用原生 `fetch(url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRFToken": csrf }, body: JSON.stringify(payload) })`；
   - `credentials: "include"` 保证跨路径/同站请求携带 session cookie 与 CSRF cookie；`csrf` 取自 `@/api/broker-config` 导出的 `csrfToken()`（对应后端 `/auth/csrf-token` 的 `generate_csrf` 视图返回的 CSRF token 字符串，放入 `X-CSRFToken` 请求头供 Flask-WTF 校验）。
2. `frontend/src/api/broker-config.ts`（或对应 broker api 模块）封装：
   - `startBrokerLogin(broker: string, relogin = false)` → `POST /auth/broker/login`，返回 `{ status, url, ... }`；
   - `resumeBrokerSession()` → `POST /auth/broker/resume`。
3. `frontend/src/pages/BrokerSelect.tsx` 组件 `BrokerSelect`：
   - `handleLogin(broker)`：调用 `await startBrokerLogin(broker.id, reloginBroker === broker.id)`，成功后执行 `window.location.href = started.url`（**整页顶层跳转**，不是 SPA 内部 `navigate`，也不是 iframe 局部跳）。这里的分流完全由服务端 `login_url()` 返回的 `url` 驱动：
     - `url` 是外部券商 OAuth 地址（如 `https://kite.zerodha.com/connect/login?...`）→ 浏览器整页跳到券商站点，授权后券商再重定向回 `REDIRECT_URL`（`/<broker>/callback`）；
     - `url` 是本地路径 `/<broker>/callback`（`CALLBACK_START_BROKERS` 中的直连 key 类如 `coindcx`/`groww`，或表单类首次访问）→ 浏览器直接 GET 本地回调路由：直连 key 类在 `_broker_callback` 内同步换 token 并 302 到 `/dashboard`；表单类（如 `angel`）在 `_broker_callback` 中因缺 PIN/TOTP 参数被服务端 302 重定向到 OpenAlgo 的 React TOTP 表单路由（如 `/broker/angel/totp`），该 React 页面收集 PIN/TOTP 后再 POST 回 `/<broker>/callback` 完成登录。
   - `openDashboard()`：调 `resumeBrokerSession()`，成功 `window.location.href = "/dashboard"`；失败则设置 `reloginBroker` 状态提示用户重新走登录流程。
   - 登录失败的回调响应：`handle_auth_failure` 与外部 GET 回调被拒绝时的 `_refuse_login` 重定向到 `/broker?error=<code>&broker=<broker>`（`login_error_address` 生成，默认 code 如 `login_failed` 或 `login_not_started`），`BrokerSelect` 页面读取 query 中的 `error` 展示错误横幅；若失败来自 OpenAlgo 自己的表单 POST（`from_our_form` 为真），`_refuse_login` 返回 JSON `{status: "error", code, message}`（HTTP 400/403），由表单页面读取提示。

### 4.7 两种运行形态下 OAuth 回调与 session cookie 行为总结（仅基于 OpenAlgo 代码事实）

本小节区分「浏览器直接打开后端页面」与「OpenAlgo 页面嵌入 `srcdoc` MiniApp（或跨源 iframe）」两种形态，只陈述 OpenAlgo 代码对导航上下文、`SameSite`、CSRF 与 `state` 的确定依赖；OpenBitFun 侧原生桥接机制与交接闭环见第 6 节（尤其 6.5、6.6）。

#### 形态一：浏览器直接打开后端页面（顶层上下文访问 `http://127.0.0.1:<port>`）

1. 用户已密码登录（`session["user"]` 已写入），在 `BrokerSelect` 点击登录 → 浏览器同源 `fetch`（`credentials: "include"` + `X-CSRFToken`）调 `POST /auth/broker/login` → 服务端 `_open_login` 写入 `session["broker_login"]`（含 `nonce`/`state`）并在响应 `Set-Cookie` 更新签名 session cookie（属性 `HttpOnly; SameSite=Lax; Path=/`，`HOST_SERVER` 为 HTTP 时不带 `Secure`），同时在 DB `broker_login_states` 写入 `state`/`nonce` 摘要。
2. 前端 `window.location.href = started.url` 发起**顶层整页跳转**到外部券商授权页；用户在券商站点授权后，券商以**顶层 GET 导航**重定向回 `http://127.0.0.1:<port>/<broker>/callback?...`（`REDIRECT_URL`）。
3. **Cookie 携带与 state 校验**：
   - 按浏览器 `SameSite=Lax` 规则，跨站顶层 GET 导航**会携带** `SameSite=Lax` 的 session cookie。因此非 `STATE_BROKERS` 券商回到 `/<broker>/callback` 时，`_broker_callback` 能读到 `session["user"]` 和 `session["broker_login"]["nonce"]`，依次通过入口 `user` 检查、`has_pending_login`（nonce 匹配 DB）和 `_claim_login`（`verify_broker_return` 消费 DB nonce），最终由 `handle_auth_success` 的响应 `Set-Cookie` 种下 `logged_in=True` 的 session cookie 并 302 到 `/dashboard`。
   - 对 `STATE_BROKERS`（`zerodha`、`upstox`、`fyers` 等）：只要回调 URL 带回了与 DB 未消费记录匹配的 `state`，`has_pending_login` 与 `verify_broker_return` 查 DB 即可通过（不依赖 session 中的 nonce）；正常情况下浏览器顶层 GET 同样带着 session cookie，`session["user"]` 直接存在。若是跨站 POST 回来的 `compositedge`/`iiflcapital`（属于 `BROKER_SITE_POST_BROKERS`）：浏览器跨站 POST 不携带 `SameSite=Lax` 的 session cookie，但后端豁免表单 CSRF（跳过 `_form_csrf_ok`）、允许缺 `session["user"]` 进入、凭 URL/body 中的 `state` 在 DB 匹配成功，并在消费 `state` 后用 `find_user_by_username()` 补写 `session["user"]`，最后由 `handle_auth_success` 的响应在新顶层文档上 `Set-Cookie` 种下已登录 session cookie（`broker_callback` 的 `finally` 保护确保只有成功路径才保留这个补写的 `user`）。
4. **回调终点**：`handle_auth_success` 返回相对路径 302 重定向（`/dashboard`）或 `handle_auth_failure` 302 到 `/broker?error=...`，因为当前处于浏览器顶层窗口，整页落在后端源上，cookie 同源同站读写无障碍。

#### 形态二：嵌入 `srcdoc` MiniApp（iframe 内运行 OpenAlgo 前端）

1. **Origin、CORS 与 Cookie 上下文事实**：`srcdoc` iframe 的地址是 `about:srcdoc`（若沙箱未给 `allow-same-origin` 则为不透明源，即便给了其地址也不是后端 URL）。OpenAlgo 原生前端正常形态是由后端源（如 `http://127.0.0.1:<port>`）直接提供页面，所有 `fetch` 均为同源请求。若把 OpenAlgo 前端放进跨源的 `srcdoc` 中并对后端 `http://127.0.0.1:<port>` 发 `fetch`（哪怕带 `credentials: "include"`），会撞上 `cors.py` 中写死的限制：
   - `is_cors_enabled()` 读环境变量 `CORS_ENABLED`（默认 `"FALSE"`），未开启时 `init_cors(app)` 直接 return（并把 `app.config` 的 `CORS_ORIGINS` 设为 `[]`，使 `flask_cors.cross_origin` 装饰器同样 fail-closed）。
   - 即便设 `CORS_ENABLED=TRUE`，`CORS(app, resources={r"/api/*": cors_config})` 也只作用于 `/api/*` 路径（`blueprints/` 下个别工具路由如 `arbitrage.py` 等单独加了 `@cross_origin()`，但登录链没有）。**`/auth/broker/login`、`/auth/csrf-token`、`/<broker>/callback` 均不在 `/api/*` 下，跨源 `fetch` 拿不到 `Access-Control-Allow-Origin`。**
   - `get_cors_config()` 中 `CORS_ALLOW_CREDENTIALS` 默认 `"FALSE"`，只有设为 `"TRUE"` 才设 `supports_credentials=True`。
   - 因此默认配置下，跨源 `srcdoc` 内对 `/auth/*` 的 credentialed `fetch` 会被浏览器 CORS 策略直接拦截（预检失败或响应被拦截不可读），根本走不到发 session cookie 那一步；即便额外配置放开 CORS，跨站 iframe 请求仍可能被第三方 cookie 策略拦截 `Set-Cookie`。
2. **若 iframe 内部自己跳 OAuth 再跳回 `/<broker>/callback`（即在 iframe 内完成整个往返）**：
   - 券商重定向回 `/<broker>/callback` 时，是在 **iframe 子框架内发起对后端源的请求**。由于 iframe 是嵌入在 `srcdoc`（不同 site）页面里的子资源导航，`SameSite=Lax` **不会**在这种 iframe 内请求中发送 session cookie。此时：
     - 非 `STATE_BROKERS` 券商（及要求 `session["user"]` 的流程）在 `_broker_callback` 第 1 步就会因 `"user" not in session` 被 302 到 `/auth/login`（且该 302 发生在 iframe 内部，把密码登录页加载进 iframe）；或者 `has_pending_login` 因读不到 session 中的 `nonce` marker 而返回 False，抛 `BrokerLoginRefused` 返回 403 `login_not_started`。
     - 即便是 `STATE_BROKERS`，若浏览器拦截了 iframe 内的 `Set-Cookie`（第三方 cookie 被禁用），`handle_auth_success` 返回的 302 `/dashboard` 响应即使下发了 session cookie 也不会被写入存储，随后 iframe 加载 `/dashboard` 时依然没有 session，导致页面循环跳登录或报未授权。
   - 回调完成后 `_broker_callback` 的 302 目标是相对路径 `/dashboard`（或 `/broker?error=...`），在 iframe 内导航会把完整的 OpenAlgo 后端 Web 界面（含自身顶栏、侧边栏、登录页）加载进这个 iframe 里，而不是跳宿主外层路由。
3. **后端自身能提供的确定性保障边界**：从 OpenAlgo 后端代码看，唯一不依赖 iframe 内 session cookie 即可通过回调校验的机制是 `STATE_BROKERS` 的 DB `state` 记录匹配（以及 `compositedge`/`iiflcapital` 的无 `user` 入口补写逻辑），但它**不能解决 session cookie 种下/携带本身在跨站 iframe 中被 `SameSite=Lax` 或第三方 cookie 策略拦截的问题**。因此，在 `srcdoc` MiniApp 形态下要让 OAuth 闭环可靠工作，回调导航与 session 建立必须落在与后端可达地址同源的系统浏览器顶层窗口中完成，绝不能把回调放进 `srcdoc` iframe。跨 OpenBitFun 桥接的完整原生走通契约（系统浏览器顶层窗口打开后端可达 Web 入口，其 `HOST_SERVER`/`REDIRECT_URL` 指向后端真实监听端口且对发起设备可达；桌面本机用 `http://127.0.0.1:<真实port>`，远控手机改用可达局域网/域名基址且券商后台回调地址同步一致；发起登录与 `/<broker>/callback` 在同一系统浏览器 cookie 容器内完成；随后 MiniApp worker 经 `/auth/broker/resume`（worker 缺 `user` 时先 `/auth/login` 建 session）与 `/auth/session-status` 同步取得 `logged_in` 会话与 `api_key`，后续 `/api/v1/*` 用 `apikey` 调用）见 6.5.3 与 6.6 统一结论。

---

## 5. /api/v1/* 路由、schema 校验与数据库存储查询链

### 5.1 `/api/v1` 蓝图注册与主要路由清单

#### 5.1.1 注册机制：flask-restx Namespace + Marshmallow，而非一堆独立 Blueprint

`/api/v1` 不是由许多 Flask Blueprint 拼起来的，而是单一 Blueprint + flask-restx `Api`/`Namespace` 结构：

- 定义处：`restx_api/__init__.py`：
  - `api_v1_bp = Blueprint("api_v1", __name__, url_prefix="/api/v1")`
  - `api = Api(api_v1_bp, version="1.0", title="OpenAlgo API", description=..., doc=False)`（`doc=False` 关闭在线 Swagger 文档页）
  - 通过 `api.add_namespace(<xxx_ns>, path="/<path>")` 挂载全部业务命名空间。注意导入形式为 `from .history import api as history_ns`——每个 `restx_api/<module>.py` 内部把自己的 `Namespace` 对象命名为 `api`，在 `__init__.py` 导入时加别名，因此源码装饰器写的是 `@api.route("/", strict_slashes=False)`。
- 注册处：`app.py` 中 `app.register_blueprint(api_v1_bp)` 紧接着执行 `csrf.exempt(api_v1_bp)`，豁免全部 `/api/v1/*` 路由的 CSRF 校验。
- 路由代码组织：每个业务模块 `restx_api/<module>.py` 定义模块级 `api = Namespace("<name>", description=...)`、`xxx_schema = XxxSchema()`（来自 `restx_api/data_schemas.py` 或 `restx_api/schemas.py`），以及继承 `flask_restx.Resource` 的资源类（如 `class History(Resource):`）。路由装饰器统一为 `@api.route("/", strict_slashes=False)`（即 `/api/v1/history` 与 `/api/v1/history/` 均可访问），方法为 `def post(self):`（`restx_api/instruments.py` 例外：`class Instruments(Resource):` 的 `def get(self):`）。
- 统一限流：资源方法普遍叠加 `@limiter.limit(API_RATE_LIMIT)`，`API_RATE_LIMIT` 取环境变量 `API_RATE_LIMIT`（代码内 `os.getenv` 默认 `"10 per second"`，部分模块默认 `"50 per second"`，按 IP 计；`.sample.env` 配置为 `"100 per second"`，且 `utils/env_check.py` 将 `API_RATE_LIMIT` 列入启动必需环境变量，与 1.2 网络文档核实记录一致）。
- **蓝图级 `before_request` 前置钩子（`app.py` 在 `register_blueprint` 之后挂载）**：源码通过 `app.before_request_funcs.setdefault(api_v1_bp.name, [])` 给 `api_v1` 蓝图挂了两个前置门：
  1. `utils/device_auth/startup.py` 的 `init_device_auth(app, csrf, api_v1_bp)` → 调 `utils/device_auth/api_gate.py` 的 `install_api_v1_gate(bp, app=None)`（钩子函数 `def _gate():`）：对 `OPTIONS` 请求或无 `Authorization: Bearer` 头的请求直接放行（普通带 `apikey` 的 JSON 请求不受影响）；若请求带 Bearer 头**且**同时携带 API key 痕迹（`X-API-KEY` 头、query `apikey` 或 JSON `apikey` 任一存在，`request_carries_api_key()` 为真），刻意忽略 Bearer 头走原 API key 路径（注意 `_gate` 此时不做注入：标准 `/api/v1` 业务资源与 schema 实际只从 JSON body 或 query 的 `apikey` 取值，`X-API-KEY` 头本身不会被 `_gate` 转成 JSON/query `apikey`，仅 `telegram_bot.py`/`whatsapp_bot.py`/`webhook_alerts.py` 等少数端点自行读该头，故常规调用应把 `apikey` 放在 JSON body 或 query 中）；仅带 Bearer 头而不带 API key 时，按设备 OAuth 授权 scope 认证（`authenticate_device_request(scope)`），通过后调用 `substitute_api_key(api_key)` 把该账户真实 API key 注入 `request.args`（GET）或 `request._cached_json`（非 GET，使后续 `request.json`/`get_json` 都能读到），供各 schema 正常加载，并记录写单审计日志。
  2. `services/agent/routine_keys.py` 的 `install(bp, app)`（`app.py` 里以 `install_routine_keys(api_v1_bp, app)` 调用，`hooks.insert(0, _gate)` 插在第一个执行）：拦截以 run key 前缀（`PREFIX`）出现的定时任务 API key（若出现在 `X-API-KEY` 请求头则直接 403 拒绝；出现在 JSON/query 的 `apikey` 中时校验其归属与档位），再把有效 run key 替换为该账户真实 API key 后放行。
- 统一鉴权与校验模式（以 `History.post` 为代表）：
  1. `payload = history_schema.load(request.get_json(...))`（Marshmallow `Schema.load` 触发字段级 `validate.OneOf` 与必填校验），失败抛 `marshmallow.ValidationError`，被各资源方法捕获后返回 HTTP 400 JSON `{"status": "error", "message": err.messages}`；
  2. 调对应 `services/<name>_service.py` 的服务函数（传 `api_key=payload.get("apikey")` 或 schema 提取后的参数）；
  3. 服务层负责校验 OpenAlgo `apikey`（`verify_api_key` / `get_auth_token_broker`）、解析券商名、动态 import 券商模块并执行。
  注意：上游代码存在服务层参数处理差异，部分服务（如 `history_service.get_history`）是在进入券商调用前由 `get_auth_token_broker` 验 `apikey`，因此**未通过 schema 白名单校验的请求在 Resource 层即 400，根本到不了 service**；反过来，即使调用方绕过 HTTP schema 直接调内部 Python service，service 层部分函数（如下文 `validate_symbol_exchange` 与下单服务中的 `VALID_EXCHANGES` 检查）仍有第二道白名单检查。

#### 5.1.2 主要命名空间、URL 前缀与代表资源类/方法签名

`restx_api/__init__.py` 的 `api.add_namespace` 映射及对应文件、代表类与方法如下（覆盖需求点名的行情、OI、合约搜索、下单、持仓、资金等全部类别）：

| URL 前缀（挂在 `/api/v1` 下） | 源文件与 Namespace | 代表资源类与方法签名 | 业务 service 函数 |
| --- | --- | --- | --- |
| `/quotes`、`/multiquotes` | `restx_api/quotes.py`（`quotes_ns`）、`restx_api/multiquotes.py`（`multiquotes_ns`） | `Quotes.post(self)`、`MultiQuotes.post(self)` | `services/quotes_service.py` 的 `get_quotes` / 批量行情函数 |
| `/depth` | `restx_api/depth.py`（`depth_ns`） | `Depth.post(self)` | `services/depth_service.py`（含 `validate_symbol_exchange`） |
| `/history`、`/intervals`、`/ticker` | `restx_api/history.py`、`restx_api/intervals.py`、`restx_api/ticker.py` | `History.post(self)`、`Intervals.post(self)`、`Ticker.post(self)` | `services/history_service.py` 的 `get_history` |
| `/optionchain`、`/expiry`、`/optionsymbol`、`/optiongreeks`、`/multioptiongreeks` | `restx_api/optionchain.py`、`expiry.py`、`optionsymbol.py` 等 | `OptionChain.post(self)`、`Expiry.post(self)` 等 | `services/optionchain_service.py`、`expiry_service.py` 等（OI/Greeks 由此链返回） |
| `/search`、`/symbol`、`/instruments` | `restx_api/search.py`、`symbol.py`、`instruments.py` | `Search.post(self)`、`Symbol.post(self)`、`Instruments.get(self)` | `services/search_service.py` 的 `search_symbols` 等 |
| `/placeorder`、`/placesmartorder`、`/basketorder`、`/splitorder` | `restx_api/place_order.py`、`place_smart_order.py`、`basket_order.py`、`split_order.py` | `PlaceOrder.post(self)`、`SmartOrder.post(self)` 等 | `services/place_order_service.py`、`place_smart_order_service.py` 等 |
| `/modifyorder`、`/cancelorder`、`/cancelallorder`、`/closeposition` | `restx_api/modify_order.py`、`cancel_order.py`、`cancel_all_order.py`、`close_position.py` | `ModifyOrder.post(self)`、`CancelOrder.post(self)` 等 | 对应 `services/*_order_service.py` |
| `/placegttorder`、`/modifygttorder`、`/cancelgttorder`、`/gttorderbook` | `restx_api/place_gtt_order.py` 等 | 对应 `Resource` 子类的 `post(self)` | GTT 下单/改撤/查询服务 |
| `/optionsorder`、`/optionsmultiorder` | `restx_api/options_order.py`、`options_multiorder.py` | 对应 `Resource` 子类的 `post(self)` | 期权批量下单服务 |
| `/funds` | `restx_api/funds.py`（`funds_ns`） | `Funds.post(self)` | `services/funds_service.py` |
| `/positionbook`、`/openposition`、`/holdings`、`/portfolio` | `restx_api/positionbook.py`、`openposition.py`、`holdings.py`、`portfolio.py` | `Positionbook.post(self)`、`OpenPosition.post(self)`、`Holdings.post(self)` 等 | `services/positionbook_service.py`、`holdings_service.py` 等 |
| `/orderbook`、`/orderstatus`、`/tradebook` | `restx_api/orderbook.py`、`orderstatus.py`、`tradebook.py` | `Orderbook.post(self)`、`OrderStatus.post(self)`、`Tradebook.post(self)` | `services/orderbook_service.py` 等 |
| `/margin`、`/charges` | `restx_api/margin.py`、`charges.py` | `Margin.post(self)`、`Charges.post(self)` | `services/margin_service.py`、`charges_service.py` |
| `/analyzer` | `restx_api/analyzer.py`（`analyzer_ns`） | `AnalyzerStatus.post(self)`（路径 `/`）与 `AnalyzerToggle.post(self)`（额外路径 `/toggle`） | Analyzer 模拟模式状态与切换 |
| `/ping`、`/market/holidays`、`/market/timings`、`/chart`、`/strategy`、`/pnl`、`/sip`、`/sectorrotation`、`/syntheticfuture`、消息通知类（`/telegram`、`/whatsapp`、`/slack`、`/discord`） | `restx_api/` 下同名模块 | 各自 `Resource` 子类的 `post(self)` / `get(self)` | 对应服务模块 |

以上资源类方法名（除已特别注明 `get(self)` 的 `instruments` 外）均为 `post(self)`；精确到类的定位方式可用 `restx_api/<模块>.py` 中的 `class <X>(Resource):` 与 `@<ns>.route("/", strict_slashes=False)` 查找。

### 5.2 请求 Schema、`OneOf` 与 `VALID_BROKERS` / `VALID_EXCHANGES` 校验链

#### 5.2.1 Schema 库与文件分布

上游统一使用 **Marshmallow**（`from marshmallow import Schema, fields, validate, validates, ValidationError` 等），不是 Pydantic。主要 schema 文件：
- `restx_api/data_schemas.py`：行情、历史、搜索、期权链、合约信息、保证金等数据类请求的 Schema；
- `restx_api/schemas.py`：下单、改单、智能单、篮子单等交易类请求的 Schema（如 `OrderSchema`、`SmartOrderSchema`、`ModifyOrderSchema` 等）。

`OneOf` 的典型写法（均为字段级 `validate=validate.OneOf(...)`）：

- `HistorySchema`（`restx_api/data_schemas.py`）字段声明原文：
  ```python
  apikey = fields.Str(required=True, validate=validate.Length(min=1, max=256))
  symbol = fields.Str(required=True)
  exchange = fields.Str(required=True, validate=validate.OneOf(VALID_EXCHANGES))
  interval = fields.Str(required=True, validate=validate.OneOf(SUPPORTED_INTERVALS))
  start_date = fields.Date(required=True, format="%Y-%m-%d")
  end_date = fields.Date(required=True, format="%Y-%m-%d")
  source = fields.Str(required=False, load_default="api", validate=validate.OneOf(["api", "db"]))
  ```
  注意 `start_date`/`end_date` 是 `fields.Date`，`schema.load` 后传给 `get_history` 的是 Python `datetime.date` 对象（`get_history_from_db` 内做了 `isinstance(start_date, date)` 兼容处理，同时兼容内部直接调用传 `"YYYY-MM-DD"` 字符串的情形）。
- `QuotesSchema`、`SymbolExchangePair`、`MultiQuotesSchema`、`DepthSchema`、`SymbolSchema`、`SearchSchema`、`OptionChainSchema`：`exchange` 字段同样使用 `validate.OneOf(VALID_EXCHANGES)`。
- `restx_api/data_schemas.py` 还定义局部常量 `F_AND_O_EXCHANGES = ["NFO", "BFO", "MCX", "CDS", "NCO", "BCD", "NCDEX", "CRYPTO"]`，用于 `ExpirySchema`、`OptionGreeksSchema`、`OptionSymbolRequest` 等衍生品专属接口的 `exchange` 白名单（比 `VALID_EXCHANGES` 窄，不含 `NSE`/`BSE` 现货）。
- `TickerSchema` 另有一份写死的 interval 列表（`["1m","5m","15m","30m","1h","4h","D","W","M"]`），不引用 `SUPPORTED_INTERVALS`。
- `restx_api/schemas.py` 中 `OrderSchema`、`SmartOrderSchema`、`ModifyOrderSchema` 等的 `exchange` 字段均绑定 `validate.OneOf(VALID_EXCHANGES)`。注意下单 schema 的其他枚举直接写字面量列表而不引用 `utils/constants.py` 常量，例如 `OrderSchema` 的 `action = fields.Str(required=True, validate=validate.OneOf(["BUY", "SELL", "buy", "sell"]))`、`pricetype = fields.Str(missing="MARKET", validate=validate.OneOf(["MARKET", "LIMIT", "SL", "SL-M"]))`、`product = fields.Str(missing="MIS", validate=validate.OneOf(["MIS", "NRML", "CNC"]))`（同时 `utils/constants.py` 另有 `VALID_PRODUCT_TYPES`/`VALID_PRICE_TYPES`/`VALID_ACTIONS` 供其他 service 层使用）。

#### 5.2.2 `VALID_EXCHANGES`、`FNO_EXCHANGES`、`VALID_BROKERS` 定义处、来源与引用限制

常量文件 `utils/constants.py`（**全部为硬编码 Python 字面量/集合，不从环境变量读取**）：

```python
EXCHANGE_CRYPTO = "CRYPTO"   # 文件内交易所代码常量之一
CRYPTO_EXCHANGES = {EXCHANGE_CRYPTO}          # 即 {"CRYPTO"}
CRYPTO_BROKERS = {"coindcx", "deltaexchange"}

FNO_EXCHANGES: set[str] = {NFO, BFO, MCX, CDS, BCD, NCDEX, NCO} | CRYPTO_EXCHANGES
# 其中 NFO="NFO"、BFO="BFO"、MCX="MCX"、CDS="CDS"、BCD="BCD"、NCDEX="NCDEX"、NCO="NCO"
# 故 FNO_EXCHANGES = {"NFO", "BFO", "MCX", "CDS", "BCD", "NCDEX", "NCO", "CRYPTO"}

VALID_EXCHANGES = [
    "NSE", "NFO", "CDS", "BSE", "BFO", "BCD", "MCX",
    "NCDEX", "NCO", "NSE_INDEX", "BSE_INDEX", "MCX_INDEX",
    "GLOBAL_INDEX", "CRYPTO",
]
```

- `VALID_EXCHANGES`（14 个成员）是后端 HTTP schema 与多个 service 的核心硬编码白名单：
  - Schema 层：`restx_api/data_schemas.py` 与 `restx_api/schemas.py` 的各 `exchange` 字段 `validate.OneOf(VALID_EXCHANGES)`。
  - Service 层（即使绕过 HTTP schema 也会拦截）：
    - `services/history_service.py` 的 `validate_symbol_exchange(symbol: str, exchange: str)`（被 `get_history_with_auth` 调用）：先检查 `exchange` 是否在 `VALID_EXCHANGES`，再查合约表验证 symbol 存在；
    - `services/depth_service.py` 的同名 `validate_symbol_exchange`；
    - `services/quotes_service.py`、`services/place_order_service.py`（含 `if "exchange" in data and data["exchange"] not in VALID_EXCHANGES:` 检查）、`place_smart_order_service.py`、`basket_order_service.py`、`margin_service.py`、`split_order_service.py`、`charges_service.py`；
    - `utils/api_analyzer.py` 及 `services/agent/tools/` 下 `market.py`、`orders.py`、`account.py` 等内置 Agent 工具。
  - `FNO_EXCHANGES`：用于期权链、OI 分析、策略/持仓分组等衍生品过滤逻辑（`services/` 多处引用，例如 `services/historify_service.py` 中 `from utils.constants import FNO_EXCHANGES as _CENTRAL_FNO_EXCHANGES`）。`data_schemas.py` 另有上面提到的 `F_AND_O_EXCHANGES` 列表，其 8 个成员与 `FNO_EXCHANGES` 集合完全相同，差别只在类型为 list 与适用 schema 不同。

**`VALID_BROKERS` 不是 `utils/constants.py` 里的硬编码常量，而是环境变量 `.env` 中的 `VALID_BROKERS`**（逗号分隔的券商名列表）：
- 权威读取与过滤函数：`utils/broker_keys.py` 的 `enabled_brokers()`：
  - 读 `os.getenv("VALID_BROKERS", "")` 按逗号 split、strip、转小写得到候选列表；
  - **双重过滤**：除环境变量名单外，还要求文件系统中真实存在 `broker/<broker>/api/auth_api.py`（即该券商目录有完整登录实现）。因此仅在 `VALID_BROKERS` 里写一个名字而没放 `broker/<b>/api/auth_api.py` 文件，不会出现在 `enabled_brokers()` 结果里；反之若把自建券商放进 `VALID_BROKERS` 且目录文件齐备，`enabled_brokers()` 即放行。
- 使用 `VALID_BROKERS` 的其他位置：
  - `blueprints/auth.py` 的 `start_broker_login()`：`if broker not in enabled_brokers():` 返回 HTTP 400（券商登录入口的硬白名单）；
  - `blueprints/admin.py`、`blueprints/broker_credentials.py`（经 `get_env_value("VALID_BROKERS")` 读当前配置写入 `.env`）与 `blueprints/react_app.py`（向前端暴露启用的券商列表）；
  - `utils/env_check.py`：启动环境检查中校验 `VALID_BROKERS` 配置。
- `BLUEPRINT /api/broker/list`（`blueprints/broker_config.py` 的 `list_brokers()`，带 `@check_signed_in`）返回的列表来自 `enabled_brokers()` 与 `utils/broker_setup_guide.py` 的 `guide(broker)` 合并；前端 `BrokerSelect` 据此渲染可选券商按钮。

#### 5.2.3 前端交易所白名单 / 硬编码常量（TypeScript）

前端大多数下拉框已经从「硬编码交易所数组」改为读取券商 `plugin.json` 的 `supported_exchanges`，但仍存在以下硬编码集合与回落值，合成自建交易所/券商时需一并注意：

1. `frontend/src/hooks/useSupportedExchanges.ts`：
   - `useSupportedExchanges()` 从 `useBrokerStore`（zustand store）读取 `capabilities`（登录后由 `/api/broker/capabilities` 填充，源自 `plugin.json` 的 `supported_exchanges` 与 `broker_type`）；
   - 回落常量 `const FALLBACK_EXCHANGES = ['NSE', 'BSE', 'NFO', 'BFO', 'CDS', 'MCX', 'CRYPTO']`（`capabilities` 尚未加载时使用）；
   - `const FNO_CODES = new Set(['NFO', 'BFO', 'MCX', 'CDS', 'BCD', 'NCO', 'NCDEX', 'CRYPTO'])`：与 `supported` 求交集得出 `fnoExchanges`；`toolsFnoExchanges` 再从其中排除 `['CDS', 'BCD', 'NCDEX']`（注释说明这些交易所工具页路由尚未实现 venue 特定流程），`strategyBuilderExchanges` 排除 `'CDS'`；
   - `INDEX_EXCHANGES` 集合（`NSE_INDEX`、`BSE_INDEX`、`MCX_INDEX`、`CDS_INDEX`、`GLOBAL_INDEX`）从 `tradingExchanges` 中剔除；
   - `UNDERLYINGS` 字典写死各 F&O 交易所默认标的（`NFO`/`BFO`/`MCX`/`CDS`/`CRYPTO`）。
2. `frontend/src/lib/flow/constants.ts`：`export const EXCHANGES`（14 项 `{ value, label }` 列表，值与后端 `VALID_EXCHANGES` 完全一致，包含 `NSE`、`NFO`、…、`CRYPTO`）；`frontend/src/lib/flow/marginPositions.ts` 内部 `const VALID_EXCHANGES = new Set<string>(EXCHANGES.map((e) => e.value))` 并据此校验 flow 腿（leg）的 `exchange`。
3. 局部页面/组件硬编码数组（非全局拦截，但限制该页面可选交易所）：
   - `frontend/src/components/books-a/PositionSettingsDialog.tsx`：`const EXCHANGES = ['NSE', 'BSE', 'NFO', 'BFO', 'MCX', 'NCO', 'CDS', 'BCD']`；
   - `frontend/src/pages/ChartTest.tsx`：`const EXCHANGES = ['NSE', 'NFO', 'BFO', 'BSE', 'MCX', 'CDS', 'NSE_INDEX', 'BSE_INDEX']`；
   - `frontend/src/pages/Scalping.tsx`：`const EXCHANGES: ScalpingExchange[] = ['NSE', 'BSE', 'NFO', 'BFO', 'MCX', 'CDS']`；
   - `frontend/src/lib/trading/openInterest.ts`：`const CASH_SEGMENTS = new Set(['NSE', 'BSE', 'NSE_INDEX', 'BSE_INDEX', 'MCX_INDEX', 'GLOBAL_INDEX'])`（决定哪些交易所按现货段处理 OI 计算）。
4. `plugin.json` 自身的 `supported_exchanges`：即使后端 schema 放开，`/api/broker/capabilities` 与 `useSupportedExchanges` 返回给前端下拉框的可选范围仍受券商插件 `plugin.json` 中声明的 `supported_exchanges` 限制。

### 5.3 `SUPPORTED_INTERVALS` 定义与合法值

定义于 `utils/constants.py`：

```python
SUPPORTED_INTERVALS = [
    "1s", "5s", "10s", "15s", "30s", "45s",
    "1m", "2m", "3m", "5m", "10m", "15m", "20m", "30m",
    "1h", "2h", "3h", "4h",
    "D", "W", "M", "Q", "Y",
]
```

- 消费处：
  - `restx_api/data_schemas.py` 的 `HistorySchema` 等：`interval` 字段 `validate.OneOf(SUPPORTED_INTERVALS)`，因此 HTTP 请求传不在列表里的 `interval`（例如 `"7m"` 或 `"1d"` 小写）会在 schema 层直接 400（`"1d"` 不是合法值，日线是 `"D"`）。
  - `services/intervals_service.py`：用 `SUPPORTED_INTERVALS` 过滤券商自己的 `timeframe_map`（券商插件 `api/data.py` 里定义的周期映射表），生成 `GET/POST /api/v1/intervals` 返回给前端的可选周期——即 `SUPPORTED_INTERVALS` 只是后端总白名单，某券商实际支持哪些周期还要看其 `timeframe_map` 与总白名单的交集。

### 5.4 合约表查询接口（`token_db` / `token_db_enhanced`）

模块分层：
- `database/token_db.py` 是兼容转发层（re-export），实际实现集中在 `database/token_db_enhanced.py`（带内存缓存层 `get_cache()`：先查内存 `valid_snapshot()` 缓存，未命中再查 SQLite/SQLAlchemy 数据库并回填缓存）。
- ORM 模型：`database/symbol.py` 中的 `class SymToken(Base)`，`__tablename__ = "symtoken"`，字段包括 `symbol`（OpenAlgo 标准合约名）、`brsymbol`（券商原始合约名）、`name`、`exchange`、`brexchange`、`token`（券商合约 token/代码）、`expiry`、`strike`、`lotsize`、`instrumenttype` 等（以及 `tick_size`、`contract_value` 等字段，以 `database/symbol.py` 的 `Column` 定义为准）。

主要查询函数（精确签名，定义于 `database/token_db_enhanced.py`，并经 `database/token_db.py` 导出）：

```python
def get_token(symbol: str, exchange: str) -> str | None:
def get_symbol(token: str, exchange: str) -> str | None:
def get_symbol_info(symbol: str, exchange: str) -> SymbolData | None:
def get_symbol_info_dbquery(symbol: str, exchange: str) -> SymbolData | None:
def search_symbols(query: str, exchange: str | None = None, limit: int = 10000) -> list[dict]:
```

- `get_token`：按 `(symbol, exchange)` 查 `token`（返回字符串 token 或 None），行情、历史、下单服务在调券商 API 前普遍用它把标准 symbol 翻译成券商 token。
- `get_symbol_info` / `get_symbol_info_dbquery`：返回 `SymbolData` 数据类实例（含 `token`、`lotsize`、`strike`、`expiry`、`instrumenttype` 等），前者走缓存优先、后者直查 SQL 表。
- `search_symbols`（`database/token_db_enhanced.py`）：带缓存的底层模糊搜索，返回字典列表。

HTTP 层实际调用的搜索服务（`services/search_service.py`）：

```python
def search_symbols(
    query: str, exchange: str = None, api_key: str = None
) -> tuple[bool, dict[str, Any], int]:
```
（参数默认值以源码为准：`exchange` 与 `api_key` 可缺省。）流程：先 `verify_api_key(api_key)` 验证 OpenAlgo API key（无效返回 403/401 错误元组）→ 再查缓存/底层搜索（缓存路径 `cache.search_symbols` 或回落 `database.symbol` 中的增强搜索查询）。`restx_api/search.py` 的 `Search.post` 与 `restx_api/symbol.py` 的 `Symbol.post` 分别调用这一组服务接口。

关于 `verify_token`：在 `database/` 合约查询模块中**不存在**名为 `verify_token` 的函数（合约存在性校验由 `services/history_service.py` 的 `validate_symbol_exchange(symbol: str, exchange: str)` 内部调 `get_token(symbol, exchange_upper)` 是否为 None 来完成；`verify_api_key` 才是验 API key 的函数）。合约存在性验证典型链为：`validate_symbol_exchange` 先检查 `exchange not in VALID_EXCHANGES` 返回 False，再 `get_token(symbol, exchange.upper())`，返回 None 时给出「合约不存在」错误（上层返回 HTTP 400）。

### 5.5 Historify 存储与 `/api/v1/history` 全调用链、OI 与缺数据行为

#### 5.5.1 Historify 定位、目录与数据库结构

Historify 在上游**不是** `broker/` 下的券商插件，而是 OpenAlgo 内置的「历史数据下载与本地 DuckDB 存储」子系统，由三部分组成：

1. **Web/REST 蓝图**：`blueprints/historify.py`，`historify_bp = Blueprint("historify_bp", __name__, url_prefix="/historify")`，提供 `/historify/api/...` 系列管理接口（watchlist 自选股管理 `/api/watchlist`、下载任务 `/api/download`、已下载数据浏览 `/api/data` 等），由登录 session 鉴权（`check_session_validity` 等），内部调用 `services/historify_service.py`。前端对应 React 的 Historify 页面。
2. **业务服务层**：`services/historify_service.py`。
   - 下载任务通过调 `services/history_service.py` 的 `get_history(...)` 从券商拉真实历史数据（调用时传 `symbol`、`exchange`、`interval`、`start_date`、`end_date`、`api_key`、`background=True`，不读本地库），拿到 `response["data"]` 后转 `pd.DataFrame`、规范化 `timestamp` 列（若列名为 `time` 则改名为 `timestamp`），然后调用 `database.historify_db.upsert_market_data(df, symbol, exchange, interval)` 写入 DuckDB。
   - 周期聚合支持：Historify 原生存储基准周期为 `1m` 与 `D`；下载其他周期或查询其他周期时由存储层聚合函数处理（见下）。
3. **存储层**：`database/historify_db.py`——直接使用 **DuckDB**（原生 SQL，非 SQLAlchemy ORM 模型类）：
   - 数据库文件路径由常量 `HISTORIFY_DB_PATH` 决定：`os.getenv("HISTORIFY_DATABASE_PATH", "db/historify.duckdb")`（相对后端工作目录的 `db/historify.duckdb`，可用环境变量改绝对路径）。注意它与 SQLAlchemy 主库（`data/openalgo.db`）是**两个独立文件**。
   - 主表 `market_data` 的列结构：
     - `symbol VARCHAR`、`exchange VARCHAR`、`interval VARCHAR`；
     - `timestamp BIGINT`（ epoch 秒整数时间戳）；
     - `open DOUBLE`、`high DOUBLE`、`low DOUBLE`、`close DOUBLE`；
     - `volume BIGINT`、`oi BIGINT DEFAULT 0`（持仓量列）；
     - `created_at`（入库时间戳）；
     - 主键约束 `(symbol, exchange, interval, timestamp)`。
   - 其他辅助表：`watchlist`（自选下载清单）、`data_catalog`（已下载数据目录元信息）、`download_jobs` 与 `job_items`（批量下载任务与条目状态）、`symbol_metadata`、`historify_schedules` 与 `historify_schedule_executions`（定时下载计划与执行记录）。

读写函数签名（`database/historify_db.py`）：

```python
def upsert_market_data(df: pd.DataFrame, symbol: str, exchange: str, interval: str) -> int:
def get_ohlcv(
    symbol: str,
    exchange: str,
    interval: str,
    start_timestamp: int | None = None,
    end_timestamp: int | None = None,
) -> pd.DataFrame:
```

- `upsert_market_data`：按主键插入或更新（upsert），docstring 注明 DataFrame 列为 `timestamp, open, high, low, close, volume, oi`（`oi` 为 optional 列）；SQL 写入 `oi` 列未提供/空值时按表默认 `0` 落库（DuckDB 层列默认值为 0，这一点与 service 层补零行为叠加，见 5.5.3）。
- `get_ohlcv`：查询 `market_data` 返回 `pd.DataFrame`。请求周期正好是基础存储周期（`1m`、`D` 等）时直接 `SELECT timestamp, open, high, low, close, volume, oi FROM market_data WHERE ...`；请求盘中派生周期时经 `_get_aggregated_ohlcv`（从 `1m` 数据聚合）取数；请求 `W`/`M`/`Q`/`Y` 时经 `_get_daily_aggregated_ohlcv`（从 `D` 数据聚合）。查询异常时捕获并记日志、返回空 DataFrame（不向外抛异常）。

#### 5.5.2 `/api/v1/history` 从请求到数据的完整函数调用链

1. **入口**：HTTP `POST /api/v1/history`（或带尾斜杠 `/api/v1/history/`）→ `restx_api/history.py` 中 `class History(Resource)` 的 `def post(self):`（带 `@limiter.limit(API_RATE_LIMIT)`）。
2. **Schema 校验与参数提取**：`restx_api/history.py` 中模块级 `history_schema = HistorySchema()`，`post(self)` 内执行 `history_data = history_schema.load(request.json)`，提取 `symbol`、`exchange`、`interval`、`start_date`、`end_date`、`source = history_data.get("source", "api")`、`api_key = history_data["apikey"]`。校验失败 `except ValidationError as err:` 返回 `make_response(jsonify({"status": "error", "message": err.messages}), 400)`；未知异常记日志后返回 500 `{"status": "error", "message": "An unexpected error occurred"}`。
3. **服务函数调用**：`post(self)` 以关键字参数调用 `services/history_service.py` 的 `get_history(symbol=..., exchange=..., interval=..., start_date=..., end_date=..., api_key=api_key, source=source)` 并用 `make_response(jsonify(response_data), status_code)` 原样透传状态码。`get_history` 完整签名：

```python
def get_history(
    symbol: str,
    exchange: str,
    interval: str,
    start_date: str,
    end_date: str,
    api_key: str | None = None,
    auth_token: str | None = None,
    feed_token: str | None = None,
    broker: str | None = None,
    source: str = "api",
    background: bool = False,
) -> tuple[bool, dict[str, Any], int]:
```

4. **分支 A：`source == "db"`（本地库路径）**：
   - `get_history` 开头先检查 `if not isinstance(source, str) or source not in {"api", "db"}: return False, {"status": "error", "message": "Source must be either 'api' or 'db'."}, 400`（在 schema 之外的 service 防御性校验）。
   - 当 `source == "db"` 时直接 `return get_history_from_db(symbol=symbol, exchange=exchange, interval=interval, start_date=start_date, end_date=end_date)`。
   - 内部函数签名：
     ```python
     def get_history_from_db(
         symbol: str, exchange: str, interval: str, start_date: str, end_date: str
     ) -> tuple[bool, dict[str, Any], int]:
     ```
   - 内部把 `start_date`/`end_date` 转为起止 epoch 时间戳，调 `database/historify_db.py` 的 `get_ohlcv(symbol, exchange, interval, start_timestamp=..., end_timestamp=...)` 查询 DuckDB `market_data`（含聚合周期转换与毫秒时间戳转换）。
   - **关键事实：`source="db"` 绝不自动回退到券商 API**。库里没数据（返回空 DataFrame）时返回 HTTP 404，错误消息提示 `"No data found ... Download data first using Historify."`（要求用户先用 Historify 下载数据）。这证明上游 `/api/v1/history` 没有「本地库查不到就自动去券商拉取并落库」的内置回退逻辑，`api` 与 `db` 是二选一显式分支。

5. **分支 B：`source == "api"`（默认，券商 API 路径）**：
   - 先执行 `_enforce_rate_limit()`（若 `background=True` 走后台优先级队列/参数）——`history_service.py` 模块内的本地历史请求限速锁（`_MIN_HISTORY_INTERVAL = 0.35` 秒最小间隔，约每秒最多 3 次券商历史请求，防打爆券商历史接口限频），排队超限抛 `BrokerBusyError` 被捕获后由 `broker_busy_result(e, ...)` 返回繁忙错误（HTTP 429 语义）。
   - 认证分支：
     - Case 1（HTTP 外部调用，`api_key` 提供且未直接传 `auth_token`+`broker`）：`get_auth_token_broker(api_key, include_feed_token=True)` 返回 `(AUTH_TOKEN, FEED_TOKEN, broker_name)`；`AUTH_TOKEN is None` 则返回 403 `{"status": "error", "message": "Invalid openalgo apikey"}`。
     - Case 2（OpenAlgo 内部模块直接调用，如 Historify 或内置服务）：已传 `auth_token and broker` 时直接用这组 token 和 broker。
     - Case 3：两者都没给全，返回 400 `"Either api_key or both auth_token and broker must be provided"`。
   - 进入券商取数函数（同文件）：
     ```python
     def get_history_with_auth(
         auth_token: str,
         feed_token: str | None,
         broker: str,
         symbol: str,
         exchange: str,
         interval: str,
         start_date: str,
         end_date: str,
     ) -> tuple[bool, dict[str, Any], int]:
     ```
     步骤：
     a. `validate_symbol_exchange(symbol, exchange)`：校验 `exchange` 在 `VALID_EXCHANGES` 中且 `get_token(symbol, exchange.upper())` 在合约表存在（不存在返回 400）；
     b. 通过 `import_broker_module(broker_name: str) -> Any | None`（`importlib.import_module(f"broker.{broker_name}.api.data")`，导入失败记日志返回 None，上层据此返回 HTTP 404 `"Broker-specific module not found"`）导入券商数据模块（自建的 `broker/<b>/api/data.py` 只要符合同一模块契约即被原样加载）；
     c. 实例化 `BrokerData`：源码通过 `hasattr(broker_module.BrokerData.__init__, "__code__")` 检查 `co_argcount`：若参数个数大于 2（除 `self` 与 `auth_token` 外还有第三个形参）实例化 `broker_module.BrokerData(auth_token, feed_token)`，否则实例化 `BrokerData(auth_token)`；
     d. 调 `data_handler.get_history(symbol, exchange, interval, start_date, end_date)` 取得 `pd.DataFrame` 并检查 `isinstance(df, pd.DataFrame)`（非 DataFrame 抛 `ValueError("Invalid data format returned from broker")` 进 500）。具体请求哪家 HTTP 接口、参数名与日期格式如何序列化由该券商 `data.py` 实现决定（注意从 `/api/v1/history` 进来的 `start_date`/`end_date` 是 `datetime.date` 对象，券商 `data.py` 需能处理，内部直接传字符串的调用方则传字符串）；
     e. 组装返回 `{"status": "success", "data": df.to_dict(orient="records")}`（HTTP 200）；券商抛异常被捕获记日志后返回 HTTP 500 错误 JSON。

#### 5.5.3 OI 字段返回与缺数据行为的精确代码事实

这一点与产品需求中「缺 `oi` 不补零」存在直接张力，必须如实记录上游原样行为：

- 在 `services/history_service.py` 的 `get_history_with_auth` 中，拿到券商返回的 DataFrame 后有如下兜底逻辑：
  ```python
  if "oi" not in df.columns:
      df["oi"] = 0
  ```
  即：**只要券商的 `get_history` 返回的 DataFrame 里没有 `oi` 这一列（哪怕现货股票本来就没有持仓量概念），上游 service 层会主动给整列补 `0`**，然后 `to_dict(orient="records")` 输出，导致每条 K 线 JSON 都带 `"oi": 0`（注释说明 F&O 数据原生通常带 OI，代码对缺列统一按 0 补齐）。
- 在 `get_history_from_db` 中同样存在 `if "oi" not in df.columns: df["oi"] = 0`，并固定按 `["timestamp", "open", "high", "low", "close", "volume", "oi"]` 列顺序输出记录。同时 `database/historify_db.py` 的 `market_data` 表本身定义 `oi BIGINT DEFAULT 0`，`upsert_market_data` 写库与 `get_ohlcv` 读库都带上 `oi` 列。
- **因此上游原生行为是：**
  1. 券商 `data.py` 返回的 DataFrame **包含 `oi` 列**且值非空 → 原样保留真实 `oi` 值返回（主连/普通合约是否有真实 OI，取决于券商 `get_history` 解析接口响应时是否把 `oi` 填进 DataFrame）；
  2. 券商返回的 DataFrame **缺少 `oi` 列**（或 Historify 下载落库时缺 `oi`）→ 上游在 service 层（以及 DuckDB 表默认值）**自动补 `0`**，调用方无法区分「真实持仓量为 0」与「数据源根本没提供持仓量」；
  3. 整个区间查无 K 线记录 → 券商 API 路径返回空列表或券商原始空结果（由 `BrokerData.get_history` 行为决定），本地 `source="db"` 路径明确返回 404 要求先用 Historify 下载；`/api/v1/history` 本身返回的是纯历史 K 线 records（每条含 `oi` 字段），**不在 history 响应里附带 `oi_source` 或「估算/缺失」标记**。
- 若定制要求「缺 `oi` 不补零、不伪造字段」，改动层不在 `openalgo` 原料本体之外另建私有接口，而应在合成阶段针对 `services/history_service.py` 的上述 `if "oi" not in df.columns:` 补零行及 `database/historify_db.py` 的写入默认值处理（具体归类与合成改点由合成方案决定）；同时自建券商（如种子侧的 `cngm`）要在其 `broker/<b>/api/data.py` 的 `get_history` 返回 DataFrame 中直接产出真实 `oi` 列，才能从源头避免落入补零分支。

## 6. OpenBitFun 原生 MiniApp window.app / worker.js / srcdoc / 外链与窗口能力及 OAuth 交接契约

路径基准约定：下文未加前缀的 `src/...` 路径相对 OpenBitFun 原料树根 `E:/lvpa-baselines/openbitfun`（基线 `main` commit `3dab058366d460e6ec142852211cc2a9bebefc6f`）；`blueprints/...`、`utils/...`、`restx_api/...`、`database/...`、`frontend/...`、`app.py`、`csp.py`、`cors.py` 相对 OpenAlgo 原料树根 `E:/lvpa-baselines/openalgo`；`crates/seams/...`、`scripts/...` 相对种子根 `E:/openlvpa`（参考 commit `d06cf20e5c23ae185fba437a6eb609e80e793fcc`）。所有定位均精确到文件与函数/方法/接口字段，不依赖行号。

### 6.1 `window.app` RPC 桥：注入位置、消息协议与完整方法清单

**注入与编译入口**
- 桥脚本由 `src/crates/contracts/product-domains/src/miniapp/bridge_builder.rs` 的 `pub fn build_bridge_script(app_id: &str, app_data_dir: &str, workspace_dir: &str, appearance_mode: &str, platform: &str) -> String` 生成，在宿主侧拼成内联 `<script>`，不是外部网络脚本。
- `src/crates/contracts/product-domains/src/miniapp/compiler.rs` 的 `compile` / `compile_internal` / `compile_with_request` 将该 `<script>`、CSP `<meta>`、滚动边界脚本与 import map 插入 HTML `<head>`，把 `ui.js` 以 `<script type="module">` 插到 `</body>` 前。`worker.js` 不编进页面 HTML。

**底层通信协议**
- `_rpc(method, params): Promise`：生成自增请求 `id`，执行 `window.parent.postMessage({ jsonrpc: '2.0', id, method, params }, '*')`；桥在 `window` 上监听 `message` 事件按 `id` 配对，`msg.error` 触发 reject，`msg.result` 触发 resolve。
- `_call(method, params): Promise`：等价于 `_rpc('worker.call', { method, params: params || {} })`。即 `app.call(m, p)` 走的是名为 `worker.call` 的宿主 RPC，再由宿主决定转交 JS worker 进程池还是 Rust 宿主原语。
- 桥脚本**不包装**页面的 `window.fetch` 或 `XMLHttpRequest`，也没有 Service Worker 注册逻辑。

**`window.app` 暴露的字段与方法**
顶层不存在 `app.invoke`、`app.rpc`、`app.fetch`、`app.http`、`app.request`、`app.worker` 方法。完整顶层结构如下（均来自 `build_bridge_script`）：

| 类别 | 精确签名 / 字段 | 底层通道与说明 |
|:--|:--|:--|
| 只读属性 | `appId`、`appDataDir`、`workspaceDir`、`platform`、`mode`（固定 `'hosted'`） | 注入时字面写入 |
| getter | `appearanceMode`、`locale` | 读取宿主同步的最新外观与语言 |
| 通用调用 | `call(method, params): Promise<any>` | `_call(method, params)` → `worker.call` RPC；worker 自定义方法经 `module.exports[method](params)` 执行 |
| 文件 `fs` | `readFile(p, opts)`、`writeFile(p, data, opts)`、`readdir(p, opts)`、`stat(p)`、`mkdir(p, opts)`、`rm(p, opts)`、`copyFile(s, d)`、`rename(o, n)`、`appendFile(p, data)` | 全部 `_call('fs.<name>', ...)` |
| 命令 `shell` | `shell.exec(cmd, opts)` | `_call('shell.exec', ...)`；`cmd` 为数组时参数 `{ args: cmd, ...opts }`，为字符串时 `{ command: cmd, ...opts }` |
| 网络 `net` | `net.fetch(url, opts)` | `_call('net.fetch', { url: typeof url === 'string' ? url : (url && url.url), ...(opts||{}) })`（支持传字符串 URL 或 `{ url }` 对象） |
| 系统信息 | `os.info()` | `_call('os.info', {})` |
| 系统 `system` | `openExternal(url): Promise<null>`、`revealInFolder(path)`、`saveFile(opts)` | 分别 `_rpc('system.openExternal', { url })`、`_rpc('system.revealInFolder', { path })`、`_rpc('system.saveFile', opts || {})`（走 `_rpc` 而非 `_call`，不进 worker） |
| 存储 `storage` | `storage.get(key)`、`storage.set(key, value)` | `_call('storage.get', { key })` / `_call('storage.set', { key, value })` |
| 对话框 `dialog` | `dialog.open(opts)`、`dialog.save(opts)`、`dialog.message(opts)` | `_rpc('dialog.*', opts || {})` |
| 剪贴板与通知 | `clipboard.writeText(text)`、`clipboard.readText()`、`notifications.system(title, body)` | 通知为 `_rpc('notifications.system', { title, body })`，需 `permissions.notifications.system` |
| 生命周期与事件 | `onActivate(fn)`、`onDeactivate(fn)`、`onAppearanceChange(fn)`、`onLocaleChange(fn)`、`on(event, fn)`、`off(event, fn)`、`t(table, fallback)` | `onActivate` 等注册进 `app._lifecycleHandlers`；`t` 按当前 locale 从多语表取值（回退顺序含中文变体到 `zh-CN`、再 `en-US`、再首值、再 `fallback`） |
| 其余业务命名空间 | `ai.*`、`agent.*`、`deck.renderPage(opts)`、`chat.*`、`chrome.onAction/offAction` | 通过宿主 `ai.*`、`agent.*`、`chat.*` 等 RPC 路由（见 `src/apps/desktop/src/miniapp_desktop/sdk.rs` 的 `call` 分发分支） |

**worker 主动推事件到页面**
- worker 进程内调用 `global.rpcEmit(eventName, data)`，`src/apps/desktop/resources/worker_host.js` 将其写入协议通道；宿主接收后包装成 Shell 事件 `"worker:event"`（载荷 `{ event: eventName, data }`），前端 `SpaceFrameSession` 收到后投递回页面并派发桥约定的 `openbitfun:event` 消息。
- 桥脚本收到 `event === 'worker:event'` 且 `payload.event` 非空时：调用 `app._eventHandlers['worker:' + payload.event]`（入参 `payload.data`），并调用通配订阅 `app._eventHandlers['worker:*']`（入参 `(payload.event, payload.data)`）。因此页面订阅 worker 事件的固定写法是 `app.on('worker:<eventName>', fn)`（种子即 `app.on('worker:stream', ...)`）。

**页面 CSP 生成**
- `src/crates/contracts/product-domains/src/miniapp/bridge_builder.rs` 的 `pub fn build_csp_content(permissions: &MiniAppPermissions) -> String` 生成：
  `default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; connect-src 'self' <connect_src>; img-src 'self' data: blob: https:; font-src 'self' data: https:; object-src 'none'; base-uri 'self';`
- `connect_src` 取 `permissions.net.allow`：`net.allow` 为空时为 `'self'`；含 `"*"` 时为 `'self' *`；否则为 `'self' https://esm.sh ` 加上各 allow 项字符串（仅转义 HTML 特殊字符后原样空格拼接，不解析成规范源）。所以种子 `meta.json` 的 `"http://127.0.0.1:*"` 会被原样拼进 `connect-src`；而 `app.call(...)` 与 `system.openExternal` 走 `postMessage` 桥，不受页面 `connect-src` 限制。

### 6.2 `worker.js` 运行时、导出契约、网络 API 与 Cookie 机制

**调用链路与方法路由**
1. 页面 `app.call(m, p)` → 桥 `_rpc('worker.call', { method: m, params: p })`。
2. 宿主前端 `src/nsh-ui/src/spaceFrame.ts` 的 `SpaceFrameSession.receive` 收到后，经 `deps.invoke("rpc", { method, params, instanceId, viewId, nonce })` 调 Tauri command `miniapp_inline`（`src/apps/desktop/src/miniapp_desktop/inline.rs`：`pub(crate) async fn miniapp_inline(app: HostHandle, request: MiniAppInlineRequest) -> Result<Value, String>`，`MiniAppInlineRequest { method: String, params: Value }`；`invoke` 支持路由到远端设备，见 `src/nsh-ui/src/spaceViewStore.ts` 中 `invokeCommand("miniapp_inline", { method, params }, route(deviceId))`）。
3. `miniapp_inline` 支持 `"open"` 及 `INLINE_METHODS = ["poll", "rpc", "ready", "heartbeat", "close", "permissions", "agentClaim", "agentResponse"]`（另有 `WINDOW_ONLY_METHODS = ["chatSnapshot", "tab"]`）。其中 `"rpc"` 在 `src/apps/desktop/src/miniapp_desktop/mod.rs` 转交 `src/apps/desktop/src/miniapp_desktop/sdk.rs` 的 `pub(crate) async fn call(app: &HostHandle, instance: &MiniAppInstance, view_id: &str, method: String, params: Value) -> Result<Value, String>`。
4. `sdk.rs` 的 `"worker.call"` 分支按权限分流：
   - 若 `miniapp.permissions.node.enabled == false` 或 `strict`（market 严格模式）：`storage.get` / `storage.set` 直接调存储接口；其余调 `miniapp_api::miniapp_host_call`（`src/apps/desktop/src/api/miniapp_api.rs`），它只支持 `is_host_primitive(method)`（`src/crates/contracts/product-domains/src/miniapp/host_routing.rs`：仅 `fs` / `shell` / `os` / `net` 命名空间）并由 Rust `dispatch_host` 执行，自定义方法名（如 `http`）在此模式下没有宿主原语承接。
   - 若 `permissions.node.enabled != false` 且非 `strict`：**所有** `worker.call`（含 `app.net.fetch` 与自定义方法）一律调 `miniapp_api::miniapp_worker_call` → `pool.call(&app_id, &worker_revision, &policy_json, app.permissions.node.as_ref(), &request.method, request.params)`，进入 JS worker 进程池执行。worker 单次调用超时由 `permissions.node.timeout_ms` 决定（宿主默认 30 秒；种子 OpenAlgo `crates/seams/edge/assets/openalgo/meta.json` 设 `node.enabled: true`、`timeout_ms: 320000`）。因此 OpenAlgo MiniApp 必须保持 `node.enabled: true`，其 `http` 自定义方法与 `app.net.fetch` 都在同一 worker 进程内执行。

**worker 进程、目录与入口函数签名**
- `JsWorkerPool`（`src/apps/desktop/src/miniapp_desktop/worker_pool.rs`）按 `app_id` 复用或拉起 worker；`JsWorker::spawn`（同目录 `worker.rs`）以 `<miniapps_dir>/<app_id>` 为 `app_dir` 与工作目录（Windows 默认 `%APPDATA%\openbitfun\data\miniapps\openalgo`），启动参数为 `create_tokio_command(runtime.path).arg(worker_host_path).arg(policy_json).current_dir(app_dir)`，stdin/stdout/stderr 均 piped，`kill_on_drop(true)`。
- 协议载体（`src/apps/desktop/resources/worker_host.js`）：宿主向子进程 **stdin** 逐行写 JSON `{ id, method, params }`；子进程向 **stderr** 逐行写回 `{ id, result }`、错误 `{ id, error: { code: -32603, message } }`、事件 `{ event, data }` 以及 `{ hostRequest: "storage", ... }` 存储请求（由宿主进程代为读写 `<app_dir>/storage.json`）。stdout 留给用户 `console.log`，不用于协议回包，避免日志污染 JSON-RPC 流。
- 脚本加载：`worker_host.js` 启动时执行 `require(path.join(appDir, 'source', 'worker.js'))` 得到 `userHandlers`。因此释放目录结构是 `<app_dir>/source/worker.js`（页面资产 `index.html`/`ui.js`/`style.css` 同处 `source/` 下，`meta.json` 在 `<app_dir>` 根）。种子 `worker.js` 内 `ROOT_DIR = path.resolve(__dirname, '..')` 解析到的正是 `<app_dir>`，后端运行目录 `<app_dir>/app`、Python 解释器 `<app_dir>/python/python.exe` 和 `<app_dir>/openalgo-runtime.json` 均挂在该 `ROOT_DIR` 下。
- **导出入口契约**：`worker_host.js` 的 `dispatch(method, params)` 先查 `userHandlers[method]`（即 `module.exports` 上与方法名同名的具名导出属性），执行 `await userHandlers[method](params || {})`；未命中才查内置 `fs` / `shell` / `os` / `net` / `storage` 分支，再未命中抛 `Unknown method: <method>`。
  - 宿主**没有** `onRequest` / `fetch` / `handleRequest` 这类固定导出函数名约定，也不要求导出 HTTP 风格默认处理器；自定义方法名直接就是 `app.call` 的第一个参数。
  - 自定义方法入参是单个 `params` 对象（缺省 `{}`），返回值只需**可 JSON 序列化**，宿主不做 HTTP 结构包装、原样放进 JSON-RPC `result` 回传页面。方法抛异常时回 `{ code: -32603, message }`，页面端 `app.call` 的 Promise reject。
  - 若自定义导出名与内置 `fs.*` 等同名（如 `readFile` 属于 `fs` 命名空间下的子方法名 `readFile`，注意内置匹配逻辑基于 `method.split` 的命名空间分支，非顶级同名则不冲突），应以 `ns` 与 `name` 的实际匹配段为准，避免无意覆盖内置原语。
- 返回值格式（区分内置约定与自定义约定）：
  - 内置 `net.fetch`（无论 Rust 还是 `worker_host.js` 版）返回 `{ status: number, headers: Record<string, string>, body: string }`（无 base64 字段，无 cookie jar）。
  - 自定义 `http` 方法的 `{ status, headers, body, bodyBase64 }` 以及流式 `{ status, headers, stream: true, streamId }` 是种子 `worker.js` 与种子页面端共同约定的私有格式，由 `scripts/openalgo-miniapp-entry.tsx` 解码后自行 `new Response(bytes, { status, headers })`，宿主本身不解释这些字段。

**worker 内的网络能力与两条 `net.fetch` 的关键差异**
- worker 是完整的 Node/Bun 子进程，可直接使用原生 `fetch`、`WebSocket`、`require('fs')`、`require('path')`、`require('child_process')` 等。种子 `worker.js` 的 `rawFetch(port, method, rawPath, headers, body, params, onRes)` 直接用全局 `fetch('http://127.0.0.1:' + port + rawPath, ...)` 访问本机后端，**不经过**任何 allowlist 或私网 IP 检查；`ensureBackend` 直接用 `child_process` 启动 `openalgo_start.py`（Windows 下带 `windowsHide: true`）。
- 原生桥 `app.net.fetch`（即 `_call('net.fetch', ...)`）在 `node.enabled: true` 下进入 `src/apps/desktop/resources/worker_host.js` 的内置 `net.fetch` 分支：校验 `url.hostname` 是否满足 `allow.includes('*') || allow.some(d => host === d || host.endsWith('.' + d))`（`allow` 取自 `policy.net.allow` 原样字符串），再调 `globalThis.fetch(params.url, { method: params.method || 'GET', headers: params.headers, body: params.body })` 并 `await res.text()`，返回 `{ status: res.status, headers, body }`。
  - 这里 `url.hostname` 不含 scheme 与端口，而种子 `meta.json` 的 allow 项写的是完整串 `"http://127.0.0.1:*"`，二者做字符串相等或后缀比较必然失败，因此 **`app.net.fetch('http://127.0.0.1:<port>/...')` 在 OpenAlgo 配置下会直接抛 `Domain not in allowlist`**。OpenAlgo 能访问本机后端完全依靠自定义方法 `http` 内部的直接 `fetch`。
- 在 `node.enabled: false` 或 `strict` 模式下，`app.net.fetch` 走 Rust `src/crates/services/services-integrations/src/miniapp/host_dispatch.rs` 的 `async fn dispatch_net(...)`：
  - 参数 `{ url, method = "GET", headers, body }`；拒收 `Host`、`Content-Length`、`Transfer-Encoding` 请求头（报受宿主控制错误）。
  - allowlist 由 `src/crates/contracts/product-domains/src/miniapp/host_routing.rs` 的 `pub fn host_allowed_by_allowlist(allowlist: &[String], host: &str) -> bool` 匹配，规则为 `allowed == "*" || host == allowed || host.ends_with(&format!(".{}", allowed))`；传入的 `host` 来自 `url.host_str()`（不含端口），故同样无法匹配 `"http://127.0.0.1:*"`。
  - `validate_network_target` 仅允许 http/https、禁止 URL 内嵌账密；`resolve_public_address`（经 `is_private_network_address`）拒绝 loopback 与私网 IP（`127.0.0.0/8`、`localhost` 解析结果、RFC1918 地址、链路本地与 IPv6 loopback），手动跟随重定向最多 5 跳（`reqwest::redirect::Policy::none()`），跨 host 跳转剥离 `Authorization`、`Cookie`、`Proxy-Authorization`。
  - 返回 `{ status, headers, body: String::from_utf8_lossy(&bytes) }`，无 cookie jar（不自动回送上一响应的 `Set-Cookie`）。

**cookie 支持结论**
- OpenBitFun 原生层（Rust `dispatch_net` 与 `worker_host.js` 内置 `net.fetch`）**不维护 cookie jar**，也没有跨请求共享的浏览器 Cookie 存储；调用方若显式在 `params.headers` 传 `Cookie` 或 `Authorization`，内置 `net.fetch` 会按参数透传（Rust 版跨 host 重定向时会剥离），但响应里的 `Set-Cookie` 只会作为普通 header 字符串出现在返回值里，后续请求不会自动携带。
- 种子 `crates/seams/edge/assets/openalgo/worker.js` **在 worker 进程内存中自建了 cookie jar**：模块级 `const cookies = new Map()`，由 `storeCookies(res)` 通过 `res.headers.getSetCookie()`（回退读 `set-cookie` 单值）解析 `name=value` 写入 Map（仅处理值为空或 `max-age=0` 时删除，忽略 Domain/Path/SameSite/Secure 属性），`jarHeader()` 拼成 `k=v; k2=v2` 字符串。
- `sendNative(method, rawPath, body, baseHeaders = {}, params = {}, csrfRetried = false, deadlineAt = 0)` 的 `makeHeaders` 会从入参 `baseHeaders` 中剔除 `cookie` 与 `x-csrftoken`，强制设置 `headers.Cookie = jarHeader()`（`cookies` 非空时）；非 GET/HEAD/OPTIONS 方法自动调 `csrf(port)`（请求 `/auth/csrf-token`）获取 token 并设置 `X-CSRFToken`（按 `jarHeader()` 缓存于 `csrfCache`；遇 HTTP 403 或 HTTP 400 且响应体含 `csrf` 时清缓存重试一次）。
- `http(params)` 的入参过滤函数 `parseJsonHeaders(headersObj)` 会剔除 `host`、`connection`、`content-length`、`transfer-encoding`、`origin`、`referer`、`cookie`；`authorization` **不在**剔除列表内，可被透传。由于 `cookie` 被剔且 `sendNative` 强制覆盖，外部页面不能靠传 `Cookie` 请求头替换 worker 的 session cookie。
- 该 cookie jar 的生命周期等于 worker 进程生命周期：worker 池复用期间跨 MiniApp 页面重载保留；worker 停止或进程退出即丢失（不写入磁盘，也不与系统浏览器共享）。

### 6.3 `srcdoc` 加载、虚拟 origin、请求转发与直接访问后端的差异

**页面容器与 `srcdoc` 生成位置**
- 宿主挂载组件为 `src/nsh-ui/src/ui/miniAppFrame.tsx` 的 `MiniAppFrame`，使用 NSH 的 `<WebView>` 组件，而不是直接裸写 `<iframe srcdoc>`。
- **原生桌面路径**：`webHostContext()` 返回 `null`（客户端 `platform.os !== "web"`），渲染 `<WebView html={boot().html} baseUrl={boot().baseUrl} incognito injectedJavaScriptBeforeContentLoaded={SPACE_FRAME_SHIM} onMessage={e => void props.session.receive(e.data)} ... />`。
  - `html` 是 `SpaceFrameSession.open()` 调 `miniapp_inline` `"open"`（`inline.rs` `open()`）拿到的 `app.compiled_html`（返回时剔除 `source` 与 `ai_context` 字段）。
  - `baseUrl` 由 `src/nsh-ui/src/spaceFrame.ts` 的 `export function spaceDocumentBaseUrl(os: string, html: string): string | undefined` 给出：仅当 `os === "windows"` 且 `html.length * 2 >= 2 * 1024 * 1024`（规避 Windows WebView2 `NavigateToString` 的 2 MiB UTF-16 上限）时返回 `https://miniapp-<nonce>.invalid/`，其余情况返回 `undefined`。`incognito` 属性使 WebView 使用隐私会话，cookie 存储与系统浏览器隔离。
- **Web 远控路径**：`webHostContext()` 在客户端 `platform.os === "web"` 且宿主窗口 `location.origin` 匹配 `^https?://[^/\s]+$`、pathname 不以 `/app/` 开头时生效，渲染 `WebHostedMiniAppFrame`：外层 `<WebView src={`${props.hostOrigin}/obp/miniapp-frame.html#${encodeURIComponent(channelId)}`} incognito ... />`。
  - `/obp/miniapp-frame.html` 由 `src/crates/adapters/obp/src/server/http.rs` 的 `miniapp_frame_html` 提供，响应头写入 `Content-Security-Policy: MINIAPP_FRAME_CSP`、`X-Frame-Options: SAMEORIGIN`、`Cache-Control: no-store`。该文件注释说明 NSH 将此外层页渲染在**无 `allow-same-origin` 的 sandboxed opaque-origin iframe** 中。
  - `MINIAPP_FRAME_HTML` 内层包含 `<iframe id="app"></iframe>`（标签自身未写 `sandbox` 属性），收到 `{ __obfSpaceHost, type: "render", html, shim }` 消息后执行 `app.srcdoc = injectBeforeHead(d.html, prefix)`。`prefix` 由三段内联脚本组成：`preShim`（创建 `MessageChannel`，定义 `window.nsh.postMessage` 向 parent frame 转发 `{ __obfSpaceInner, seq, data }`，并定义 `window.__obfSpaceInnerReady` 传递 `port2`）、`SPACE_FRAME_SHIM`、`postShim`（触发握手）。此后页面与宿主之间的消息经外层窗口 `message` 中转，再调 `props.session.receive(msg.data)`。
  - `src/nsh-ui/src/spaceFrame.ts` 的 `SPACE_FRAME_SHIM` 在桌面端负责：重写 `window.parent` getter（平时返回 `window` 自身，握手瞬间短暂返回真实 parent），使桥内 `window.parent.postMessage` 能在本窗口触发 `message`；重写 `window.postMessage`，将 `jsonrpc: '2.0'`、`openbitfun/` 方法前缀或 `openbitfun:` 类型前缀的消息转给 `window.nsh.postMessage(JSON.stringify(data))` 发去宿主；并提供 `window.__obfSpaceDeliver(data)` 以 `MessageEvent('message', { data, source: window })` 形式把宿主回包重新派发回本窗口的 `message` 监听器，完成 `_rpc` 的 Promise resolve。在 Web 远控中 `preShim` 已提前定义了面向外层 frame 的 `window.nsh.postMessage`，与外层 `deliver` 消息配合闭环。

**虚拟 origin 与相对路径请求的真实去向**
- 原生桥**不拦截、不重定向**页面里的相对路径 `fetch('/api/v1/...')`。未包装的原生 `fetch` 行为取决于文档 URL 与 CSP：
  - 桌面未设 `baseUrl` 时文档为内存 HTML / `srcdoc` 语义，URL 为 `about:srcdoc`、origin 为 opaque（`"null"`）；以它为基准解析相对路径 `/api/v1/...` 得不到可路由的 http(s) 后端地址（解析结果落在 `about:` 或无效基址上），请求直接失败。桌面超 2 MiB 给了 `baseUrl`（`https://miniapp-<nonce>.invalid/`）时，相对路径会解析到不存在的 `.invalid` 域名，DNS 解析失败。
  - 即使显式写绝对地址 `fetch('http://127.0.0.1:<port>/api/v1/...')`，页面还受 CSP 与 CORS 双重约束：编译 CSP `connect-src` 只在 `net.allow` 原样字符串恰好构成合法源表达式时放行该端口；而在远控 `WebHostedMiniAppFrame` 下，内层 `srcdoc` 文档继承外层文档 CSP，外层 `MINIAPP_FRAME_CSP` 为 `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data: https:; style-src 'unsafe-inline' blob: data: https:; img-src 'self' blob: data: https:; font-src 'self' data: https:; connect-src 'self' blob: data: https:; media-src blob: data: https:; worker-src blob:; frame-src blob: data:; object-src 'none'; base-uri 'self' blob: data:; form-action 'none'; frame-ancestors 'self'`——其 `connect-src` **不含 `http:`**，`form-action` 为 `'none'`，`frame-src` 仅允许 `blob:` 和 `data:`。
- 种子 OpenAlgo MiniApp 为什么能正常请求后端（`scripts/openalgo-miniapp-entry.tsx`）：
  - 页面侧自行包装 `w.fetch`、`w.XMLHttpRequest`（`BridgeXHR`）、`w.EventSource`、`w.WebSocket`（`BridgeWebSocket`）和 `w.open`，这是种子前端自己写的适配层，不是 OpenBitFun 原生桥提供的功能。
  - `useBridge(u, raw)` 的判定（`BASE = 'http://127.0.0.1/'` 作解析基准）：非 `blob:`/`data:`/`ws:`/`wss:`，且满足 `u.protocol === 'about:'`、或 `raw` 以单 `/` 开头（非 `//`）、或 `isLoopback(u.hostname)`（`127.0.0.1` / `localhost` / `[::1]`）。命中后由 `toPath` 取 `pathname + search`（`about:` 特判提取路径段），调用 `w.app.call('http', { method, path, headers, body 或 bodyBase64, stream, timeoutMs? })` 交给 worker 的 `http` 方法。
  - worker 请求完成后，页面侧用 `r.bodyBase64` 解码（或 `new TextEncoder().encode(r.body || '')`）组装 `new Response(bytes, { status: r.status || 200, headers: cleanHeaders(r.headers) })`；若 `r.stream === true`，则用 `ReadableStream` 读取 `app.on('worker:stream', ...)` 收到的 `{ id, dataBase64, done, error }` 分片。未命中 `useBridge` 的外部 https 请求走原始 `_origFetch`（此时受 `connect-src` 约束）。
  - 页面路由跳转：OpenAlgo 原料 `frontend/src/App.tsx` 原本使用 `BrowserRouter`；种子 `scripts/openalgo-miniapp.mjs` 的 Vite 插件 `openAlgoRouterPlugin` 把 `App.tsx` 改写为 `<MemoryRouter><OpenAlgoNavBridge /></MemoryRouter>`，并用 `locationRewrites` 表把 `BrokerSelect.tsx` 等文件中的 `window.location.href = ...` 改写为 `globalThis.__openalgoNavigate(...)`。`__openalgoNavigate` 内部对内部页面调 react-router 的 `useNavigate()`（`nav(...)`），对非内部 URL 调 `openExternal`，从而避免在 `srcdoc` 文档上做真实地址栏跳转。

**普通表单提交 / `window.location` 直接跳到 `http://127.0.0.1:<port>/...` 的后果**
- 桌面原生 WebView：顶层 `window.location` 赋值会把整个 MiniApp WebView 从 `compiled_html` 导航到后端 URL。即使加载成功，显示的也是后端直出的原生页面，**不再注入 `build_bridge_script`（无 `window.app`）、脱离 `SpaceFrameSession` 与内存路由环境**；且该页面使用的是 `incognito` WebView 自身的 cookie 存储，与 worker 进程里的 cookie jar 互不通用。若再跳往外部券商 OAuth，整个 MiniApp 标签内容会被外部网站替换，不会自动返回。
- 内嵌 iframe 或远控子框架加载后端页面：OpenAlgo 默认拒绝被跨源 iframe 嵌入——`csp.py` 的 `get_security_headers()` 默认写入 `X-Frame-Options: DENY`，`apply_csp_middleware` 注入 CSP（`CSP_FRAME_ANCESTORS` 默认 `'self'`，即 `frame-ancestors 'self'`）。在远控 srcdoc 中，子框架跳转到 `http://127.0.0.1:<port>` 或外部 OAuth `https://...` 还会先被外层 `MINIAPP_FRAME_CSP` 的 `frame-src blob: data:` 拦截；普通 `<form>` 提交则被 `form-action 'none'` 直接禁止。

**直接页面请求/导航后端 vs 经 worker 代理（种子 `http`）对比**

| 维度 | 页面直接请求 / 导航到后端 | 经 `app.call('http')` 由 worker 代理 |
|:--|:--|:--|
| 网络发起者与 CSP/CORS | 页面浏览器环境发起；受 `connect-src`、`MINIAPP_FRAME_CSP`、跨源 CORS 约束。OpenAlgo `cors.py` 默认 `CORS_ENABLED` 为关闭（`origins` 为空），对 opaque origin（`Origin: null`）的跨源 fetch 不放行 | 后端所在宿主机的 worker 进程内 Node/Bun `fetch` 发起（`http://127.0.0.1:<port>`），不经浏览器 CORS，也不受页面 `connect-src` 约束；仅受 worker `permissions.node.timeout_ms` 与 `worker.js` 自身 `timeoutMs` 限制 |
| `Set-Cookie` 与 session 存储 | 浏览器尝试按 `app.py` 设置存储（`SESSION_COOKIE_HTTPONLY=True`、`SESSION_COOKIE_SAMESITE="Lax"`、`SESSION_COOKIE_SECURE` 随 `HOST_SERVER` 是否 `https://` 而定）；存在 `incognito` 隔离、opaque origin 第三方 cookie 限制，且种不到 worker 的 jar 里 | `rawFetch` 先 `storeCookies(res)` 收入 worker 的 `cookies` Map，再从下发响应头里**剔除 `set-cookie`**（连同 `content-encoding`、`content-length`、`transfer-encoding`、`connection`），因此页面的 cookie 罐收不到后端 session，session 只活在 worker 进程内 |
| 后续请求 `Cookie` 与 CSRF | 浏览器按自身 cookie 策略自动携带或拒绝携带 | `sendNative` 强制带 worker jar 的 `Cookie` 头，非安全方法自动带 `X-CSRFToken` 并支持一次失效重试 |
| `Origin` / `Referer` | 跨源 fetch 自动带 `Origin: null`（或 `baseUrl` 源）；`http.rs` 外层响应带 `Referrer-Policy: no-referrer` | `parseJsonHeaders` 剥掉 `origin` 与 `referer`，后端收到无浏览器 `Origin`/`Referer` 的服务端式请求 |
| 重定向 `Location` | 浏览器 `fetch` 默认自动跟随（或页面导航直接跳转），跨源 OAuth 跳转在 CORS/帧策略下失败或脱离 MiniApp | `rawFetch` 用 `redirect: 'manual'`；`sendNative` 只对同源（`http://127.0.0.1:<port>`）的 301/302/303/307/308 最多跟随 3 跳重定向（`hop < 4` 循环最多发 4 次请求，超限返回 508 `Too many redirects`）（301/302 非 GET/HEAD 与 303 非 HEAD 转为 GET 并删 `content-type`/`content-length`）；跨源 `Location`（如券商授权 URL）**原样返回 `status` 与 `location` 响应头给页面**，由页面逻辑决定是否 `system.openExternal` |
| 响应头保留与 `X-Frame-Options`/CSP | 浏览器强制解释响应头中的 `X-Frame-Options`、`Content-Security-Policy`、MIME 与下载行为 | `rawFetch` 除上述 5 个 hop-by-hop/编码头外**其余响应头原样保留**（含 `x-openalgo-final-path` 标记最终路径）；因为结果是以 `new Response` 交还给页面 `fetch` 调用方，后端 `X-Frame-Options` 不会触发浏览器嵌帧拦截，后端 HTML 的 `<meta>` CSP 也不会自动执行——除非页面自行把 HTML 注入 iframe/srcdoc 渲染（那样 iframe 内脚本与 CSP 按新上下文规则生效） |

### 6.4 `system.openExternal` 与原生窗口/WebView 能力

**`system.openExternal` 精确签名与执行链**
- 桥定义（`src/crates/contracts/product-domains/src/miniapp/bridge_builder.rs`）：`window.app.system.openExternal(url): Promise<null>`，实现为 `(url) => _rpc('system.openExternal', { url })`。
- 本地执行位置：它属于 `src/nsh-ui/src/spaceFrame.ts` 中 `LOCAL_METHODS = new Set(["system.openExternal", "clipboard.writeText", "system.saveFile"])`，注释明确「Methods this client performs itself once the device authorized them」。即：**RPC 调用先被客户端本端的 `SpaceFrameSession` 接管，不发给远端 worker 执行**。
- 权限与 scheme 校验步骤（`spaceFrame.ts` 与 `src/apps/desktop/src/miniapp_desktop/sdk.rs`）：
  1. `SpaceFrameSession` 先调 `this.call("rpc", { method: "authorizeLocal", params: { action: "system.openExternal" } })` 做权限授权。`sdk.rs` 的 `"authorizeLocal"` 分支判定 `"system.openExternal" => !strict || permissions.is_some_and(|p| p.open_external)`（`permissions` 为 `miniapp.permissions.host`）。非 market 严格模式直接放行；严格模式要求 `meta.json` 的 `permissions.host.open_external: true`（种子 OpenAlgo 已配置该项为 `true`）。不通过则抛错，页面 Promise reject。
  2. 授权后按视图模式校验 URL scheme：`isWindowMode()` 为真时允许正则 `/^(https?:\/\/|mailto:)/i`，否则（tab / 内嵌视图）只允许 `/^https?:\/\//i`。不匹配（例如相对路径 `/angel/callback`）或 `this.deps.openUrl` 不存在时抛 `This link cannot open here`。因此传 `http://127.0.0.1:<port>/...`（`http://`）在两种视图模式下均通过 scheme 检查。
  3. 通过后执行 `this.deps.openUrl(url)` 并 `reply(null)`。注意 `deps.openUrl` 是 fire-and-forget（`src/nsh-ui/src/spaceViewStore.ts` 与 `src/nsh-ui/src/miniAppWindows.tsx` 均注入为 `openUrl: url => void openUrl(url).catch(() => undefined)`），其内部异常被 `.catch(() => undefined)` 吞掉，所以 `await app.system.openExternal(url)` 成功 resolve `null` 只代表客户端接受了该打开请求，**不保证**外部浏览器进程最终成功打开。
- `openUrl` 来源与回退路径事实边界：`deps.openUrl` 调用的 `openUrl` 从 `"nsh"` 运行时包导入（`spaceViewStore.ts`：`import { ..., openUrl, ... } from "nsh"`）。该 `nsh` 运行时包本体不在本仓库 `src/` 源码树中（仓内源码及 workspace 包内未检出 `openUrl` 函数定义），故本契约能直接坐实的边界到 `SpaceFrameSession` 调用 `this.deps.openUrl(url)` 为止；可作为行为参照的事实是宿主自身的 OAuth 登录也走同一 `openUrl` 通道（`src/nsh-ui/src/controller/controllerStore.ts` 中宿主 GitHub OAuth 使用 `await openUrl(flow.authorizationUrl)` 并把授权 URL 交给外部浏览器，失败/未打开时检查返回结果的 `opened` 字段给出提示）。本地系统打开 URL 的宿主底层参照实现另见 `src/crates/services/services-core/src/system/local_actions.rs` 的 `LocalSystemProvider::open_url`（限定 `http://`、`https://`、`file://`、`mailto:` 交给系统默认程序，但该函数服务于 Agent 本地工具，不是 MiniApp 桥的直接调用点）。
- 非安全上下文与浏览器回退：原生 `SpaceFrameSession` 的 `system.openExternal` 分支**没有**内建的非安全上下文降级逻辑，失败只表现为 Promise reject。种子在 `scripts/openalgo-miniapp-entry.tsx` 的 `openExternalUrl(raw)` 自行做了回退：优先 `Promise.resolve(w.app.system.openExternal(raw))`，`.catch` 中调用原始 `window.open(raw, '_blank', 'noopener,noreferrer')`（保存于 `_origOpen`）；若 `w.app?.system?.openExternal` 不存在也走 `_origOpen`。种子还在 document 捕获阶段拦截 `<a href>` 左键点击（`a[href]` 非 `#` 开头时）：命中 `isExternalUrl`（http/https/mailto 且不属 `useBridge`）则 `e.preventDefault()` 并调 `openExternalUrl`。之所以需要这层包装，是因为原生桥不拦截页面原生 `target="_blank"` 与 `window.open`，未包装时 WebView 会按自身导航权限处理（`miniAppFrame.tsx` 中对匹配 `navigation to .* is not granted` 的 `onError` 仅弹警告 toast）。

**原生窗口 / 新 WebView / OAuth 弹窗能力盘点**
- 存在「把某个 MiniApp 打开为独立原生窗口」的能力，但它只加载指定 MiniApp 自身，不接受任意 URL：
  - `src/apps/desktop/src/miniapp_desktop/inline.rs` `open()` 中 `kind` 支持 `"tab"`（默认）与 `"window"`；`kind == "window"` 要求 `app.native().shell().offers("miniapp.window.open")`，即当前设备 Shell 必须声明提供该操作（仅本地原生桌面 Shell 通过 `host_shell_attach` 声明，见 `src/apps/desktop/src/api/native_shell_api.rs`；Web 远控端无此能力，`WINDOW_ONLY_METHODS` 校验也限制非 Window 视图调用 `tab`/`chatSnapshot`）。
  - 具体窗口管理在 `src/nsh-ui/src/miniAppWindows.tsx` 的 `MINIAPP_WINDOW_SHELL_OPERATIONS`：`"miniapp.window.open"`、`"miniapp.window.focus"`、`"miniapp.window.close"`，参数 `{ appId, workspacePath?, name?, launchId? }`。`openOrFocusMiniAppWindow` 按 `(appId, workspacePath)` 复用或经 `windowDriver.open(..., { kind: 'normal', titleBar: { style: 'hidden', height: 40 }, defaultSize: { width: 1050, height: 760 }, ... })` 打开 NSH 原生窗口，内部仍由 `SpaceFrameSession` 加载该 MiniApp 的 `compiled_html`。
- **没有**面向 MiniApp 的「打开任意 URL 到新原生 WebView 窗口/标签」或「专用 OAuth 弹窗 WebView」API：`window.app` 与 `miniapp_inline` 均无 `openWindow(url)` / `webview.open` / `oauth.popup` 之类命令；宿主内部浏览器标签状态（`src/nsh-ui/src/browserStore.ts`）不向 `window.app` 暴露。因此 MiniApp 把 OAuth 授权页交给外部打开的原生通道唯一就是 `window.app.system.openExternal(url)`（在外部浏览器中打开，继承该外部浏览器真实的 cookie 容器、TLS/跳转能力与厂商兼容行为）。

### 6.5 与 OpenAlgo 外部 OAuth 登录回调交接的原生走通契约

以下 OpenAlgo 后端行为均直接读自 `E:/lvpa-baselines/openalgo` 源码，用于确定「谁持有 session、谁存 broker token、回调认什么凭据」。

#### 6.5.1 后端 session、broker token、OAuth 回调与 API key 的真实关系

- **Flask session cookie**：`app.py` 配置 `SESSION_COOKIE_HTTPONLY=True`、`SESSION_COOKIE_SAMESITE="Lax"`，`SESSION_COOKIE_SECURE` 取决于 `HOST_SERVER` 是否以 `https://` 开头（HTTPS 时 cookie 名加 `__Secure-` 前缀）。session 为客户端签名 cookie（`SecureCookieSessionInterface`，`blueprints/auth.py` `login()` 内注释明确说明）。`SESSION_COOKIE_SAMESITE="Lax"` 允许券商 OAuth 授权完成后以**顶级导航 GET** 方式回调 `127.0.0.1:<port>/<broker>/callback` 时携带该浏览器的 `session` cookie；跨站 POST 回调则由代码内专门逻辑处理（`utils/broker_login.py` `BROKER_SITE_POST_BROKERS` 与 `is_broker_site_post`）。
- **密码登录**（`blueprints/auth.py`，`auth_bp` 前缀 `/auth`）：
  - `POST /auth/login` → `login()`：**未豁免 CSRF**（全局 Flask-WTF `CSRFProtect` 生效，`auth.py` 内「exempt」注释为过时注释），须从 `/auth/csrf-token` 取 token 后以表单字段 `csrf_token` 或请求头 `X-CSRFToken` 提交；账号密码读自表单字段 `request.form["username"]`、`request.form["password"]`（即 `FormData` / 表单编码 body，非 JSON body）。`authenticate_user` 通过后 `session.clear()` 并设置 `session["user"] = username`（代码注释明确 `"user" alone means only password was done`；若用户开启登录 TOTP，则先挂起 `pending_totp_user` 等 TOTP 验证通过再写 `user`）。此时尚未设置 `logged_in`；随后 `login()` 自动尝试 `_try_resume_broker_session(username)`，成功返回 `{"status": "success", "message": "Broker session resumed", "redirect": "/dashboard", "broker": broker}`（HTTP 200），未恢复成功返回 `{"status": "success"}`（HTTP 200）；已 `logged_in` 或已有 `user` 的重复请求分支返回 `redirect: "/dashboard"` 或 `"/broker"`。
  - `GET /auth/login` 非 SPA 页面入口；前端登录页路由是 `/login`（`blueprints/auth.py` `broker_login` 在 `"user" not in session` 时 `redirect("/login")`，`url_for("auth.login")` 生成 `/auth/login` 接口路径）。`GET /auth/broker` → `broker_login()` 只做重定向：已 `logged_in` 且 DB broker token 有效时重定向 `/dashboard`，未登录重定向 `/login`，已密码登录但未连券商重定向 `/broker`（`/login`、`/broker`、`/dashboard` 均为 React SPA 前端路由，由 OpenAlgo 前端路由接管）。
- **session 状态与 API key 下发**：`GET /auth/session-status` → `blueprints/auth.py` 的 `get_session_status()`：
  - `"user" not in session`：HTTP 200 `{ status: "success", authenticated: false, logged_in: false, session_needs_https: ... }`。
  - `"user" in session` 且 `session.get("logged_in") and session.get("broker")`：用 `get_auth_token(session.get("user"))` 查数据库中的券商 token；若为 `None`（券商 token 失效但 app session 未过期），返回 `{ status: "success", authenticated: true, logged_in: true, user, broker, broker_session_expired: true }`（**不含 `api_key`**）；token 存在时调用 `get_api_key_for_tradingview(session.get("user"))` 并返回 `{ status: "success", authenticated: true, logged_in: true, user, broker, api_key, active_sessions }`。
  - 仅完成密码登录、尚未连券商的 session 会走 `logged_in` 为假的返回分支，不作为券商已登录会话下发有效 `api_key`。
- **发起券商登录**：`POST /auth/broker/login` → `start_broker_login()`（CSRF 校验的 POST）：
  - 要求 `"user" in session`（否则 HTTP 401 `{ status: "error", message: "Sign in to OpenAlgo first." }`）。
  - 若同 broker 已 `logged_in` 且会话存活，返回 `{ status: "success", url: "/dashboard" }`；否则调 `utils/broker_login.py` 的 `start_broker_login(keys)`（内部 `_open_login` 生成 `nonce` 与 `state` 写入服务端 `record_login_state`，并把 `{ broker, nonce, state }` 写入**当前请求的 Flask session** 的 `session["broker_login"]`，即 `_SESSION_KEY = "broker_login"`），最终返回 `jsonify({ "status": "success", "url": url })`。
  - `url` 的形态由 `utils/broker_login.py` 的 `login_url(keys, state)` 决定：
    - `CALLBACK_START_BROKERS`（27 家，含 `fivepaisa`、`angel`、`mstock`、`groww`、`kotak`、`shoonya`、`iiflcapital` 等）：返回相对路径 `/{broker}/callback`；
    - `broker == "dhan"`：返回 `"/dhan/initiate-oauth"`；
    - 其余返回外部 https 授权地址（`fyers`、`upstox`、`zerodha`、`flattrade`、`nuvama`、`arrow`、`rupeezy`、`hdfcsecurities`、`hdfcsky`、`paytm`、`pocketful`）或 `compositedge` 的 `xts_login_url` 外链（`returnURL` 参数中拼回 `redirect_url?state=...`）。
  - `CALLBACK_START_BROKERS` 与 `dhan` 的相对路径在浏览器里原本由 `frontend/src/pages/BrokerSelect.tsx` 的 `window.location.href = started.url` 在**发起登录的同一个浏览器**内解析跳转；离开该浏览器直接 `openExternal` 既会因相对路径过不了 scheme 校验，也会丢失下面所述的 session 绑定。
- **回调路由与身份/pending 校验**（`blueprints/brlogin.py` 与 `utils/broker_login.py`）：
  - 路由：`brlogin_bp = Blueprint("brlogin", __name__, url_prefix="/")` 下 `/<broker>/callback`（`methods=["POST", "GET"]`，函数 `broker_callback(broker, para=None)` → `_broker_callback(broker, para=None)`）。回调路径在站点**根路径**下，即 `http://<host>:<port>/<broker>/callback`，与 `.env` 中 `REDIRECT_URL` 对应（不是 `/auth/` 前缀下）。该端点豁免 app 级 CSRF；对 OpenAlgo 自己登录表单发出的 POST，`_broker_callback` 内部仍要求页面 CSRF token，券商站点直 POST（`BROKER_SITE_POST_BROKERS` 等）按券商规则另行处理。
  - `"user" in session` 门槛：除 `compositedge`、`iiflcapital`（允许无 `user` 进入，待验证后再建 session）和 `mstock` POST（重定向回选券商页）外，`"user" not in session` 一律 `return redirect(url_for("auth.login"))`。
  - pending 归属校验：`_claim_login` 调 `verify_broker_return(broker, state=request.args.get("state"))`，失败抛 `BrokerLoginRefused`，由 `broker_callback` 捕获后 `_refuse_login(LOGIN_NOT_STARTED, ...)`（对页面导航重定向回登录页并带 `login_not_started` 错误码，提示「未从本浏览器发起或超过 10 分钟」，AJAX/本表单 POST 返回 HTTP 403 JSON）：
    - `broker in STATE_BROKERS`（`{"fyers", "pocketful", "compositedge", "iiflcapital", "zerodha", "upstox", "paytm"}`）：若有 `state` 参数，用 `find_open_login(broker, state=state)` 按服务端登记的 state 摘要匹配（state 匹配不依赖本请求的 nonce cookie marker，前提是同时满足上面的 `"user" in session` 门槛）；
    - 非 `STATE_BROKERS`：必须命中 `elif marker:`（即当前请求的 `session` cookie 里存在 `session["broker_login"]` 且 broker 名一致），再用 `marker["nonce"]` 查 `find_open_login(broker, nonce=...)` 并 `consume_login_state` 一次性消费。**换了一个 cookie 容器（例如从 worker jar 发起登录、换到系统浏览器回调）就没有这个 marker，必然被拒。**
- **登录成功的落库与 session 写入**：`utils/auth_utils.py` 的 `handle_auth_success(auth_token, user_session_key, broker, feed_token=None, user_id=None)`：
  - 通过 `upsert_auth(...)` 把券商 `auth_token` 加密写入数据库（broker token 的唯一真相在 DB，由 `get_auth_token()` 读取，**不放进 Flask session cookie**）；
  - 在**完成回调的那个请求所携带的 Flask session** 上写入 `session["logged_in"] = True`、`session["user_session_key"] = user_session_key`、`session["broker"] = broker` 及 `login_time`（`utils/session.py` `is_session_valid()` 要求 `logged_in` 与 `login_time` 存在、未过 IST 日切点且未被 `sign_in_revoked()` 撤销）。也就是说，系统浏览器完成回调后，「`logged_in = True`」只写进系统浏览器的 cookie，**不会自动出现在 worker 进程 cookie jar 的 session 里**。
- **加入已在其他设备登录的 broker 会话（跨 cookie 容器同步的原生接口）**：`POST /auth/broker/resume` → `blueprints/auth.py` 的 `resume_broker_session()`（CSRF 校验的 POST）：
  - 要求 `"user" in session`（否则 401）；若 `session.get("logged_in")` 且 `_browser_session_live()` 直接返回 `{ status: "success", redirect: "/dashboard" }`；否则调 `_try_resume_broker_session(session["user"])`，拿 DB 里存储的 broker token 向券商校验存活后让当前 session 加入该 broker 会话（其 docstring 明确该 session 可能是在另一台设备上登录的，本浏览器通过 resume 加入），成功返回 HTTP 200 `{"status": "success", "message": "Broker session resumed", "redirect": "/dashboard", "broker": broker}`（若进入函数前已 `logged_in` 且存活则返回 `{"status": "success", "redirect": "/dashboard"}`），失败返回 HTTP 409 `{"status": "error", "message": ...}`。
- **`/api/v1/*` 鉴权与 session 的关系**：
  - `/api/v1/*` 视图读的是 API key 而非网页 session（蓝图整体 `csrf.exempt(api_v1_bp)`）：`restx_api/` 下标准端点（如 `HistorySchema` 等 schema `load`）从 JSON body 的 `apikey` 或 query 参数 `apikey` 取值，交由 `services/` 调 `database/auth_db.py` 的 `get_auth_token_broker` / `verify_api_key` 校验（无效返回 HTTP 403 `"Invalid openalgo apikey"`）。仅 `telegram_bot.py`、`whatsapp_bot.py`、`webhook_alerts.py` 等少数模块额外自行读取 `X-API-KEY` 请求头。
  - `utils/device_auth/api_gate.py` 的 `install_api_v1_gate(bp, app=None)`（`API_KEY_FIELD = "apikey"`、`API_KEY_HEADER = "X-API-KEY"`）中，`request_carries_api_key()` 只要检测到 JSON `apikey`、query `apikey` 或 `X-API-KEY` 请求头三者之一就返回 True，使 `_gate` 忽略 `Authorization` 头直接放行（不注入、不校验）。因此调用方不要只发 `X-API-KEY` 头而省略 JSON/query `apikey`，否则标准资源会因 schema 缺 `apikey` 返回 400。只有在完全没有这三者但带 `Authorization: Bearer <device_token>` 时，`_gate` 才进入设备令牌认证（`authenticate_device_request(scope)` 加 scope 检查），随后由 `substitute_api_key` 把账户真实 API key 注入 `request.args`（GET）或 `request._cached_json`（非 GET），其 docstring 明确该路径不读网页 session。
  - 因此原生架构下的鉴权分工非常清晰（全文统一口径，与 4.2.2、5.1.1 一致）：**Flask session cookie（由 worker 内存 cookie jar 或系统浏览器 cookie 容器持有）只服务于网页会话、`/auth/*` 与 `/broker` 页面链；数据面 `/api/v1/*` 只认 API key（JSON/query `apikey`）或经设备令牌（`Authorization: Bearer`）换发注入的 API key**。worker 持有自己的 session 的用途，是通过 `POST /auth/broker/resume` 等会话接口以及 `GET /auth/session-status` 换取 `api_key` 后供 `/api/v1/*` 请求使用（上游前端由 `AuthSync`/`syncBrokerSession` 写入 `useAuthStore` 后由前端请求携带；种子 `worker.js` 另有 `withSessionApiKey` 桥层注入实现，其审计结论见 7.2、7.3 第 7 条）。

#### 6.5.2 种子现状代码的交接链与断点定位

- worker 侧（`crates/seams/edge/assets/openalgo/worker.js`）：
  - `http(params)`：`POST /api/v1/*` 且 JSON body 无 `apikey` 时调 `withSessionApiKey(bodyObj)`——用 worker jar 调 `/auth/session-status`，仅当 `res.status === 200` 且 `data.status === 'success' && data.api_key` 时把 `apikey` 注入 body，否则原样发请求（后端因缺有效 `apikey` 返回鉴权错误，不伪造成功）。
  - 支持的方法导出：`module.exports` 含 `http`、`doc`、`ensureBackend`、`wsOpen`、`wsSend`、`wsClose`、`streamClose`。`wsOpen` 等用 worker 内 `WebSocket` 代理 loopback WebSocket 并经 `rpcEmit('ws', ...)` 回推事件。
- 页面与合成侧（`scripts/openalgo-miniapp-entry.tsx`、`scripts/openalgo-miniapp.mjs`）：
  - 外链统一经 `openExternalUrl(raw)`（暴露为 `w.__openalgoOpenExternal`）调 `w.app.system.openExternal(raw)`，失败回退 `window.open(raw, '_blank', 'noopener,noreferrer')`。
  - `BrokerSelect.tsx` 的 `window.location.href = started.url` 被合成改写为 `__openalgoNavigate(started.url)`。`OpenAlgoNavBridge` 对 `pn.startsWith('/auth/') || pn === '/dhan/initiate-oauth' || isCallback`（`isCallback` 为根下一层 `/<broker>/callback`）用 `fetch(p, { credentials: 'include' })`（实际走 worker `http`）请求后端，然后按返回处理：
    - 若响应有 `location` 头且目标非 loopback、且 `loc` 不以 `/` 开头（外部绝对 URL）：`dhan/initiate-oauth` 或 `callback` 调 `openOAuth(lu.href)`，其余调 `openExternal(lu.href)`；
    - 否则尝试从返回 HTML 中匹配 `window.location` 跳转串，本机地址递归 `__openalgoNavigate`，外部地址调 `openOAuth` / `openExternal`；无匹配时 `syncBrokerSession()` 后 `nav(...)` 到 `x-openalgo-final-path` 或目标路径。
  - `openOAuth(href)` 的实现（`scripts/openalgo-miniapp.mjs` 中 `navBridgeCode`）：先 `openExternal(href)` 调 `app.system.openExternal(href)`，然后注册最多 600 秒的超时与窗口 `focus` / `visibilitychange` 监听，执行 `check`：用 `fetch('/auth/session-status')`（走 worker 桥，查的是 **worker cookie jar**）检查 `d.logged_in`，为真再调 `syncBrokerSession()`（`frontend/src/components/auth/AuthSync.tsx` 的 `syncBrokerSession`：内部 `fetchSessionStatus` 拉 `/auth/session-status`，`isBrokerSession` 要求 `status === 'success' && !!data.logged_in && !!data.broker`，通过后 `applyBrokerSession` 把 `api_key` 写入 Zustand `useAuthStore.setApiKey`、刷新券商 capabilities 与 app mode），成功则停止监听并 `nav('/dashboard')`。
- 由上述源码事实直接推出的断点（不是猜测，是各函数输入输出条件的必然结果）：
  1. `started.url` 为相对路径（`CALLBACK_START_BROKERS` 与 `dhan` 的 `/dhan/initiate-oauth`）时，若直接交给 `openExternal` 会过不了 scheme 校验（仅允许 `http:`/`https:`/`mailto:`，相对路径没有 scheme）；若改由 worker `http` 跟随或页面内跟随，发起请求写入的 `session["user"]`（若已登录）与 `session["broker_login"]` nonce marker 都只落在 **worker 的 cookie jar**，不在外部系统浏览器。
  2. 对非 `STATE_BROKERS` 券商（及回调需校验 nonce marker 的路径）：外部系统浏览器里没有发起 `/auth/broker/login` 时的 Flask `session` cookie，`blueprints/brlogin.py` 的 `broker_callback` / `_broker_callback` 与 `verify_broker_return` 会因缺 `"user" in session` 重定向登录页，或因 nonce marker 不匹配抛 `BrokerLoginRefused`（回到 `login_not_started`）。即便是 `STATE_BROKERS`（回调按服务端 `state` 记录核验、不查 session nonce marker），`_broker_callback` 的 `"user" not in session` 前置门槛仍会拦截未在系统浏览器里登录过 OpenAlgo 账号的浏览器会话。
  3. 即便用户在系统浏览器内完成了 OAuth 回调：`handle_auth_success` 只把 broker `auth_token` 写入 DB（供 `get_auth_token` 读取），而把 `logged_in=True`、`login_time`、`broker`、`user_session_key` 写进**完成回调的那个请求的 Flask session cookie**（即系统浏览器的 cookie，不是 worker 的 cookie）。因此 `openOAuth` 里的 `check` 轮询 worker 的 `/auth/session-status` 看到的仍是 worker 旧 session（`logged_in` 不成立或无 `api_key`），`syncBrokerSession()` 的 `isBrokerSession` 判定也不会通过——除非 worker session 另行完成登录或调用 `POST /auth/broker/resume` 同步券商会话。

#### 6.5.3 原生机制下走通 OAuth 交接的可行契约（桌面 WebView 与 NSH 远控浏览器）

以下契约完全由已正读的原生接口组合而成，不需要改 OpenAlgo 鉴权本体、不需要私有回调端口，也不需要向系统浏览器注入 cookie（OpenBitFun 原生桥本身也没有向系统浏览器写 cookie 或共享 worker cookie jar 的 API）。

- **核心原则**：让「持有 Flask `session`（含 `session["user"]` 与 `broker_login` marker）并发起 `/auth/broker/login` 的浏览器容器」与「回调 `/<broker>/callback` 的浏览器容器」保持同一个 cookie 容器；完成回调后，再由 worker 用原生会话接口把已落库的 broker session 同步进 worker session 以换取 `api_key`。

- **桌面 WebView 原生走通步骤**：
  1. MiniApp 数据面继续走现有 worker `http`（`app.call('http', ...)`）+ `withSessionApiKey` 自动注入 `apikey`；worker 访问后端用宿主本机可达地址（如 `http://127.0.0.1:<port>`）。
  2. 发起 OAuth 时，不把 worker `http` 拿到的外部授权 URL 单独丢给系统浏览器（那样会丢发起容器的 nonce cookie 与 `session["user"]`）。改为用 `app.system.openExternal`（`openExternalUrl`）打开 OpenAlgo 后端自身的可达网页入口 `http://127.0.0.1:<真实port>/login`（系统浏览器已登录 OpenAlgo 账号则可直达 `/broker` 选券商页），让用户在系统浏览器内原生完成 `POST /auth/login` 与券商选择发起（浏览器内 `POST /auth/broker/login` 后原生整页跳转 `started.url`）。此时 `session["user"]`、`session["broker_login"]` 与随后的 `GET /<broker>/callback` 全在同一个系统浏览器 cookie 容器中，`"user" in session` 与 `verify_broker_return` 的 nonce/state 校验原生满足。前提是该入口基址与后端 `HOST_SERVER`、`.env`/已存券商 keys 的 `REDIRECT_URL` 都指向后端真实监听端口（而非 `.sample.env` 残留的 5000）且对该发起设备可达。
  3. 券商回调直达该后端 `REDIRECT_URL` 对应的 `http://127.0.0.1:<port>/<broker>/callback`（OpenAlgo 原生回调路由，非 MiniApp 旁路）。`handle_auth_success` 把 `auth_token` 落 DB，向系统浏览器写 `logged_in` session cookie，并按后端原逻辑渲染或重定向到 `/dashboard` 成功页。系统浏览器顶层导航直接访问该地址，不被任何 iframe 嵌套，因此 OpenAlgo 的 `X-Frame-Options: DENY` 与 CSP `frame-ancestors 'self'` 不会阻碍回调成功页显示；`SESSION_COOKIE_SAMESITE="Lax"` 也允许券商顶层 GET 回调携带 Lax cookie（POST 回调的 SameSite 约束按各券商原生回调方式由后端既有配置处理，不另改）。
  4. 回调完成后回到 MiniApp 同步会话到 worker（两条均为原生接口）：
     - 若 worker session 已有 `"user"`（用户此前在 MiniApp 内经 worker 做过 OpenAlgo 密码登录）：在窗口重新获得焦点或用户点击「我已完成授权」时，经 worker `http` 调 `POST /auth/broker/resume`（`resume_broker_session`；`sendNative` 自动携带 worker 的 `Cookie` 与 `X-CSRFToken`），后端 `_try_resume_broker_session(session["user"])` 把该用户已在 DB 登录的 broker session 关联进 worker session。随后再调 `/auth/session-status` 取 `api_key`，或触发 `syncBrokerSession()` 写入 `useAuthStore`。
     - 若 worker session 尚无 `"user"`（或 `resume` 返回 409 等拒绝）：先引导用户在 MiniApp 内完成一次 OpenAlgo 账号密码登录（经 worker `http` 以表单编码调 `POST /auth/login`（携带 `username`/`password` 与 `csrf_token`，`X-CSRFToken` 头由 `sendNative` 自动附上）；如遇 2FA 等分支按真实响应处理，不伪造登录成功），再调 `POST /auth/broker/resume` 或直接由已登录会话拉 `/auth/session-status` 获取 `api_key`。
  - `STATE_BROKERS` 的有限便利：若系统浏览器本身已登录同一 OpenAlgo 用户（具备 `"user" in session` cookie），即便发起是在 worker 侧做的，`state` 机制也能让回调在系统浏览器完成；但完成后仍需上述第 4 步让 worker session 取得 `logged_in` 与 `api_key`，且非 `STATE_BROKERS` 仍不能省略发起浏览器与回调浏览器同容器这一条件。

- **NSH 远控（手机 App / 外部浏览器打开同一 MiniApp）原生走通的关键差异**：
  - 请求落点：`SpaceFrameSession` 的 `rpc` 经 `invokeCommand("miniapp_inline", ...)` 路由到**运行 MiniApp 的宿主设备**执行，worker 与 OpenAlgo 后端都在宿主设备上，worker 访问 `127.0.0.1:<port>` 始终指宿主本机，不受手机位置影响。
  - `openExternal` 落点：`system.openExternal` 在 `LOCAL_METHODS` 内，由 `SpaceFrameSession` 在当前客户端设备上调用 `this.deps.openUrl(url)` 打开系统浏览器。因此远控手机上调 `openExternal('http://127.0.0.1:<port>/login')` 会在**手机自身**找 `127.0.0.1`，根本到不了宿主 OpenAlgo 后端。
  - 远控下要原生走通，必须满足：OpenAlgo 后端监听地址（host/port）与 `.env` 中 `REDIRECT_URL` 配成**手机/远控客户端可达的局域网或域名地址**（如 `http://<宿主局域网IP>:<port>` 或对应 https 域名），券商开发者后台登记的回调 URL 与该 `REDIRECT_URL` 一致；传给 `system.openExternal` 的登录入口 URL 也必须用这个可达基址（不能用 `127.0.0.1`）。若后端启用 HTTPS（`SESSION_COOKIE_SECURE` 为真）而用户以纯 http 访问，`/auth/session-status` 会按源码返回 `session_needs_https`，应改用 https 可达地址。
  - 回调与同步：券商回调直达 `REDIRECT_URL`（手机可达地址）指向的宿主 OpenAlgo 后端，在系统浏览器完成 `logged_in` session 写入；MiniApp 页面随后按桌面相同的第 4 步经 worker（宿主侧）调 `POST /auth/broker/resume` / `/auth/session-status` 同步会话。之后远控页面的 `/api/v1/*` 请求继续经 `app.call('http')` 由宿主 worker 发往宿主后端并注入 `apikey` 完成鉴权，不依赖远控浏览器自身 cookie，也不依赖 srcdoc opaque origin 下的 `document.cookie`（opaque origin 本就不提供可靠的一方 cookie 共享）。

- **边界与禁项**：
  - `app.net.fetch` 不适合承接 OpenAlgo 登录/回调（受 `meta.json` 网络白名单与 loopback 限制，见 6.2），所有后端会话与 API 调用应继续走 worker 自定义 `http`。
  - 不私开 OAuth 回调转发 HTTP 端口、不绕过原生 `/api/v1/*` 或 `/auth/*` 路由、不改 `X-Frame-Options`/CORS 配置去迁就 iframe 嵌套、不把 Flask session cookie 作为 URL 参数跨容器明文搬运，也不在缺真实 session / `api_key` 时伪造 `logged_in` 或吞掉 `/api/v1` 鉴权错误。

### 6.6 原生 OAuth 交接走通方式（跨形态统一结论）

综合第 4 节（4.3、4.5、4.7）与 6.5 节源码事实，MiniApp（桌面 WebView 与 NSH 远控）承接外部 OAuth 的唯一自洽原生走通方式如下，全文口径以此为准：

1. **在系统浏览器顶层窗口打开后端可达 Web 入口，发起与回调共用同一系统浏览器 cookie 容器**：通过 `app.system.openExternal` 打开 OpenAlgo 后端自身的 Web 入口（`/login` 或 `/broker`，而非孤立的券商授权 URL），让用户在该系统浏览器内完成 OpenAlgo 密码登录（如尚未登录）与选券商发起（`POST /auth/broker/login` → 整页跳转 `started.url`），随后券商重定向 `/<broker>/callback` 也在同一系统浏览器顶层完成。这样 `SameSite=Lax` 在跨站顶层 GET 回调时正常携带 session cookie，`session["user"]`、`session["broker_login"]` nonce marker 与 DB `state`/`nonce` 校验同处一个 cookie 容器，`handle_auth_success` 写 `logged_in` 的 `Set-Cookie` 也落在该顶层上下文。
2. **`HOST_SERVER` 与 `REDIRECT_URL` 必须指向后端真实监听端口且对发起设备可达**：
   - 桌面本机：使用 `http://127.0.0.1:<真实port>`（`<真实port>` 为 `openalgo-runtime.json` 记录的后端实际监听端口），`HOST_SERVER` 与实际回调 `REDIRECT_URL`（`http://127.0.0.1:<真实port>/<broker>/callback`）同步对齐，不能沿用 `.sample.env` 默认的 `http://127.0.0.1:5000` 去对接 `free_port()` 选出的随机端口。
   - 远控手机/外部浏览器：**不能使用 `127.0.0.1`**（在手机浏览器里 `127.0.0.1` 指向手机自身，既打不开登录入口，回调也到不了宿主后端）；必须把后端监听地址、`HOST_SERVER` 与 `REDIRECT_URL` 配成手机可达的局域网地址或域名（如 `http://<宿主局域网IP>:<真实port>` 或对应 HTTPS 域名），传给 `openExternal` 的入口基址用同一可达基址，且券商开发者后台登记的回调地址与 `REDIRECT_URL` 完全一致。若 `SESSION_COOKIE_SECURE` 因 HTTPS 开启而客户端用纯 HTTP 访问，`/auth/session-status` 会返回 `session_needs_https`，须改用 HTTPS 可达地址。
3. **为什么不能把回调放进 `srcdoc` iframe**：`srcdoc` 文档（`about:srcdoc` / opaque origin，远控下还嵌套在外层 `MINIAPP_FRAME_CSP` 页内）里的 iframe 子框架跳转到后端 `/<broker>/callback` 属于跨站子框架请求，`SameSite=Lax` 不会携带 session cookie，导致非 `STATE_BROKERS` 券商 nonce 匹配失败、缺 `"user"` 被 302 到登录页，且第三方 cookie 策略会拦截 `Set-Cookie`；即便 `STATE_BROKERS` 靠 DB `state` 过了 pending 检查，也解决不了 iframe 内 session cookie 种不下、带不上的根因。此外还有 OpenAlgo `X-Frame-Options: DENY` / CSP `frame-ancestors 'self'`、跨源 `/auth/*` 无 CORS 头（CORS 仅挂 `/api/*` 且默认关闭）、远控外层 `MINIAPP_FRAME_CSP` 的 `frame-src blob: data:` 与 `form-action 'none'` 多重拦截；回调后的相对 302 `/dashboard` 还会把整套后端界面塞进 iframe 或干脆导航丢 MiniApp 桥环境。
4. **回调完成后由 worker 同步会话取得 `api_key`，数据面用 `apikey` 调 `/api/v1/*`**：系统浏览器完成回调后，券商 `auth_token` 已由 `handle_auth_success` 加密写入 DB，但 `logged_in` session 只存在于系统浏览器的 cookie 容器。MiniApp worker（独立内存 cookie jar）随后通过 `POST /auth/broker/resume` 加入该已落库的券商会话：若 worker session 尚无 `"user"`（resume 返回 401）或返回 409 等拒绝，先经 worker 调 `POST /auth/login`（表单编码 `username`/`password` + `csrf_token` 或 `X-CSRFToken`）建立带 `"user"` 的 worker session，再调 `/auth/broker/resume`；随后调 `GET /auth/session-status` 取得 `api_key`（并触发 `syncBrokerSession()` 同步到前端 `useAuthStore`）。此后 `/api/v1/*` 请求经 worker 发往宿主后端并携带 `apikey`（或有效设备 Bearer 路径），不依赖 `srcdoc` 的 `document.cookie`，也不伪造 `logged_in`。

### 6.7 证据边界说明

- 本文所有 OpenBitFun 机制结论均以 `E:/lvpa-baselines/openbitfun`（`main` commit `3dab058366d460e6ec142852211cc2a9bebefc6f`）正读源码为准；种子现状引用自 `E:/openlvpa`（`d06cf20e5c23ae185fba437a6eb609e80e793fcc`）的 `crates/seams/edge/assets/openalgo/worker.js`、`ui.js`、`index.html`、`scripts/openalgo-miniapp.mjs`、`scripts/openalgo-miniapp-entry.tsx`；OpenAlgo 会话与 OAuth 细节引用自吸收树 `openalgo` 对应蓝图与工具模块（只读）。
- `SpaceFrameSession` 最终调用的 `this.deps.openUrl(url)` 指向宿主外层包（`nsh`）注入的系统打开函数，其实现文件不在本仓库源码树内；本文如实锚定到 `SpaceFrameSession` 的 `openUrl` 调用点及宿主自身 OAuth 走 `openUrl` 的同通道事实，不虚构该外部包的内部代码位置。

## 7. 种子券商插件、合成补丁与 MiniApp 桥接审计

### 7.1 种子审计基线

- **种子仓**：`E:/openlvpa`，分支 `fix/45-miniapp-broker-agent`，HEAD `d06cf20e5c23ae185fba437a6eb609e80e793fcc`（当前最新 HEAD，`git rev-parse HEAD` 核实一致；与 `d951cd3e66223620eb3efcd40d2df1dc2081c653` 相比仅 `AGENTS.md` 文档规则变动，代码、脚本与资产逐字节相同，本节对 `d951cd3e66223620eb3efcd40d2df1dc2081c653` 的源码核对结论对当前 HEAD 完全成立）。
- **对照原料（只读）**：`E:/lvpa-baselines/openalgo` HEAD `bad7503d0450a88715bb0a7088d3973f9f5efdfb`；`E:/lvpa-baselines/openbitfun` HEAD `3dab058366d460e6ec142852211cc2a9bebefc6f`。上游 `openalgo/broker/` 下共 40 个原生券商目录，**不含** `binance`、`okx`、`bybit`、`cngm`、`cntqsdk`、`cnhistory`、`cnquotes` 同名目录；上游加密原生券商代表为 `coindcx`、`deltaexchange`。
- **路径约定**：下文 `brokers/` 均指种子 `crates/seams/edge/assets/openalgo/brokers/`；其余相对路径相对种子仓根 `E:/openlvpa`；标注「上游」的文件路径相对 `E:/lvpa-baselines/openalgo`，标注「NSH 上游」的文件路径相对 `E:/lvpa-baselines/openbitfun`。所有定位均使用文件加函数/类/常量符号，不使用行号或偏移量。
- **上游原生契约依据锚点**（正读核实）：
  - 登录发起与回调：`blueprints/auth.py` `start_broker_login`（`POST /auth/broker/login`，CSRF 校验、写 `session`、调 `utils.broker_login.start_broker_login` 返回 JSON `{status:"success", url}`）；`utils/broker_login.py` `CALLBACK_START_BROKERS`、`STATE_BROKERS`、`login_url`、`start_broker_login`、`has_pending_login`、`verify_broker_return`；`blueprints/brlogin.py` `broker_callback`、`_broker_callback`（校验 `"user" in session` 与 `has_pending_login`）、`_claim_login`、`_complete_login`；`utils/auth_utils.py` `handle_auth_success`（写库、置 `session`、返回 `/dashboard`）、`handle_auth_failure`（按 `is_ajax_request()` 返回 JSON 或重定向 `/broker?error=...`）；`utils/broker_keys.py` `resolve`、`keys_for_login`、`default_redirect_url`（`HOST_SERVER` 环境变量或 `http://127.0.0.1:5000` 拼 `/<broker>/callback`）、`_never_expires`、`broker_type`（读 `plugin.json` 的 `broker_type`）、`enabled_brokers`（校验 `VALID_BROKERS` 与 `broker/<id>/api/auth_api.py` 存在）。
  - 配置加载：上游 `utils/config.py` 模块导入时执行 `load_dotenv(override=True)`；上游 `.sample.env` 设 `HOST_SERVER = 'http://127.0.0.1:5000'`、`FLASK_PORT='5000'`、`WEBSOCKET_PORT='8765'`。
  - 行情与数据接口：`broker/<id>/api/data.py` 的 `BrokerData`（`get_history(symbol, exchange, interval, start_date, end_date)` 返回 `DataFrame` 且列含 `timestamp`(秒)、`open`、`high`、`low`、`close`、`volume`、`oi`；`get_quotes`、`get_multiquotes`、`get_depth`）、`BrokerData.timeframe_map`；上游 `services/history_service.py` `get_history_with_auth` 用 `df.to_dict(orient="records")` 原样输出 DataFrame 列（仅当无 `oi` 列时补 `0`，**不裁剪列、不改时间戳单位**）；`validate_symbol_exchange` 同时校验 `VALID_EXCHANGES` 与 `get_token(symbol, exchange)` 主合约表命中；`services/quotes_service.py` 与 `services/depth_service.py` 的 `validate_symbol_exchange` 同样查主合约表。
  - 枚举与 schema 白名单：`utils/constants.py` `VALID_EXCHANGES`、`SUPPORTED_INTERVALS`（上游 interval 白名单名是 `SUPPORTED_INTERVALS`，**不存在 `VALID_INTERVALS`**）、`CRYPTO_BROKERS`、`FNO_EXCHANGES`；`restx_api/data_schemas.py` `HistorySchema`/`QuotesSchema` 的 `exchange` 用 `OneOf(VALID_EXCHANGES)`、`interval` 用 `OneOf(SUPPORTED_INTERVALS)`，`F_AND_O_EXCHANGES` 用于期权链等 schema。
  - 下单/持仓契约（与 3.2、3.4 节一致）：`api/order_api.py` 的 `place_order_api`/`place_smartorder_api` 返回三元组 `(res, response_data, order_id)`（`res.status == 200` 为成功，服务层解构 `res, response_data, order_id`），`modify_order`/`cancel_order`/`close_all_positions` 返回二元组 `(dict, status_code)`，`cancel_all_orders_api` 返回二元组 `(canceled_orders, failed_cancellations)`；`get_order_book`/`get_positions`/`get_trade_book`/`get_holdings` 返回券商原始 dict（通常含 `data` 列表）或空列表（如 `coindcx` 的 `get_holdings`），经 `mapping/order_data.py` 的 `map_position_data`/`map_portfolio_data` 等转换（`holdings_service.py` 期望 `map_portfolio_data` 兼容 dict/list 输入）；`api/funds.py` `get_margin_data(auth_token)` 上游原生标准五键为 `availablecash/collateral/m2munrealized/m2mrealized/utiliseddebits` 字符串（前端 `MarginData` 与 `Dashboard.tsx` 亦读这五键；种子 `cngm` 当前只返回 `availablecash/collateral/m2mcash/netcash` 四键，缺 `m2munrealized`/`m2mrealized`/`utiliseddebits`，见下文审计行）；`api/margin_api.py` `calculate_margin_api`；`mapping/order_data.py` 与 `mapping/transform_data.py` 提供 `map_order_data`/`transform_order_data`/`map_position_data`/`transform_positions_data`/`map_portfolio_data`/`calculate_portfolio_statistics`/`transform_holdings_data` 等。
  - WebSocket 契约：上游 `websocket_proxy/broker_factory.py` `_get_adapter_class` 先动态导入 `broker.<name>.streaming.<name>_adapter` 并取类名 `f"{broker_name.capitalize()}WebSocketAdapter"`（`okx` 对应 `OkxWebSocketAdapter`），基类为 `websocket_proxy.base_adapter.BaseBrokerWebSocketAdapter`（ZMQ 推送，timestamp 用毫秒）。
  - NSH MiniApp 原生机制（上游 `openbitfun` 正读）：`src/crates/contracts/product-domains/src/miniapp/bridge_builder.rs` 生成 `srcdoc` 桥脚本，原生暴露 `window.app.t(table, fallback)`（支持 `zh-CN`/`zh-TW`/`en-US` 回落）、`window.app.onLocaleChange`、`window.app.locale`、`window.app.system.openExternal`、`window.app.call`（内部走 `_rpc('worker.call', {method, params})`）；`worker.js` 由 Node worker 运行，`w.app.call(method, params)` 对应 `worker.js` 顶层导出函数（如 `http`、`doc`、`wsOpen`），`module.exports` 自动成为可 RPC 调用的 worker 方法集。原生 `bridge_builder.rs` `build_csp_content` 依据 `meta.json` `permissions.net.allow` 拼 `connect-src`，种子 `meta.json` 为 `"net": {"allow": ["http://127.0.0.1:*"]}`，故 `srcdoc` 直连外网 `fetch` 会被 CSP 拦截，外网请求必须经 worker 或宿主桥。

- **审计文件清单**（均已正读全文或按函数分块读全关键段）：
  - 券商插件：`brokers/` 下 `cngm`、`cntqsdk`、`cnhistory`、`cnquotes`、`binance`、`okx`、`bybit` 共 7 个券商目录与 `_shared` 目录的全部 `plugin.json`、`README.md`（仅 `cngm` 有）、`api/*.py`、`database/master_contract_db.py`、`mapping/*.py`、`streaming/*.py`、`cnhistory/hist1m/*.py`（`__init__.py`、`cn_delta.py`、`download.py`、`gm_download.py`、`read.py`、`store.py`、`sync_1m.py`）。各目录均无 `auth`/`oauth` 配置节，目录结构均满足上游 `enabled_brokers` 对 `api/auth_api.py` 的存在性检查。
  - 合成与构建脚本：`scripts/openalgo-miniapp.mjs`、`scripts/openalgo-payload.mjs`、`scripts/openalgo-miniapp-entry.tsx`、`scripts/sync-upstream.mjs`、`scripts/run-chain.mjs`、`crates/wiring/seams.json`（按 `crate`/`file` 键用脚本提取 openalgo/miniapp/locale 相关条目）。
  - MiniApp 资产与生命周期：`crates/seams/edge/assets/openalgo/` 下 `worker.js`、`ui.js`（内容仅 `export {}`，合成时被 bundle 覆盖）、`index.html`（空壳 `<div id="root">`）、`openalgo_start.py`、`openalgo_stop.py`、`meta.json`、`locales.json`（14418 个键，`{en-US, zh-CN, zh-TW}` 结构）。

### 7.2 逐项审计表

| 对象（文件+函数/符号） | 现状与契约依据 | 判定（符合原生 / 转换承接必需 / 手搓绕行待删改 / 缺口待补） | 根因与语义定位 |
| --- | --- | --- | --- |
| `brokers/<7个券商>/plugin.json`：`broker_type`、`supported_exchanges` | 7 个 `plugin.json` 均无 `auth`/`login`/`oauth` 字段，不触发 OAuth；但 `cngm`/`cntqsdk`/`cnhistory`/`cnquotes` 全部填 `"broker_type": "IN_stock"`，而上游 `utils/broker_keys.py` `broker_type()` 直接据此判定券商类型并驱动产品类型/日切/币种默认逻辑；加密三源正确填 `"crypto"`。`cnhistory` 的 `supported_exchanges` 含 `CRYPTO`（与 `binance` 等重叠） | 手搓绕行待删改 | 把国内期货/股票券商类型统一写成印度股票 `"IN_stock"` 属于错配声明，迫使合成脚本在 `terminal.ts`、`_never_expires`、`session.py`、期权/产品映射处打大量补偿补丁；国内期货应按原生合约类型或新增受控类型表达，`plugin.json` 符号：`broker_type`。 |
| `brokers/cngm/api/auth_api.py`：`_credentials`、`authenticate_broker`、`parse_auth_token` | `_credentials()` 依次读 `BROKER_API_KEY`/`BROKER_API_SECRET`、`database.broker_keys_db.get_broker_keys("cngm")`、本地终端 token `gm_session.local_token()`；`authenticate_broker` 用 GM `get_instruments` 验证后返回 JSON 字符串 `{"token":...,"account_id":...}` 作为 `auth_token`，下游 `parse_auth_token` 解回。符合上游「`authenticate_broker` 返回 `(token, error)` 字符串」契约，且避免原生把 GM 裸 token 当 bearer 头直用 | 符合原生 | 上游 `blueprints/brlogin.py` `_broker_callback` 通用分支以 `auth_function(code)` 调用（合成补丁改为 `auth_function(None)` 传 `None` 进入本函数），`handle_auth_success` 只要求非空 `auth_token`。 |
| `brokers/cngm/api/gm_session.py`、`gm_bridge.py`：`_Bridge`、`call`、`local_token`、`_check_serv_addr` | 通过常驻子进程 `gm_bridge.py` 的 stdin/stdout JSON 行协议调用 `gm` SDK，隔离 `gm` 全局状态与 stdout 打印污染；设 `CREATE_NO_WINDOW`，单例复用，断线最多重试 2 次，`_check_serv_addr` 先探测 `127.0.0.1:7001`（可配 `GM_SERV_ADDR`）。无私有 HTTP 监听、无回调端口；修复死桥复用（`gm_session.call` 检测子进程退出或 token/addr 变更后重启子进程） | 符合原生 | 属需求点名的 cngm 定制本体；本机 `gmterm-serv` 只作本地 TCP 连通探测，不自起服务。注意 `_Bridge.local_token` 捕获一切异常仅 `self._stop()` 并返回 `None`（可接受，由 `_credentials` 返回空并给出提示）。 |
| `brokers/cngm/api/gm_session.py`：`_is_conn_error`、`gm_bridge.py` 子进程脚本内嵌错误文本 | `_is_conn_error` 中文字面量 `"无法连接到终端服务"` 为正读可见的完整中文；但子进程错误码路径还依赖 `code == "1001"` 与英文串 `"bridge process exited"`、`"serv_addr"`、`"connection refused"`。核对种子文件字节：文件为合法 UTF-8，中文文本完整正常 | 符合原生 | 编码正常；`_is_conn_error` 同时按错误码 `1001` 和英文关键字判定，不依赖单一中文匹配，断线重试判定稳健。 |
| `brokers/cngm/api/data.py`：`BrokerData.get_history`、`fetch_bars`（内部 `_bars`/`get_history` 逻辑）、`_quote_dict`、`get_quotes`、`get_multiquotes`、`get_depth` | `get_history` 返回 `timestamp`（秒级）、OHLCV、`oi`（取 GM bar `position` 字段，缺省为 `None` 不补零），符合上游 `history_service.get_history_with_auth` 对 `DataFrame` 的契约；`get_quotes` 在循环内逐 symbol 调 `_tick` 串行 RPC，`get_multiquotes` 批量获取效率偏低 | 符合原生 | 列名、`timestamp` 单位、`oi` 真实来源均满足需求与上游契约；`get_multiquotes` 逐个 `_tick` 属性能短板而非契约违规。 |
| `brokers/cngm/api/order_api.py`、`funds.py`、`margin_api.py`：`place_order_api`、`_check_orders_access`、`get_order_book`、`get_positions`、`get_holdings`、`get_margin_data` | 下单函数 `_place`/`_err` 返回 `(SimpleNamespace(status=...), dict, order_id_or_None)` 三元组；`get_order_book`/`get_positions`/`get_trade_book` 返回 `{"status":"success","data": rows}`；`get_holdings` 返回 list（由 `get_positions` 的 `data` 过滤 `quantity>0`，由自带 `map_portfolio_data` 转 list）；`get_margin_data` 返回 `availablecash/collateral/m2mcash/netcash` 四键 | 部分符合原生（funds 字段与改单语义有差异） | `_place` 下单元组形态与上游服务层解构兼容；`get_holdings` 依赖自带 `map_portfolio_data` 对 list 入参的兼容（上游 `map_portfolio_data` 只接 dict）。但 `get_margin_data` 缺上游标准键 `m2munrealized`/`m2mrealized`/`utiliseddebits`（前端 `Dashboard.tsx`/`MarginData` 按五键读取），`modify_order` 在 `cngm` 中返回改单不可用错误（并非走 GM 改单）。 |
| `brokers/cngm/mapping/order_data.py`：`map_portfolio_data` | 在本文件内重复实现了一份与 `brokers/_shared/order_data.py` `map_portfolio_data` 几乎逐行相同的组合计算逻辑，而 `_shared` 已被其它插件通过 `from broker._shared.order_data import ...` 复用 | 手搓绕行待删改 | 同一映射函数两处维护（违反单一真相/删除优先）；`cngm/mapping/order_data.py` 应直接复用 `_shared/order_data.py` 的 `map_portfolio_data`（并保留其特有的 symbol/exchange 字段补齐或并入共享函数）。 |
| `brokers/cngm/database/master_contract_db.py`、`api/contract_map.py`、`streaming/cngm_adapter.py` | `master_contract_download` 通过 `gm_session.call("get_instruments", ...)` 拉取 SHSE/SZSE 及期货所合约并写入 `database.symbol`（走原生合约表）；`cngm_adapter.py` `CngmWebSocketAdapter` 用 3 秒轮询 REST quote 模拟 WS 推送 ZMQ，推送 timestamp 为毫秒（符合上游 ZMQ 推送惯例），但不含实时 `delta` 字段 | 符合原生 | 走原生 `SymToken` 合约表与 `BaseBrokerWebSocketAdapter` ZMQ 通道；`CngmWebSocketAdapter` 类名与上游 `websocket_proxy/broker_factory.py` `_get_adapter_class` 的 `{broker.capitalize()}WebSocketAdapter` 规则一致。 |
| `brokers/cntqsdk/api/auth_api.py`、`api/tq_session.py`：`authenticate_broker`、`_credentials`、`open_session`、`_resume`、`get_session` | `authenticate_broker` 用 `api_key`/`api_secret`（账号/密码）调 `open_session` 建立 TqSdk 会话，返回自造内存 token `"tqsdk-<uuid>"`（存 `_SESSIONS`），不直接用券商 token；`_resume` 通过查 `database.auth_db` 解密比对 token 恢复会话，实现后端重启后会话可恢复。上游 `handle_auth_success` 只把该字符串当不透明 token 存库 | 符合原生 | `auth_token` 作为不透明句柄符合上游 `auth_db` 存储与 `get_auth_token` 取用契约；`open_session` 默认用 `TqKq()`，配置 `TQ_BROKER_ID` 等三件套才用 `TqAccount`（对应需求天勤模拟/实盘模式）。 |
| `brokers/cntqsdk/api/data.py`：`get_history`（内部 `_get_klines_private` / `_fetch_kline_pages` 私有协议读取段） | `get_history` 直接调用 tqsdk 私有内部属性与方法：`api._auth._has_md_grants`、`api._send_pack({"aid":"set_chart", ...})` 并直接读取 `api._data["charts"/"klines"]` 内部字典，绕过公开 `api.get_kline_serial` 以突破免费版根数上限；返回列 `["timestamp","open","high","low","close","volume","oi","delta","delta_source"]`，timestamp 秒级，`oi` 取 `close_oi` 不补零，`delta` 缺省为 `None` 且 `delta_source="quote_rule_estimated"` | 手搓绕行待删改 | 为绕开 tqsdk 免费版 K 线根数硬顶而手搓 TqSdk 私有 WebSocket 协议包（`aid:"set_chart"`）与私有字典 `_data`，属深度耦合私有实现的高脆弱定制；升级 tqsdk 版本即可能失效。返回列与 `delta` 不伪造语义本身符合需求。 |
| `brokers/cntqsdk/api/order_api.py`：`modify_order`、`close_all_positions` | `modify_order` 采用先 `cancel_order` 再 `insert_order` 的非原子改单，撤成而下败时产生已撤未重下的敞口（但如实返回错误）；`close_all_positions` 直接调 `api.insert_order` 下平仓单，绕过了本文件 `_place` 中的下单前风控检查 | 手搓绕行待删改 | `modify_order` 是 tqsdk 无原生改单接口下的替代实现（可接受但需如实认知非原子风险），而 `close_all_positions` 绕过 `_place` 风控是内部不一致绕行；上游 `blueprints/orders.py` 平仓接口期望与 `place_order` 一致的校验与返回元组。 |
| `brokers/cntqsdk/api/tq_session.py`（配合 `_shared/delta_est.py`）与 `data.py` 实时行情、`streaming/cntqsdk_adapter.py` | `delta_est.py` 用独立 WAL sqlite 库 `cn_delta_est.db` 按盘口价差法累积估算（成交价≥卖一归主动买、≤买一归主动卖，价差内参考前价或对半，保证 `buy+sell=dv` 守恒），无数据返回 `None` 不伪造历史；但 `cntqsdk_adapter.py` 推送的 WS 实时行情仅含 `ltp/ohlc/volume`，**未把已估算的实时 `delta` 推送给订阅端**（`delta` 只在 `record_tq_quotes` 落库后由历史接口读取） | 缺口待补 | 需求要求主动买卖量实时估算可被指标与行情使用；当前 `record_tq_quotes` 与 `cntqsdk_adapter` 推送之间未打通实时 `delta` 字段，且 `delta_est._default_root` 与 `http_feed.DB_DIR` 落盘目录基准不同（一个按 `OPENALGO_1M_DIR`/`DATABASE_URL` 父级，一个固定 `parents[2]/db`），同库路径不统一。 |
| `brokers/cnhistory/api/cn_common.py` 与 `brokers/cnquotes/api/cn_common.py`：`_fetch_em_klines`、`_fetch_tx_day`、`_fetch_tx_min`、`_fetch_sina_fut`、`fetch_klines_upstream`、`fetch_snapshots`、`get_cached_history`、`preload_history` | 两份 `cn_common.py` 共约 500 行实现几乎逐行重复（东财/腾讯/新浪行情抓取、缓存 sqlite、快照轮询），但关键行为分叉不一致：`_fetch_em_klines` 与 `_fetch_tx_day` 对 A 股返回的 `oi` 写 `None`（本处正确），`_fetch_sina_fut` 对无 `p` 字段项给 `None`（本处正确），但两版的 `_fetch_tx_day`（腾讯日 K 兜底）均把 `oi` 硬编码为 `0.0`（东财日 K 为空或失败回落腾讯日 K 时产生假 `oi=0`）；`cnquotes` 的 `fetch_klines_upstream` 与 `get_cached_history` 用 `except Exception:` / `fetched=None` **吞掉上游网络异常**后静默降级，而 `cnhistory` 版保留 `em_err` 重抛 | 手搓绕行待删改 | 同一数据访问层复制两份且错误处理不一致：`cnquotes` 吞异常违反「不吞错冒充成功」，腾讯日 K `_fetch_tx_day` 写死 `oi=0.0` 会漏过 `pd.isna` 检查变成假持仓量（应改 `None`）；应合并为单一公共模块，两券商只保留参数差异。 |
| `brokers/cnhistory/api/data.py`：`BrokerData.get_history`（`interval == "aggTrades"` 分支）与 `hist1m/read.py` `query_agg_trades` | 把自定义伪 interval `"aggTrades"` 塞进原生 `/api/v1/history` 接口：`get_history` 返回 `query_agg_trades` 的 DataFrame，列含 `timestamp`(秒)、`open=high=low=close=price`、`volume=qty`、`oi=None`、`trade_id`、`price`、`qty`、`is_buyer_maker`、`side`（无 `delta`/`delta_source` 列，且把逐笔成交填进 K 线 OHLC 列）。上游 `history_service.get_history_with_auth` 不做列裁剪直接 `to_dict` 输出，导致 `/api/v1/history` 返回非 K 线 schema；而合成脚本只把 `aggTrades` 加进 `utils/constants.py` 的 `SUPPORTED_INTERVALS`（常量名正确） | 手搓绕行待删改 | 借用原生 K 线接口与 `SUPPORTED_INTERVALS` 传逐笔成交流，破坏 `/api/v1/history` 标准 OHLCV 契约且未带 `delta`；逐笔 `aggTrades` 归档与按需拉取本身符合需求，但消费出口不应混入标准 history interval，或应走既有数据查询契约并保持明确列契约。 |
| `brokers/cnhistory/api/data.py`：`BrokerData.get_history` 加密分支（`backfill_1m_range`、`get_local_crypto_bars`）与 `hist1m/sync_1m.py`：`disk_ok`、`_sync_oi`、`_fill_oi_for_range`、`sync_crypto_once`、`start_background` | 加密 1m 历史从 Binance fapi `/fapi/v1/klines` 拉取，`backfill_1m_range` 按需回补本地 sqlite；OI 由 `binance_um.fetch_oi_history`（`openInterestHist` 与 `data.binance.vision` 日归档）增量回填进同一 `bars` 表 `open_interest` 列，最新点用 `/fapi/v1/openInterest` 快照，未跨所差分（无假跳变），同源连续序列；`disk_ok` 实现磁盘剩余空间闸（`OPENALGO_MIN_FREE_GB` 默认 20GB）。`start_background` 启动 daemon 线程 `openalgo-1m-sync`，由 `openalgo_start.py` `run_child` 在 `app.py` 加载后直接 import 并调用 | 缺口待补 | OI 同源、WAL 存储与磁盘闸符合需求；但后台循环 `_loop` 依赖被改动的后端启动入口硬编码拉起 `broker.cnhistory.hist1m.sync_1m`，而非 OpenAlgo 原生 Historify/后台任务机制，且 K 线抓取只指向 Binance fapi 单源（外网不可达时仅 `_archive_metrics_day` 对 404 静默 `continue`，K 线 `fetch_klines` 无 OKX/Bybit 等可达官方公开数据源 failover，对应需求「外网不可达时切可达官方公开数据源承接」存在缺口）。 |
| `brokers/cnhistory/streaming/cnhistory_adapter.py` 与 `brokers/cnquotes/streaming/cnquotes_adapter.py` | 两个适配器类（`CnhistoryWebSocketAdapter` 与 `CnquotesWebSocketAdapter`）代码几乎完全重复，连线程名 `"CNQuotesPoll"` 与环境变量 `CN_QUOTES_POLL_INTERVAL` 都共用 `cnquotes` 命名；推送 ZMQ timestamp 为毫秒，类名符合上游 `broker_factory._get_adapter_class` 动态加载规则 | 手搓绕行待删改 | 跨券商复制轮询适配器而不共用 `_shared` 的轮询适配工厂，命名还串用 `cnquotes` 导致线程诊断与调参环境变量串台；应复用 `_shared` 工厂并修正命名。 |
| `brokers/cnhistory`、`brokers/cnquotes` 的 `auth_api.py`、`order_api.py`、`funds.py`、`margin_api.py` | 两者 `auth_api.py` `authenticate_broker` 以 SH `000001` 快照可达性作握手，返回 `"public-no-auth"` 占位字符串（上游 `auth_db` 要求非空 token，满足非空约束，且不拿它调接口）；`order_api.py` 用 `_unsupported_*` 明确拒绝下单（`place_order_api` 返回三元组，查询返回 `{"status":"error","message":...}`）；`funds.py` `get_margin_data` raise RuntimeError；`margin_api.py` `calculate_margin_api` 抛 NotImplementedError | 符合原生 | 公共行情源无交易柜台，显式拒绝优于空桩下单；上游 `services/holdings_service.py` 与 `services/orders_service.py` 均能识别 `status=="error"` 字典并返回错误响应，不吞错冒充成功。 |
| `brokers/binance`、`brokers/okx`、`brokers/bybit` 的 `api/auth_api.py`、`order_api.py`、`funds.py`、`margin_api.py` | 三家 `auth_api.py` `authenticate_broker` 仅 ping 各自公共时间端点并返回 `"public-no-auth"`；`order_api.py` 通过 `_shared.http_feed.make_order_api` 或薄封装注入公共源下单拒绝函数（`margin_api.py` 抛 NotImplementedError）。上游原生并无 binance/okx/bybit 现货/合约交易券商（原生加密券商为 coindcx/deltaexchange） | 符合原生 | 当前定位明确是公共行情/数据源而非交易柜台，未伪造交易能力；`plugin.json` `broker_type: "crypto"` 使原生 `_never_expires` 对它们免日切，与公共行情特性一致。 |
| `brokers/binance/api/data.py`、`brokers/okx/api/data.py`、`brokers/bybit/api/data.py`：`BrokerData.get_history`、`fetch_quote`、`fetch_oi_map` 与 `_shared/binance_um.py` `fetch_oi_history`、`archive_metrics_day` | 三家均走各自官方公开 REST 拉 K 线与 OI（Binance fapi `openInterestHist`+`data.binance.vision`、OKX `/api/v5/public/open-interest` 与 history 端点、Bybit `/v5/market/open-interest`），K 线 `timestamp` 秒级、`oi` 缺省 `None` 后由 `merge_oi` 合并（`merge_oi` 保留 `None` 不补 0），符合上游 `BrokerData` 契约。`binance_um.fetch_oi_map` 中 `period` 对 `"1m"` 取 `"5m"` 再 `align_oi` 对齐，属前向/时间桶对齐逻辑需确保不引入未来函数（`align_oi` 对齐 `oi_map` 的桶时间戳到 K 线 timestamp）；`archive_metrics_day` 对 404 静默跳过当日 OI 归档。三家行情源之间互不作故障切换（Binance 不可达不会自动切 OKX/Bybit） | 缺口待补 | 原生 `/api/v1/*` 一次请求只路由一个 `broker`（由 `import_broker_module(broker)` 决定），需求要求「外网不可达时切可达官方公开数据源承接」，当前合成与券商代码均无跨加密源自动 failover 层。 |
| `brokers/_shared/http_feed.py`：`COLUMNS`、`http_get`、`cached_history`、`merge_oi`、`align_oi`、`make_quote`、`depth_from_quote`、`make_order_api`、`make_ws_adapter` | 公共 HTTP 抓取、sqlite K 线缓存与 OI 持久化合并工具，**无私有 HTTP 服务、无端口监听、无路由**。`COLUMNS` 与上游 `coindcx/api/data.py` 一致（`timestamp` 秒级）；`merge_oi` 保留 `None`；`make_ws_adapter` 继承 `BaseBrokerWebSocketAdapter`、类名按 `broker_id.capitalize()+"WebSocketAdapter"` 设置（与 `okx`→`OkxWebSocketAdapter` 上游加载规则精确匹配），但 WS 推送的 `mode != 3` 数据不带 `oi`（只在 mode 3 塞 `oi`），且 mode 3 `oi` 用 `raw.get("oi", 0)` 在无 `oi` 时补 `0`；`make_quote` 的 `QUOTE_KEYS` 对缺省字段默认补 `0`（加密三源在 `fetch_quote` 中手动覆盖回真实 `oi`） | 手搓绕行待删改 | 公共缓存/对齐工具本身是复用（正面），但 `make_ws_adapter` 在 WS 推送中对 mode 1/2 丢弃 `oi`、对 mode 3 缺 `oi` 补 `0` 违反「OI 实时快照可用、缺数据不补零」；`make_order_api` 通过 `globals().update` 动态注入函数隐式副作用强，不如各插件显式导入共享只读拒绝函数直白。 |
| `brokers/_shared/contract_store.py`：`perp_oa_symbol`、`native_perp_symbol`、`contract_row`、`upsert_contracts`、`sync_crypto_perp_contracts` | 直接向上游 `database.symbol` `SymToken` 表写入/合并合约（走原生合约表），`instrumenttype` 用 `"PERPFUT"` 与上游 `coindcx/database/master_contract_db.py` 原生命名完全一致（正面）；但 `contract_row` 把 `BTCUSDT` 改写为 `BTCUSDFUT` 而 `brsymbol` 保留原始（OKX 的 `brsymbol` 是 `BTC-USDT-SWAP`），`okx/api/data.py` `inst_id` 又自行把 `BTCUSDFUT` 拼回 `BTC-USDT-SWAP`；`upsert_contracts` 删除条件判断 `obj.instrumenttype == "perpetual"`（小写），而插入的是 `"PERPFUT"`（大写），清理条件永不命中成为死逻辑 | 手搓绕行待删改 | 原生 `coindcx` 命名约定本就是 `BTCUSDFUT` + `instrumenttype="PERPFUT"`，故 `perp_oa_symbol` 方向符合上游，但 `upsert_contracts` 的大小写清理死代码、以及 `cnhistory` 支持 `CRYPTO` 却直接用 `BTCUSDT`（与 binance 的 `BTCUSDFUT` 命名不一致）造成同所 symbol 双轨；应统一原生 `PERPFUT` 命名与清理条件。 |
| `brokers/_shared/binance_um.py`：`fetch_oi_history`、`archive_metrics_day` 与 `delta_est.py`、`order_data.py`、`transform_data.py`、`symbol_map.py` | `fetch_oi_history` 与 `delta_est` 被多券商复用；`order_data.py`/`transform_data.py` 为通用映射（`map_portfolio_data` 对无 `avg` 时 `ltp or avg` 会把缺价按成本价估值补 0 盈亏，`pnl` 缺省补 `0.0`）；`delta_est._default_root` 独立选目录 | 符合原生 | 共享映射模块本身是去重方向正确的承接，但 `map_portfolio_data` 的 `ltp` 缺省回落 `avg` 计算 `pnlpercent=0.0` 属估值补零边缘行为（主要影响公共源只读占位查询，风险低）；`delta_est` 目录基准应与 K 线缓存库统一。 |
| `scripts/openalgo-payload.mjs`：`mergeEnvText` 与 `CUSTOM_BROKERS`、`REMOVED_BROKERS` | `mergeEnvText` 从 `.sample.env` 剔除 `FLASK_PORT` 行、并入 7 个自建券商到 `VALID_BROKERS`、剔除 `REMOVED_BROKERS`（`baostock` 等 8 个名称在上游 `broker/` 目录与 `VALID_BROKERS` 中本就不存在，剔除为空操作），**未修改 `.env` 中的 `HOST_SERVER = 'http://127.0.0.1:5000'`**，也未写入 `HOST_SERVER` 运行时对齐机制 | 手搓绕行待删改 | `VALID_BROKERS` 合并与剔除死配置属于转换承接必需（但剔除上游本不存在的 broker 是无效冗余代码）；真正根因是保留了写死 5000 的 `HOST_SERVER`，而后端实际监听 `openalgo_start.py` `free_port()` 分配的随机端口，导致 `default_redirect_url` 与 `HOST_SERVER` 拼出的 OAuth 回调地址全部指向错误端口。 |
| `scripts/openalgo-payload.mjs`：`buildOpenAlgoRuntime`（复制 `brokers/` 循环、`uv pip install --target` `tqdeps`/`gmdeps` 段、`agplTag` 注入段） | 把种子 `brokers/` 下所有目录（含 `_shared`）复制进 `app/broker/`（标准插件目录承接，符合上游插件发现方式）；但依赖安装不写入上游 `requirements.txt` 或原生依赖清单，而是用 `uv pip install --target ... --no-deps` 手工罗列 `tqsdk`/`gm` 及其传递依赖到 `tqdeps`/`gmdeps` 目录；前端构建后在原生 web `dist/index.html` 注入 `position:fixed` 右下角 `agplTag` 外链（`target="_blank"`） | 手搓绕行待删改 | 用 `--no-deps` 手工枚举传递依赖绕过 `requirements.txt`/依赖解析器（违反 AGENTS.md「不绕开既有 requirements.txt 另取真相」），tqsdk 依赖树变动时易漏包或版本冲突；原生 web `agplTag` 在普通浏览器打开时走裸 `target="_blank"`（桌面 WebView 里非 `srcdoc` 页不保证走 `system.openExternal`）。 |
| `scripts/openalgo-payload.mjs`：`patchOpenAlgoNativeDataRoutes` —— `utils/constants.py`（`VALID_EXCHANGES`、`SUPPORTED_INTERVALS`、`CRYPTO_BROKERS`、`FNO_EXCHANGES`）与 `restx_api/data_schemas.py`（`F_AND_O_EXCHANGES`）补丁 | 向上游 `VALID_EXCHANGES` 加 `SH/SZ/BJ/SHFE/DCE/CZCE/CFFEX/INE/GFEX`（上游 `data_schemas.py` 全部 `OneOf(VALID_EXCHANGES)` 自动放行这些交易所，无需另改 schema）；向上游 `FNO_EXCHANGES` 加国内期货 6 所；向 `CRYPTO_BROKERS` 加 3 个加密源；向 `SUPPORTED_INTERVALS` 加 `"aggTrades"` | 转换承接必需 | `VALID_EXCHANGES`、`FNO_EXCHANGES`、`CRYPTO_BROKERS` 属需求明令短接/扩展的上游白名单，走原生常量一次放行全部 `OneOf(VALID_EXCHANGES)`（`data_schemas.py` 锚点 `F_AND_O_EXCHANGES` 补丁仅影响期权链等查询，合理）；唯独 `"aggTrades"` 塞进 `SUPPORTED_INTERVALS` 属把伪 K 线周期混入标准 interval 枚举（上游锚点 `utils/constants.py:SUPPORTED_INTERVALS` 与 `services/intervals_service.py` 按 `timeframe_map` 过滤，`cnhistory` 的 `TIMEFRAME_MAP` 不含 `aggTrades`，故原生 `/api/v1/intervals` 不会展示它，但直接传 `interval=aggTrades` 可绕过周期白名单进入伪 K 线分支）。 |
| `scripts/openalgo-payload.mjs`：`patchOpenAlgoNativeDataRoutes` —— `utils/broker_keys.py`（`resolve` 伪造空 key `BrokerKeys`）与 `blueprints/broker_config.py`（`configured` 恒 True） | 在 `utils/broker_keys.py` `resolve` 的 `if stored is None or not stored.api_key:` 处对 `("cngm","cnhistory","cnquotes","binance","okx","bybit")` 伪造 `BrokerKeys(source="public", api_key="", redirect_url=default_redirect_url(broker))`；`broker_config.py` 把这 6 个 broker 的 `configured` 恒置 True（`cntqsdk` 不在伪造列表内，要求真实账号密码） | 手搓绕行待删改 | 上游 `keys_for_login`/`resolve` 以「有无已存 API Key」判断券商是否已配置凭据；为免 key 登录而伪造 `source="public"`、`api_key=""` 的 `BrokerKeys` 对象（上游 dataclass 语义 `source` 只有 `env`/`saved`），污染了 `configured_brokers()`、`keys_for_login()` 等所有消费 `resolve` 的原生逻辑，下游只能靠更多补丁兜底。免 key 源应通过原生免密登录类型或 `authenticate_broker` 直接处理，不伪造凭据对象。 |
| `scripts/openalgo-payload.mjs`：`patchOpenAlgoNativeDataRoutes` —— `utils/broker_setup_guide.py`、`blueprints/brlogin.py`（`elif broker in (...)`）、`utils/broker_login.py`（`CALLBACK_START_BROKERS`） | 三处配套把 7 个自建券商全部设为 `"sign_in": "saved_keys"` 并塞进 `CALLBACK_START_BROKERS`（使 `login_url` 返回相对路径 `/<broker>/callback`），并在 `_broker_callback` 通用分支前插入 `elif broker in (...7个): auth_token, error_message = auth_function(None)`，再在 `brlogin` 通用成功路径调 `_complete_login` | 转换承接必需 | 上游登录状态机要求：①`CALLBACK_START_BROKERS` 使 `login_url` 指向服务端 callback 而非外部 OAuth 域；②`has_pending_login` 依赖 `session["broker_login"]` nonce（由 `/auth/broker/login` 的 `start_broker_login` 正常写入，合成补丁未破坏 `_open_login`），回调经 worker `sendNative` 携带 cookie 与 CSRF 时可通过；③`auth_function(None)` 分支调用各 `authenticate_broker` 签名均为 `code=None`，契约匹配。属于把自建券商接入原生登录状态机的转换承接（尽管与上一项伪造 `BrokerKeys` 耦合）。 |
| `scripts/openalgo-payload.mjs`：`patchOpenAlgoNativeDataRoutes` —— `services/history_service.py`、`quotes_service.py`、`depth_service.py` 跳过 `validate_symbol_exchange` 主合约表校验 | 上游 `validate_symbol_exchange` 同时检查 `exchange in VALID_EXCHANGES` 和 `get_token(symbol, exchange)` 非空；补丁对 7 个自建券商改为只查 `exchange.upper() in VALID_EXCHANGES`（注意此处 `exchange` 未先 `.upper()` 赋回变量，仅右侧比较用大写，后续调用仍传原值），不查主合约表。`history_service.py` 对 7 个 broker 把缺 `oi` 列/NaN 保留为 `None`（`dtype=object`），符合「缺 oi 不补零」 | 手搓绕行待删改 | 跳过合约表查询后，主合约未下载或合约名错误时原生接口不再给出明确「合约不存在」错误，而是直接打到券商上游接口产生难懂报错；且 7 个 broker 的合约本就经 `master_contract_db.py` 写入 `SymToken` 表（具备查表条件），绕过校验既非必要也放大了 symbol 不一致问题（如 `cnhistory` 的 `BTCUSDT` vs `binance` 的 `BTCUSDFUT`）。保留 `oi` 为 `None` 的补丁则是需求明令的转换承接必需（上游 `history_service.get_history_with_auth` 强制把无 `oi` 列的补 `0`）。 |
| `scripts/openalgo-payload.mjs`：`patchOpenAlgoNativeDataRoutes` —— 日切绕过、前端常量表（`terminal.ts`、`useSupportedExchanges.ts`、`SymbolSearchDialog.tsx`）、`market_calendar_db.py`、`python_strategy.py`、`token_db_enhanced.py` 等补丁 | `utils/broker_keys.py` `_never_expires` 与 `utils/session.py` 把国内 4 源（`cngm/cntqsdk/cnhistory/cnquotes`）加入免 03:00 IST 日切（但 `cntqsdk` 在国内期货夜盘跨自然日交易与券商会话失效上并非永不失效，天勤会话本身会断）；`terminal.ts` 给期货所补 `NRML` product；`market_calendar_db.py` 补交易日历交易所 | 转换承接必需 | 国内 A 股/期货不适用印度 03:00 IST 日切，属 workspace 位置与本地市场规则承接必需的短接；但 `_never_expires` 把 `cntqsdk`/`cngm` 券商侧真实 token/连接失效也一并按「不过期」处理，掩盖了 `blueprints/auth.py` 对 `cntqsdk` 单独查 `tq_session.get_session` 的补偿逻辑（补丁链自我缠结）。 |
| `scripts/openalgo-payload.mjs`：`patchOpenAlgoNativeDataRoutes` —— `mcp/mcpserver.py` 补丁（`_lvpa_runtime_port`、`_lvpa_sync_host`、`__main__` 无 argv 分支内联解密代码、wrapper 内调 `_lvpa_sync_host()`） | 上游原生 `mcpserver.py` 强制要求命令行参数 `sys.argv[1]`（API key）与 `sys.argv[2]`（host），缺失即抛 `ValueError`；种子补丁在无 argv 时自行读 `openalgo-runtime.json` 的 `port`，并用 Fernet（`API_KEY_PEPPER` + `FERNET_SALT`，含硬编码 fallback 盐 `b"openalgo_static_salt"`）直接打开 sqlite `api_keys` 表取第一把 key 解密；`_lvpa_sync_host` 修改模块全局变量 `host` 并在每次工具调用 wrapper 里重读端口 | 手搓绕行待删改 | 直接手搓 Fernet 密钥派生并直读 `api_keys` 库表解密，复制了上游 `database/auth_db.py` 内部加密细节且绕开原生 argv/环境变量传参契约，还写死了硬编码 fallback 盐；MCP 后端地址动态对齐 `openalgo-runtime.json` 属需求承接需要，但不应在 `mcpserver.py` 里另写一套数据库解密与全局 `host` 热替换逻辑（原生 SDK 客户端已有 base_url/api_key 封装，且 `_lvpa_sync_host` 在多线程并发调用下改全局 `host` 存在竞态）。 |
| `scripts/openalgo-payload.mjs`：`patchOpenAlgoNativeDataRoutes` 整体结构与 `inlineOpenAlgoMiniAppBundle`、`writeSeedStamp` | 单个名为 `patchOpenAlgoNativeDataRoutes` 的函数集中塞入约 30 处跨后端、前端、数据库、MCP、auth 的字符串替换；`inlineOpenAlgoMiniAppBundle` 把种子 `style.css` 与上游 `app.css` 拼接、用构建 bundle 覆盖 `ui.js`、写 `seed-stamp.json` | 手搓绕行待删改 | 函数名严重失真且违反「同一关注点一处收敛」，散点字符串替换对上游源码文本极敏感；但 `ui.js` bundle 覆盖、`style.css` 拼接与 `seed-stamp.json` 哈希释放机制属 NSH 内置 MiniApp 原生释放契约（符合转换承接）。已核实全文**无** `/api/v1/orderflow`、**无** `18741`、**无**任何新增私有 Flask/FastAPI 路由。 |
| `scripts/openalgo-miniapp.mjs`：`miniappI18nPlugin`（`transform`、`tCall`、`__oaUseLocale` 注入头） | 用 `@babel/parser` 解析所有非测试 `.tsx` AST，把 `JSXText`、`TemplateLiteral`、`placeholder`/`title`/`aria-label` 静态文本按 `locales.json` 替换为 `window.app.t(__oaRowN, key)`，并在每个命中函数体首行插入 `__oaUseLocale(__oaLocaleSub, __oaGetLocale)`、在文件顶部注入 `window.app.onLocaleChange` 监听与 `useSyncExternalStore` hook；`locales.json` 达 14418 键，每次 transform 把命中的 `{en-US,zh-CN,zh-TW}` 三语词条**逐字内联**为各模块里的 `__oaRowN` 常量 | 手搓绕行待删改 | `window.app.t`/`onLocaleChange`/`locale` 确为 NSH `bridge_builder.rs` 原生机制（用它们合规），但需求明令「只扩词表，不自写前端注入替换脚本或另建多语机制」：本插件用 Babel AST 改上游全部 JSX 源码并自造 React 订阅 hook，且把词表重复内联进几十个 chunk（同一词条对象在多个 chunk 重复生成、14418 键全量打进产物），既非「只扩词表」，也漏掉非 JSX 字符串（toast/alert/动态 label）与 `.ts` 文件，导致中英混杂。 |
| `scripts/openalgo-miniapp.mjs`：`locationRewrites`、`openAlgoRouterPlugin`、`navBridgeCode`（`OpenAlgoNavBridge`、`__openalgoNavigate`、`openExternal`、`openOAuth`） | 把上游 `BrowserRouter` 换成 `MemoryRouter` 并把 14 处 `window.location.href = ...` 字符串替换为 `globalThis.__openalgoNavigate(...)`。`__openalgoNavigate` 对外部非 loopback URL 直接 `openExternal(u.href)`（经 `__openalgoOpenExternal` → `system.openExternal`）；对 `/auth/*`、`/dhan/initiate-oauth`、`* /callback` 用 `fetch(p)` 经 worker 请求后端，解析 `location` 头或 HTML 中 `window.location` 跳转；对回调类外部地址调 `openOAuth` 用 `system.openExternal` 打开并启动 focus/visibilitychange 监听轮询 `/auth/session-status`（10 分钟超时，`catch{}` 吞错） | 手搓绕行待删改 | `MemoryRouter` 与把 `window.location` 改路由属于 `srcdoc` 无真实路径下的转换承接（合理部分），但**券商登录跳转状态机被改写**：上游原生 `BrokerSelect` 是整页 `window.location.href = started.url` 在浏览器内完成 OAuth 并带着 callback Set-Cookie 跳回 `/dashboard`；种子改为「系统外部浏览器开 OAuth URL + 前端轮询 session-status」，导致外部浏览器 cookie 与 worker 内存 cookie jar 完全脱节（详见 7.4）。另：`openExternal` 对所有非 loopback URL 在 `__openalgoNavigate` 非回调分支直接调用而未检查 `system.openExternal` 失败回退，部分下载/报表路径只认固定正则前缀。 |
| `scripts/openalgo-miniapp.mjs`：`buildOpenAlgoMiniAppBundle`（vite `customIndicatorPlugin` 与构建配置改写） | 用 vite plugin 替换 `customIndicators.ts` 的 `import(urlOf(mod))` 为 `globalThis.__oaLoadCustomModule(...)`，并在 `entry.tsx` 用 blob URL `import()` 加载自定义指标；`seams.json` 对应给 `bridge_builder.rs` CSP 加 `blob:` script-src | 转换承接必需 | OpenAlgo 原生自定义指标机制是用户脚本经 HTTP URL 动态 `import()`；`srcdoc` 无同源 HTTP 服务器且 CSP 禁跨域脚本，改经 worker 拉取脚本内容后用 `blob:` URL `import()` 是保住原生自定义指标机制的最小承接（`seams.json` 的 CSP `script-src` 加 `blob:` 与此一一对应），未另造指标执行沙箱。 |
| `scripts/openalgo-miniapp-entry.tsx`：`BASE`、`useBridge`、`w.fetch` 替换、`BridgeXHR`、`BridgeEventSource` | `BASE = 'http://127.0.0.1/'` 仅作相对 URL 解析基准（非写死端口连接）；`useBridge` 把相对路径、`about:`（socket.io client 在 srcdoc 下生成的地址）与 loopback URL 导到 worker `call('http', params)`，非 loopback 的 `fetch` 直接走 `_origFetch`；`BridgeEventSource` 用 `http` `stream:true` 消费 worker `rpcEmit('stream', ...)` 流 | 符合原生 | 走 NSH `window.app.call` → `worker.call` → `worker.js` 导出的原生 RPC 通道（`bridge_builder.rs` 中 `window.app` 的 `_call` 原生定义），符合需求「走原生 `srcdoc`/`window.app` RPC 桥机制」。注意非 loopback `fetch` 受 `meta.json` `permissions.net.allow`（`http://127.0.0.1:*`）限制的 CSP `connect-src` 约束（外网直连会被 CSP 拦截），上游 OpenAlgo 前端正常只请求后端相对路径，不直接浏览器 fetch 券商外网接口。 |
| `scripts/openalgo-miniapp-entry.tsx`：`BridgeWebSocket`、`w.open`、document click 外链捕获、`openExternalUrl`、`__oaLoadCustomModule` | `BridgeWebSocket` 对 loopback WS 走 worker `wsOpen/wsSend/wsClose` 桥，非 loopback 走原生 `WebSocket`；`openExternalUrl` 优先 `w.app.system.openExternal(raw)`（原生 `bridge_builder.rs` 映射 `_rpc('system.openExternal')`）并回退 `window.open`；拦截 `<a>` 点击外链与 `window.open` 外部地址走 `openExternalUrl`；内部 loopback `window.open` 转 `http` 拉 blob 下载 | 符合原生 | 外链打开完全符合「桌面与远控均通过宿主原生 `system.openExternal` 打开并保持原目标地址」要求；WS 桥复用 `w.app.call` 原生 RPC，无私有窄桥端口。 |
| `scripts/openalgo-miniapp-entry.tsx`：`DocsOverlay`、`renderMarkdown`、`DocsLauncher`、`Host` | `DocsLauncher` 在右下角 `position:fixed` 渲染「Open documentation」「Disclaimer」「完整源码」「许可」四个入口按钮，`doc` RPC 从 `app/docs/` 读 Markdown 用自写轻量 `renderMarkdown` 展示；外链「完整源码」「许可」点击经 `openExternalUrl`（即 `system.openExternal`）指向 `https://github.com/1688mengdie/openlvpa`；`Host` 每 3 秒轮询 `/health/status` 显示离线/启动 banner | 符合原生 | 这是需求要求的文档与 AGPL 免责声明可见入口及后端状态提示，**不是**「启动/停止 OpenAlgo」悬浮控制窗；未见任何重复注入右上角窗口按钮或最小化/关闭按钮（宿主窗口按钮由 NSH 原生提供）。 |
| `crates/seams/edge/assets/openalgo/worker.js`：`runtimeInfo`、`envFlaskPorts`、`flaskPort`、`isOpenAlgo` | 端口候选依次来自 `openalgo-runtime.json` 的 `port`、`.env` `FLASK_PORT`、`process.env.FLASK_PORT` 与默认 `5000`；`isOpenAlgo` 请求 `/health/status` 校验 `body.serviceId === 'openalgo'` 防误连非 OpenAlgo 进程；`flaskCache` 缓存端口，请求失败或端口漂移时 `forceRefresh` 重探 | 符合原生 | 满足需求「后端地址按 `openalgo-runtime.json` 实际 `port` 解析对齐、不写死端口」（5000 仅作候选且经 `serviceId` 校验，不会把非 OpenAlgo 的 5000 服务误认）。全文无 `http.createServer`、`listen(`、`18741`，无自建 HTTP 代理监听。 |
| `crates/seams/edge/assets/openalgo/worker.js`：`cookies`（`Map`）、`storeCookies`、`jarHeader`、`csrf`、`sendNative`、`rawFetch` | worker 在内存 `Map` 维护会话 cookie，跨请求附 `Cookie` 头；非 GET/HEAD/OPTIONS 自动取 `/auth/csrf-token` 附 `X-CSRFToken`，遇 403/CSRF 400 重取 token 重试一次；同源 30x 最多跟随 3 跳，非同源 30x 原样返回（响应头剔除 `set-cookie` 但已先经 `storeCookies` 收入内存 jar）；`rawFetch` 对 `params.stream` 硬编码 3600000ms（1 小时）超时强制 abort | 转换承接必需 | 在 `srcdoc` 跨源 + 系统浏览器隔离下，worker 端 cookie jar + CSRF 是承接 Flask 原生 session/CSRF 的必要转换层；同源重定向跟随保留 Flask `/login` ↔ `/broker` 路由语义。其中 SSE/stream 1 小时硬超时（属 7.3 第 7 条待删改项）到期会静默断流（`clearTimeout` 在流结束后才调）；`is_ajax_request` 判定上 `http` 未强制给所有请求加 `X-Requested-With`，但 OpenAlgo 前端 `api/client.ts` 本身带 AJAX 头（登录失败走 `is_ajax_request` 分支）。 |
| `crates/seams/edge/assets/openalgo/worker.js`：`http` 中的 `withSessionApiKey` 注入段与 `http` 函数、`doc` | `http` 对 `POST /api/v1/*` 若 body 无 `apikey` 字段，调 `withSessionApiKey` 先 `GET /auth/session-status` 取 `data.api_key` 并塞进请求体 `apikey`；`doc(params)` 按白名单 key 读 `app/docs/` 下本地 Markdown 返回文本 | 手搓绕行待删改 | 上游 `frontend/src/api/client.ts` 与下单 hooks 本身从 `useAuthStore` 取 `api_key`（由 `AuthSync`/`syncBrokerSession` 填充），手动 API 调用也显式传 key；`worker.js` 在桥层偷偷给所有缺省 POST `/api/v1/*` 注入会话里的 API Key，使未携带 key 的调用绕过原生参数校验与 `QuotesSchema`/`HistorySchema` 的 `apikey` required 契约，掩盖前端状态同步 bug，且每次注入多一次 `/auth/session-status` 往返。`doc` 提供本地文档读取属文档入口转换承接。 |
| `crates/seams/edge/assets/openalgo/worker.js`：`defaultWsPort`、`backendWsUrl`、`wsOpen`、`wsSend`、`wsClose`、`ensureBackend` | `backendWsUrl` 只允许 loopback WS 目标，默认端口 `8765` 与上游 `.sample.env` `WEBSOCKET_PORT='8765'` 一致；`ensureBackend` 用 `spawn(python/python.exe, [openalgo_start.py], {windowsHide:true, detached:true, stdio:'ignore'})` 自启后端并最多轮询 60 秒；worker 模块导出 `http`、`doc`、`wsOpen`、`wsSend`、`wsClose` 等供 `window.app.call` 调用 | 符合原生 | `windowsHide: true` 与隐藏控制台要求一致；后端自启由 MiniApp 侧 `worker.js` 发起，不依赖 OpenBitFun MiniApp 控制链去启动 OpenAlgo 后端，符合需求分工。 |
| `crates/seams/edge/assets/openalgo/openalgo_start.py`：`free_port`、`prepare_runtime`、`ensure_keys`、`run_child`（`FLASK_PORT` 赋值与 `sio.run`） | `free_port()` 随机绑定空闲 loopback 端口，`run_child` 只设 `os.environ["FLASK_PORT"] = str(port)` 后 `sio.run(flask_app, host=os.getenv("FLASK_HOST_IP", "127.0.0.1"), port=port, use_reloader=False)`；**不更新 `os.environ["HOST_SERVER"]` 也不写回 `app/.env` 的 `HOST_SERVER`**；`ensure_keys` 复用上游 `utils/env_check` 生成 `APP_KEY`/`API_KEY_PEPPER`/`FERNET_SALT`；`run_child` 直接 import 并启动 `broker.cnhistory.hist1m.sync_1m.start_background()` | 手搓绕行待删改 | 后端监听随机端口而 `HOST_SERVER` 仍是 `.env` 里的 `http://127.0.0.1:5000`（上游 `utils/config.py` `load_dotenv(override=True)` 会用 `.env` 覆盖环境变量），这是外部 OAuth 回调与一切依赖 `HOST_SERVER` 生成绝对链接功能（密码重置邮件、MCP 默认 URL）断链的根因；`run_child` 硬编码 import `cnhistory` 私有模块启动后台同步线程，把特定券商插件耦合进全局后端启动入口。 |
| `crates/seams/edge/assets/openalgo/openalgo_start.py`：`supervise`、`_clean_child_env`、`launch`、`running_backend`、`write_runtime` | 用 Windows Job Object（`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`）托管子进程树，监听 `OPENLVPA_HOST_PID` 退出即杀子进程；`launch` 用命名 Mutex 防并发启动，先复用 `running_backend()` 健康实例，异常时才 `run_stop` 重启；启动日志写入 `logs/` 文件；stdout 打印「完整源码 (AGPL-3.0): https://github.com/1688mengdie/openlvpa」（正读文件确认为正常 UTF-8 中文，非乱码） | 符合原生 | 满足「不留孤儿进程、防多开、崩溃清理」进程纪律；`openalgo-runtime.json` 用临时文件 `os.replace` 原子写入 `port`，与 worker `runtimeInfo` 读取闭环一致。 |
| `crates/seams/edge/assets/openalgo/openalgo_stop.py`：`job_name`、`image_matches`、终止 supervisor/child 流程 | 按 Job Object 终止，并对进程句柄校验可执行文件路径等于本 MiniApp 目录下的 `python/python.exe`（`image_matches`）后才 `TerminateProcess`，最后删 `openalgo-runtime.json` | 符合原生 | 只杀本 MiniApp 自带解释器进程，不会误杀使用系统 Python 或其它路径 Python 的 MCP 会话，满足「MCP 会话保持稳定，不被 OpenAlgo 启停脚本无差别强杀」。 |
| `crates/seams/edge/assets/openalgo/ui.js`、`index.html`、`meta.json`、`locales.json` | 种子 `ui.js` 仅 `export {}`（由 `inlineOpenAlgoMiniAppBundle` 在合成期覆盖为上游 React bundle），`index.html` 为 `<div id="root">` 空壳（由上游 bundle 挂载），符合 NSH 内置 MiniApp 包结构；`meta.json` `permissions.node.enabled=true`、`host.open_external=true`、`net.allow=["http://127.0.0.1:*"]`、`version: 29`，`i18n` 字段只覆盖 MiniApp 名称/描述/标签三语；`locales.json` 含 `zh-CN`/`zh-TW`/`en-US` 三档 | 符合原生 | 资产格式、`meta.json` 权限与 `i18n` 元数据均符合 NSH 内置 MiniApp 契约；`meta.json` `version` 用于触发用户目录重释放，`seams.json` 中 `openalgo_user_path` 已保护 `db/data/log/logs/keys/strategies` 等用户数据。 |
| `crates/wiring/seams.json`：`src/miniapp/builtin/mod.rs` 中 `openalgo_user_path`、`ensure_runtime_synced` 与 MCP 合并条目；`src/miniapp/builtin.rs` 与 `src/miniapp/runtime.rs` 条目 | `openalgo_user_path` 在释放覆盖时保留用户目录（`db/data/log/logs/keys/strategies`），`ensure_runtime_synced` 对 `app_id=="openalgo"` 调 `seed_openalgo_runtime(&app_dir)`；启动默认 MCP 配置处合并 `lvpa_edge::quant_eco::default_openalgo_mcp_servers`；`builtin.rs` 把 `openalgo` 注册为 `BuiltinMiniAppBundle` 并把 `seed-stamp.json` 纳入 hash | 符合原生 | 全部走 NSH 原生内置 MiniApp 释放机制与用户数据保留机制；`default_openalgo_mcp_servers` 在原生 `mcp_servers` 默认配置注入点合并，满足「只补缺省、走原生 MCP 配置链」（具体默认 JSON 在 `crates/seams/edge/src/quant_eco.rs`，本轮范围外未逐行核）。 |
| `crates/wiring/seams.json`：`src/miniapp/bridge_builder.rs`（CSP `blob:`）、`src/ui/miniAppFrame.tsx` 与 `src/miniAppWindows.tsx`（`localeChange` 事件）、`src/spaceFrame.ts`（`openbitfun/request-locale`）、`src/miniapp/worker.rs`（drop 时清空 `pending`）、`src/miniAppWindows.tsx` 关于菜单外链 | `miniAppFrame.tsx` 与 `miniAppWindows.tsx` 在 locale 变化时向 MiniApp 发 `localeChange` 事件，使 `srcdoc` 收到 `localeChange` 并更新 `window.app` 内部 `_locale`（上游 `bridge_builder.rs` 监听 `event === 'localeChange'`）；`spaceFrame.ts` 使 `openbitfun/request-locale` 返回 `currentLocale()`；`worker.rs` 在 worker 退出时清空 `pending` 防挂起请求泄漏 | 符合原生 | 上游 `bridge_builder.rs` 原生已有 `onLocaleChange` 回调表与 `_locale` 状态，上游 `miniAppFrame.tsx` 是否完整转发 locale 事件由种子 seam 补齐，与原生 `window.app.t` 同一套机制，无另建多语桥；关于菜单外链走 NSH 原生 `openLink`。 |
| `scripts/sync-upstream.mjs` 与 `scripts/run-chain.mjs`：`compose`、`expand`、`landPayload`、`landSeams`、链式调用顺序 | `sync-upstream.mjs` 的 `compose` → `expand` 中先 `installOpenAlgoDependencies`（在 `openalgo` 独立目录 `npm ci` 与 Python 环境安装）并 `buildOpenAlgoRuntime`（OpenAlgo 原生运行时成品构建与补丁、独立打包到 `.lvpa/resources/miniapps/openalgo`），再 `landSeams`（OpenBitFun 侧 `inlineOpenAlgoMiniAppBundle` 把 bundle 写进 `builtin/assets/openalgo`）后 `applySeams`（落 `crates/wiring/seams.json`）→ `installProductDependencies`（OpenBitFun `pnpm install` 与前端构建）→ `sweepWork` 清理吸收树中间物；`run-chain.mjs` 一条命令调 `compose`，随后 `desktop:build`/`desktop:dev` 在 `.lvpa` 执行 `pnpm run <entrance>`，`desktop:build` 设 `OPENBITFUN_RELEASE_CHANNEL='beta'` | 符合原生 | OpenAlgo 依赖安装与构建和 `openbitfun` 解耦、独立原生构建一次；OpenAlgo 的 MiniApp 定制全部落 `openbitfun` 资产与合成脚本，不改 OpenAlgo 原料树；`desktop:build` 从成品 `.lvpa` 起到安装包落地。 |

### 7.3 手搓绕行待删改与缺口待补清单（按优先级排序）

**高优先级**

1. **[高] 外部 OAuth 回调端口与 cookie 断链根因** — 文件+符号：`crates/seams/edge/assets/openalgo/openalgo_start.py` `run_child` 与 `scripts/openalgo-payload.mjs` `mergeEnvText`。根因：`free_port()` 随机选端口而 `run_child` 只设 `FLASK_PORT` 不设 `HOST_SERVER`，`mergeEnvText` 保留 `.sample.env` 的 `HOST_SERVER = 'http://127.0.0.1:5000'`，上游 `utils/config.py` `load_dotenv(override=True)` 使 `default_redirect_url` 把所有外部 OAuth 回调拼到 5000，而后端实际监听随机端口，回调根本打不到当前后端实例。
2. **[高] MiniApp 自造 OAuth 跳转与轮询桥破坏原生 session/callback 状态机** — 文件+符号：`scripts/openalgo-miniapp.mjs` `navBridgeCode`（`OpenAlgoNavBridge`、`__openalgoNavigate`、`openOAuth`）与 `locationRewrites` 中 `/src/pages/BrokerSelect.tsx` 条目。根因：上游 `BrokerSelect` 以整页跳转完成 OAuth，系统浏览器持有 callback 写入的 Flask session cookie；种子把外部跳转改成 `system.openExternal` 到系统浏览器，而后续轮询 `fetch('/auth/session-status')` 走的是 `worker.js` 的独立内存 cookie jar（`cookies` Map），两份 cookie 容器永不相通，`openOAuth` 轮询永远看不到回调带来的登录态，且外部浏览器因自身无 OpenAlgo 登录 cookie 会在 `brlogin.py` `_broker_callback` 被重定向到 `/login`（详细断点链见 7.4）。
3. **[高] 对上游全部 TSX 做 AST 文本改写并自建 locale hook，违反「只扩词表」** — 文件+符号：`scripts/openalgo-miniapp.mjs` `miniappI18nPlugin`。根因：需求明令中文显示走内置 MiniApp 自带 i18n（`window.app.t`/`onLocaleChange` 确属 NSH `bridge_builder.rs` 原生机制）且「只扩词表，不自写前端注入替换脚本或另建多语机制」，当前 Babel AST 改写上游 `.tsx` 源码、注入 `__oaUseLocale` 订阅 hook、把 14418 键词表逐条内联为 `__oaRowN` 常量塞进各 chunk，既多写前端注入替换脚本又造成非 JSX 文案漏翻与包体膨胀。
4. **[高] `mcpserver.py` 私改内联数据库解密与全局 `host` 热替换** — 文件+符号：`scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes`（`mcp/mcpserver.py` 三段 `replaceOnce` 锚点 `from openalgo import api, ta\n`、`if len(sys.argv) < 3:` 与 `@functools.wraps(fn)` wrapper 段，符号 `_lvpa_runtime_port`、`_lvpa_sync_host`、`_lvpa_stdio_runtime_port`）。根因：MCP 配置文件缺 argv 时私用 Fernet 与硬编码 fallback 盐直解 `api_keys` 表取首条 key，复制上游内部密钥派生逻辑；`_lvpa_sync_host` 在每次工具调用 wrapper 中修改模块全局 `host`（并发竞态），MCP 子进程本身又是长驻进程无法随后端重启自然重连刷新。地址与 key 应经原生 MCP env/argv 配置或原生环境变量在启动/重连时对齐。
5. **[高] `broker_type` 全部错填 `IN_stock` 引发连环补偿补丁与凭据伪造** — 文件+符号：`brokers/{cngm,cntqsdk,cnhistory,cnquotes}/plugin.json`（`broker_type`）与 `scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes`（`utils/broker_keys.py` `resolve` 处伪造 `BrokerKeys(source="public", api_key="")`、`blueprints/broker_config.py` `configured` 恒 True、`utils/session.py` 日切绕过段）。根因：用错误的 `IN_stock` 类型加伪造空 key 凭据对象欺骗原生配置检查，导致 `resolve`/`configured_brokers` 语义失真、`cntqsdk` 既被排除在免 key 伪造外又在日切豁免里被特殊处理，补丁彼此缠绕。
6. **[高] 券商历史/快照服务整体绕过主合约表校验** — 文件+符号：`scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes`（`services/history_service.py`、`services/quotes_service.py`、`services/depth_service.py` 的 `validate_symbol_exchange` 锚点）。根因：7 个自建券商明明已往原生 `SymToken` 表写合约，却整体跳过 `get_token(symbol, exchange)` 检查，把错误合约与 symbol 格式不一致（`BTCUSDT` vs `BTCUSDFUT`）掩盖到上游请求阶段才报错；原生 `VALID_EXCHANGES` 扩充已足够放行交易所白名单。

**中优先级**

7. **[中] `Worker` 桥给所有 POST `/api/v1/*` 自动注入 `apikey` 且 SSE 硬编码 1 小时断流** — 文件+符号：`crates/seams/edge/assets/openalgo/worker.js` `withSessionApiKey`、`http`（调用 `withSessionApiKey` 处）与 `rawFetch`（`params.stream ? 3600000`）。根因：桥层隐式补齐请求体 `apikey` 掩盖前端 `AuthSync` 状态不同步，绕过原生 `apikey` 必填 schema 校验；`stream` 1 小时强制 abort 导致长连接行情/日志流每小时无提示中断。
8. **[中] 天勤私有协议包绕免费版 K 线根数上限，维护脆弱** — 文件+符号：`brokers/cntqsdk/api/data.py` `get_history` 内的私有请求函数（调用 `api._auth._has_md_grants`、`api._send_pack` 带 `aid:"set_chart"` 并直读 `api._data` 的代码段）。根因：直接耦合 tqsdk 私有内部协议与 `_data` 字典结构，tqsdk 升级即可能失效；且 `plugin.json` `broker_type` 为 `IN_stock` 与天勤会话生命周期不匹配。
9. **[中] 天勤实时 WS 推送丢 `delta`、改单非原子与平仓绕风控** — 文件+符号：`brokers/cntqsdk/streaming/cntqsdk_adapter.py`（推送 data 组装处）、`brokers/_shared/delta_est.py`（`_default_root`）与 `brokers/cntqsdk/api/order_api.py`（`close_all_positions`、`modify_order`）。根因：`record_tq_quotes` 落库的实时估算 `delta` 未进入 WS 推送字段，指标实时端拿不到主动买卖量；`close_all_positions` 直接 `api.insert_order` 绕过 `_place` 风控；`delta_est` 数据库目录与 K 线缓存目录解析基准不一致。
10. **[中] `aggTrades` 借道原生 K 线接口与 interval 白名单，破坏 OHLCV 契约** — 文件+符号：`scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes`（`utils/constants.py` `SUPPORTED_INTERVALS` 补丁段）与 `brokers/cnhistory/api/data.py` `BrokerData.get_history`（`interval == "aggTrades"` 分支）。根因：返回逐笔成交 DataFrame（OHLC 全填 price、多出 `trade_id`/`side` 等列、无 `delta`）充当标准 K 线响应，上游 `history_service.get_history_with_auth` 原样 `to_dict` 输出导致消费端按 K 线解析错乱；归档动作应复用原生后台任务或独立数据语义，不污染标准 K 线周期枚举。
11. **[中] 加密历史/OI 与券商后台任务耦合进启动钩子，且缺跨源故障切换** — 文件+符号：`crates/seams/edge/assets/openalgo/openalgo_start.py` `run_child`（`from broker.cnhistory.hist1m import sync_1m` 与 `start_background()` 段）、`brokers/cnhistory/hist1m/sync_1m.py`（`fetch_klines`、`sync_crypto_once`）、`brokers/binance/api/data.py`（`get_history`）、`brokers/_shared/binance_um.py`（`archive_metrics_day`）。根因：在后端启动入口硬编码 import 特定券商私有模块拉起后台 daemon 线程，非原生后台调度机制；Binance 不可达时 K 线直接抛错、OI 日归档对 404/异常静默跳过，未实现需求要求的「外网不可达时切可达官方公开数据源承接」。
12. **[中] 绕过 `requirements.txt` 用 `--no-deps` 手工拼依赖目录** — 文件+符号：`scripts/openalgo-payload.mjs` `buildOpenAlgoRuntime`（`uv pip install --target` 安装 `tqdeps` 与 `gmdeps` 段）。根因：手工枚举 tqsdk/gm 传递依赖并 `--no-deps` 安装，违反不绕开 `requirements.txt` 的规矩，版本升级或缺漏传递包时运行期才炸 ImportError。
13. **[中] `_shared` 与 `cnhistory`/`cnquotes` 的复制粘贴、吞错与缺 OI 补 0 回潮** — 文件+符号：`brokers/cnquotes/api/cn_common.py`（`fetch_klines_upstream`、`get_cached_history` 的 `except Exception` 段）与 `brokers/cnhistory/api/cn_common.py`（同名函数）；`brokers/{cnhistory,cnquotes}/api/cn_common.py` 的 `_fetch_tx_day`（`oi` 硬编码 `0.0`）；`brokers/cnhistory/streaming/cnhistory_adapter.py` 与 `brokers/cnquotes/streaming/cnquotes_adapter.py`；`brokers/cngm/mapping/order_data.py`（`map_portfolio_data`）；`brokers/_shared/http_feed.py`（`make_ws_adapter` 内 `raw.get("oi", 0)` 与 mode 1/2 不含 `oi` 段）及 `brokers/_shared/contract_store.py`（`upsert_contracts` 删除条件 `"perpetual"`）。根因：公共抓取层复制两份但 `cnquotes` 版吞异常降级、`cnhistory` 版重抛（行为分裂）；WS 轮询适配器在 mode 3 缺 OI 时补 `0`、mode 1/2 丢 `oi`；`upsert_contracts` 清理 `perpetual` 与实际写入的 `PERPFUT` 大小写不匹配导致死代码；跨券商重复映射与适配器违反单一真相。
14. **[中] `patchOpenAlgoNativeDataRoutes` 职责混杂且函数名误导** — 文件+符号：`scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes`。根因：函数名叫「DataRoutes」，实际含约 30 处认证、MCP、日切、前端常量、策略交易所等无关联补丁，审查与上游版本跟随极难定位；应按「数据契约白名单」「券商登录契约」「运行期端口契约」拆分收敛（或消减至必需最小集）。

**低优先级**

15. **[低] 原 web `dist/index.html` 注入的 `agplTag` 外链未走原生 `system.openExternal` 兜底，以及 `REMOVED_BROKERS` 无效清理** — 文件+符号：`scripts/openalgo-payload.mjs` `buildOpenAlgoRuntime`（`agplTag` 注入）与 `mergeEnvText`（`REMOVED_BROKERS`）。根因：`agplTag` 用裸 `<a target="_blank">` 而非在 web/宿主侧调 `system.openExternal`；`REMOVED_BROKERS` 列出的 8 个名称在上游 `.sample.env` `VALID_BROKERS` 中本就不存在，属无效代码，可删。
16. **[低] `cntqsdk` 会话「永不过期」豁免与 `_never_expires` 语义冲突** — 文件+符号：`scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes`（`utils/broker_keys.py` `_never_expires` 与 `utils/session.py` 把 `cntqsdk` 列入豁免的锚点）与 `blueprints/auth.py` 中 `session.get("broker") == "cntqsdk"` 特判段。根因：一边把天勤会话标为免日切永不超时，一边又在 `auth.py` 单独检查 `tq_session.get_session` 判断过期，两处补丁互相拉扯，应统一交给会话存活检查一处判定。

### 7.4 外部 OAuth 券商在种子现状下的断点

以外部 OAuth 型券商（如 `fyers`、`upstox`、`zerodha`、`pocketful`、`paytm`，即不在 `CALLBACK_START_BROKERS` 内、`utils/broker_login.py` `login_url` 直接返回 `https://...` 外部授权地址的券商）为例，从点击登录到回调逐步正读，断点共有四处（任一处在当前种子下都足以让登录失败）：

1. **第一断点：服务端生成的 `redirect_uri` 端口写死 5000，而后端实际监听随机端口**
   - `scripts/openalgo-miniapp.mjs` `locationRewrites` 把上游 `frontend/src/pages/BrokerSelect.tsx` 的 `window.location.href = started.url` 改为 `globalThis.__openalgoNavigate(started.url)`；上游 `BrokerSelect` 先经 worker `fetch('/auth/broker/login', {method:'POST'})` 调上游 `blueprints/auth.py` `start_broker_login`。
   - 上游 `utils/broker_login.py` `start_broker_login` 调 `_open_login`（把 `nonce` 写进当前 worker 会话的 `session["broker_login"]`、存 `broker_login_states` 表）与 `login_url(keys, state)`。`login_url` 用 `keys.redirect_url` 拼 `redirect_uri`；`keys.redirect_url` 来自 `utils/broker_keys.py` `resolve` 的 `default_redirect_url(broker)`（即 `os.getenv("HOST_SERVER") or "http://127.0.0.1:5000"` + `/<broker>/callback`）。
   - 由于 `openalgo_start.py` `run_child` 只设 `FLASK_PORT` 不设 `HOST_SERVER`，而 `mergeEnvText` 把 `HOST_SERVER = 'http://127.0.0.1:5000'` 留在 `.env` 中并被上游 `utils/config.py` `load_dotenv(override=True)` 强制载入，`redirect_uri` 被拼成 `http://127.0.0.1:5000/<broker>/callback`。用户在系统浏览器完成授权后，浏览器访问的是 **5000 端口**，而真正的后端跑在 `free_port()` 选的随机端口（且已写入 `openalgo-runtime.json`）上 —— 回调请求打到空端口或另一旧实例上直接失败。

2. **第二断点：`__openalgoNavigate` 对 `https://` 直链分支根本不走 `openOAuth` 监听**
   - `start_broker_login` 返回的 `started.url` 若是 `https://kite.zerodha.com/...` 或 `https://api.upstox.com/...`（非 loopback、不以 `/` 开头），`navBridgeCode` 中 `__openalgoNavigate` 在前面的 `if (!internal) { openExternal(u.href); return; }` 分支就**直接打开外部链接并 return**，根本不会走到后面的 `openOAuth(lu.href)`。
   - 结果是：既没有外部回调可达（断点 1），也没有启动 `openOAuth` 的 focus/`visibilitychange` 监听与 `/auth/session-status` 轮询；用户在外部浏览器授权完跳回失败页，MiniApp 页面仍停留在 `/broker` 选券商页，无任何回调后跳转逻辑触发。
   - 只有 `CALLBACK_START_BROKERS`（回调路径是 `/<broker>/callback`）或 `dhan`（`/dhan/initiate-oauth`）才会先经 worker `fetch` 拿到 302 `location` 头再进 `openOAuth`，启动轮询监听。

3. **第三断点：即便 `redirect_uri` 改对端口，外部系统浏览器里的回调 cookie 与 worker 内存 cookie jar 隔离，过不了 `_broker_callback` 与 `verify_broker_return`**
   - `worker.js` 用模块级 `const cookies = new Map()`（`storeCookies`/`jarHeader`）保存 Flask session cookie；`srcdoc` 页面的所有 `fetch` 都经 worker 发出，登录 OpenAlgo（账号密码登录拿 `"user" in session`）的 cookie 存在 **worker 进程的内存 Map** 里。
   - 而 `openOAuth` 通过 `system.openExternal(href)` 把 OAuth URL 交给**系统外部浏览器**打开；该外部浏览器从未通过 worker 登录过 OpenAlgo（它的 cookie jar 里没有 `session` cookie，或即便带上了 callback 响应新 Set-Cookie 也只写进外部浏览器的 cookie store）。
   - 外部浏览器打到 `/<broker>/callback` 时，上游 `blueprints/brlogin.py` `_broker_callback` 检查 `"user" not in session`：除 `compositedge`/`iiflcapital` 特例外，一律执行 `return redirect(url_for("auth.login"))`，直接跳回 OpenAlgo 登录页，根本走不到 `auth_function(code)`。
   - 退一万步，即便外部浏览器带着有效 `user` cookie 到达回调，`blueprints/brlogin.py` `_broker_callback` 对非 `STATE_BROKERS` 券商执行 `has_pending_login(broker)`（`utils/broker_login.py`）要求 `session["broker_login"]` nonce 匹配：外部浏览器的 cookie 是先前从别处拿到的，若 nonce 不一致同样抛 `BrokerLoginRefused`；而 `_claim_login` → `utils/auth_utils.py` `handle_auth_success` 在 `is_ajax_request()` 为假（外部浏览器普通跳转）时返回 `redirect(url_for("dashboard_bp.dashboard"))`，该跳转发生在**外部浏览器**里而非 `srcdoc` 内。

4. **第四断点：`openOAuth` 的完成检测在 worker cookie jar 下注定轮询超时（10 分钟静默失败）**
   - `openOAuth` 的 `check` 用 `fetch('/auth/session-status', { credentials: 'include' })`，该请求被 `scripts/openalgo-miniapp-entry.tsx` 的 `w.fetch` 拦截（同源相对路径满足 `useBridge`）并经 `worker.js` `http` → `sendNative` 发出，附带的只是 **worker 内存 `cookies` Map** 里的旧 cookie。
   - 外部浏览器里完成的登录写入的 Flask session 变更（`session["broker"] = broker`、`logged_in=True` 等）随 `Set-Cookie` 只回了外部浏览器，`worker.js` 的 `storeCookies` 收不到外部浏览器的响应头；后端 Flask session 是客户端签名 cookie 制（非服务端集中 session 存储），所以 worker 用旧 cookie 请求 `/auth/session-status` 得到的 `logged_in` 永远不变。
   - 同时 `openOAuth` 的 `check` 体内用 `catch {}` 吞掉一切异常、`setTimeout(() => stopAuthWatch(), 600000)` 在 10 分钟后无声停止监听，用户只看到页面卡在 `/broker` 没有任何报错提示。
