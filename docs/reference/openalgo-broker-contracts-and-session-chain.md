# OpenAlgo 券商契约、登录会话链与 OpenBitFun MiniApp 桥接技术说明

## 1. 取证基线

- **取证核对日期**：2027-01-02（UTC+8）。
- **原料 `openalgo`（只读）**：声明分支 `main`；本机实际检出 HEAD commit `66e7318a2b836fa2342a71421319bd35e680cced`（工作树干净），本地路径 `E:/lvpa-baselines/openalgo`；只读 `fetch` 核对远端 `origin/main` 已 force-update 至 `2d5915e8dc6a0e77eb8083993a4cbe8b0bee0b7b`（本地相对该远端为 8 落后、1 独有），两提交间 `git diff --name-only` 非 `frontend/dist/` 文件差异为空（差异仅限 `frontend/dist/` 构建资源哈希改名与 `index.html`），故本文 A–D 及登录/history 后端与前端源码契约按实际检出 `66e7318` 正读且不受该 force-update 影响；正式展开时仍由 `authoritativeCommit()` 按 `main` 最新 SHA 取料。
- **原料 `openbitfun`（只读）**：分支 `main`，commit `3dab058366d460e6ec142852211cc2a9bebefc6f`，本地路径 `E:/lvpa-baselines/openbitfun`；上游仓 `https://github.com/GCWing/BitFun.git`。
- **吸收树分支声明**：种子 `scripts/absorbed-sources.json` 声明 `openbitfun`（`https://github.com/GCWing/BitFun.git`）与 `openalgo`（`https://github.com/marketcalls/openalgo.git`）均跟踪 `branch: "main"`（也支持 `commit` 精确 SHA 声明）。第①步取料由 `scripts/sync-upstream.mjs` `compose()` → `expand()` → `ensureTrees()` → `take()` → `cloneSource(project, at, environment)` 执行：
  - 权威 commit：声明 `commit` 时取其精确 SHA；声明 `branch` 时 `authoritativeCommit()` 先对 `project.url` 执行 `git ls-remote <url> refs/heads/<branch>`（每候选最多 2 次、单次 20s 子进程超时），失败再查官方 GitHub REST API `https://api.github.com/repos/<owner>/<repo>/commits/<branch>`（15s `AbortSignal.timeout`），全失败直接报错退出，绝不采信镜像自身 `ls-remote` 当最新 `main`。
  - 候选顺序与校验：仅对 `https://github.com/` URL 按序尝试官方原地址与前缀 `https://gh-proxy.com/`、`https://ghproxy.net/`（`https://ghfast.top/` 实测本机 DNS 解析失败，未列入），非 GitHub URL 只走原地址；每次尝试前删除并重建临时目录（`at = .work/<id>`），统一带 `-c http.version=HTTP/1.1 -c http.lowSpeedLimit=1024 -c http.lowSpeedTime=45` 做 `--depth 1 --single-branch` 浅克隆（子进程超时 90s，`windowsHide: true`，超时用 `taskkill /pid <pid> /T /F` 杀整棵 git 进程树）；检出 HEAD 不等于权威 commit 时对该候选 URL 尝试 `git fetch --depth 1 <url> <sha>` 并 `checkout --detach <sha>`，最终 `git rev-parse HEAD` 精确等于权威 SHA 才保留目录并返回，否则删除该次目录再重试/换下一候选，全部失败抛错。
  - 子进程与清理：git 调用统一走模块内 `runGit()`（`spawn` 注入单次 `GIT_TERMINAL_PROMPT: '0'`，不改全局 git 配置/系统代理/用户环境）；`compose()` 的 `finally` 仍由 `sweepWork()` 递归删除 `.work/`，展开后不留取料中间物。
- **种子 `openlvpa`**：分支 `fix/45-miniapp-broker-agent`，上游仓 `https://github.com/1688mengdie/openlvpa`，定版核对基线 commit `aa17d803`（含其后 `HOST_SERVER` 归一化与 worker 超时收敛改动）；本文涉及种子侧的结论均按该分支已落盘源码逐文件正读核实。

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
     - `Sessions and Reconnection` 小节明确：「Application sign-in and broker-token validity are separate.」（应用密码登录态与券商 token 有效性分离）；「A login begun before logout, password change or a change to its broker keys cannot complete afterward.」（登录发起之后若发生登出、改密或该券商 keys 变更，该次进行中的登录不得再提交落库）——这直接印证 `utils/auth_utils.py` `_commit_refusal(username, broker)` 拒绝在途登录是上游原生安全契约（详见 8.3）。

7. URL：`https://docs.openalgo.in/api-documentation/v1/data-api/history.md`
   - 实际 H1 标题：`History`
   - 核实到的关键契约事实：
     - `POST /api/v1/history` 上游原生 `HistorySchema` 含七个字段：`apikey`、`symbol`、`exchange`、`interval`、`start_date`（`YYYY-MM-DD`）、`end_date`、`source`（可选默认 `api`）；种子合成另向 `HistorySchema` 增补可选 `data_type`（`OneOf(["bars", "aggTrades"])`，见 5.5.2 与 5.5.3），未传或传 `"bars"` 时走原生 K 线逻辑。除这些声明字段外多传任何未声明字段返回 HTTP 400，`source` 写 `broker` 也返回 400。`source: "db"` 读本地 Historify/DuckDB 存储，无数据时返回 404 并提示先用 Historify 下载。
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
  - 通用 OAuth 分支（`else`）：`code = request.args.get("code") or request.args.get("request_token")`，调用 `auth_function(code)`，期望二元组 `auth_token, error_message = auth_function(code)`。种子的 7 个自建券商（`cngm`、`cntqsdk`、`cnhistory`、`cnquotes`、`binance`、`okx`、`bybit`）均不在 `brlogin.py` 的任何专门 `elif` 分支中，全部落入该通用 `else` 分支；它们的 `authenticate_broker(code=None)` 均接受 `code=None` 并返回 `(auth_token, error_message)` 二元组。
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
  - OI 上游补零冲突（重要）：`services/history_service.py` 在插件返回的 DataFrame 缺少 `oi` 列时会直接执行补列 `df["oi"] = 0`（官方 History 文档亦写明「`oi` Always present; `0` when the instrument or broker has none」）。对自建的 `cngm` 等有真实持仓量数据源，插件应在 `data.py` 中直接输出真实 `oi` 列（带真实持仓量时不触发服务层补零）；而需求中「缺真实数据不补零、不伪造」针对无 `oi` 场景的上游默认补零行为，种子已通过 `patchOpenAlgoNativeDataRoutes` 对该处合成补丁按 7 个自建源放行 `None` 留空（见 7.2.2 第 4 项），其余上游券商保持原生行为。同理，`get_quotes`/`get_market_depth` 的上游参考实现也用 `0` 作为缺省值，自建券商应避免用 `0` 冒充缺失的真实行情/持仓量。

### 3.4 `api/funds.py`、`api/margin_api.py`、`api/gtt_api.py`

- `api/funds.py`：必需 `def get_margin_data(auth_token)`（`zerodha`、`angel`、`coindcx` 三家签名一致）。
  - `services/funds_service.py` 调 `broker_module.get_margin_data(auth_token)`，然后原样包装为 `(True, {"status": "success", "data": funds}, 200)`。注意服务层不检查 `funds` 是否为空字典就直接报 `success`：`broker/zerodha/api/funds.py` 在 HTTP 异常、券商返回 `status == "error"` 或字段 `KeyError` 时捕获并返回 `{}`，此时 `/api/v1/funds` 仍会返回 HTTP 200 且 `data: {}`。自建券商若希望「缺真实数据不冒充成功」，不应沿用静默返回 `{}` 的写法，应抛出异常（服务层捕获后返回 HTTP 500 `{"status":"error","message":str(e)}`）或遵循明确的错误路径。
  - 标准资金字典五个字符串键（`zerodha` 正常返回格式化为两位小数字符串）：`availablecash`（可用现金）、`collateral`（抵押品价值）、`m2munrealized`（未实现盈亏/浮动盈亏）、`m2mrealized`（已实现盈亏）、`utiliseddebits`（已用保证金/占用资金）。
无真实值的可选项经 `_fmt(None)` 给 `None`（不补 `'0.00'`），缺 `account_id`、`get_cash` 失败或无可用资金字段时抛 `RuntimeError`；`cntqsdk` 映射账户 `available`/`margin`/`float_profit`/`close_profit`/`collateral` 等真实字段（经 `clean_float` 非有限值给 `None`），两源模块入口函数名均为 `get_margin_data(auth_token)`。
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
  当目标券商属于 crypto 券商（或环境变量 `DISABLE_SESSION_EXPIRY=true` 使 `is_session_expiry_disabled()` 为真）时返回 365 天有效期；否则计算到 IST（`Asia/Kolkata`）时区下一个 `SESSION_EXPIRY_TIME`（默认 `"03:00"`）的秒数。`utils/session.py` 的 `set_session_login_time()` 把当前 UTC ISO 时间写入 `session["login_time"]`。种子合成将 `cngm`、`cntqsdk`、`cnhistory`、`cnquotes` 四个国内源纳入 `utils/broker_keys.py` `_never_expires` 与 `utils/session.py` `is_session_expiry_disabled`、`get_session_expiry_time` 的免 IST 日切分支，使国内源会话有效期按 365 天档处理（`is_session_valid` 的登录时间、撤销标记等其余校验仍照常执行）。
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
- 种子 7 个自建券商均不在 `CALLBACK_START_BROKERS`、`STATE_BROKERS` 或 `login_url` 的专门券商 `if` 分支内，`login_url(keys, state)` 对它们走函数末尾兜底 `return f"/{broker}/callback"`，返回相对路径 `/<broker>/callback`。整条发起与回调链不扩充 `CALLBACK_START_BROKERS`、不改 `brlogin.py` 分支，完全复用原生 `_open_login`、`has_pending_login` 与通用 `else` 分支。
- 与登录凭据解析相关的最小转换集中在 `utils/broker_keys.py` `_resolve_or_refuse` 与 `pin_keys_for`（不改 `resolve` 函数本体）：当 `resolve(broker)` 返回 `None` 且 `broker` 属于 6 个免密钥源（`cngm`、`cnhistory`、`cnquotes`、`binance`、`okx`、`bybit`）时，`_resolve_or_refuse` 为本次登录上下文返回一个临时空凭据 `BrokerKeys(broker=broker, source="public", api_key="", api_secret="", api_key_market="", api_secret_market="", redirect_url=default_redirect_url(broker))`，在 `pin_keys_for` 跨券商 pin 分支中当 `resolve(broker)` 为 `None` 时仅对上述 6 源返回 `True`（同 broker 或未发布新 key 的原生分支保持原样），避免已登录公共源读取会话 token 时因无已存 key 被拒。`cntqsdk` 不在该 6 源名单内，必须经原生 Broker Configuration 页保存快期账号到 `api_key`、密码到 `api_secret`（上游 `database/broker_keys_db.py` `save_broker_keys` 要求首次保存 `api_key` 非空），`auth_api._credentials()` 读取 DB keys 或环境变量。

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

另外，用户在 OpenAlgo 界面保存的券商 API key / secret / `redirect_url` 存于 `database/broker_keys_db.py`（`broker_keys` 表），docstring 说明其加密密钥同样由 `API_KEY_PEPPER` 与 `FERNET_SALT` 派生（HMAC-SHA256 / PBKDF2 体系），读取时经 `resolve(broker)` 组装为 `BrokerKeys`。因此 `app/.env`（含 `FERNET_SALT`、`API_KEY_PEPPER`）必须与 SQLAlchemy 主库 `app/db/openalgo.db`（上游默认 `DATABASE_URL='sqlite:///db/openalgo.db'` 相对后端工作目录 `<MiniApp根>/app` 解析）配对保留，换盐或换 pepper 会导致历史密文 `decrypt_token` 返回 `None` 而需重新登录。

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
   - 种子合成对该组件的两处最小调整（`scripts/openalgo-payload.mjs` 与 `scripts/openalgo-miniapp.mjs`）：① 登录按钮渲染条件由 `broker.configured` 放宽为 `broker.configured || ['cngm','cnhistory','cnquotes','binance','okx','bybit'].includes(broker.id)`，使 6 个免密钥源在未预存 key 时即可点击登录（`cntqsdk` 仍需先配置账号密码，不放宽 `configured`）；② `window.location.href = started.url` 改写为 `globalThis.__openalgoBrokerLoginUrl(started.url)`，交由 MiniApp 页面桥函数按相对路径/外部跨源分流处理（见 6.5.2）。
   - 登录失败的回调响应：`handle_auth_failure` 与外部 GET 回调被拒绝时的 `_refuse_login` 重定向到 `/broker?error=<code>&broker=<broker>`（`login_error_address` 生成，默认 code 如 `login_failed` 或 `login_not_started`），`BrokerSelect` 页面读取 query 中的 `error` 展示错误横幅；若失败来自 OpenAlgo 自己的表单 POST（`from_our_form` 为真），`_refuse_login` 返回 JSON `{status: "error", code, message}`（HTTP 400/403），由表单页面读取提示。

### 4.7 两种运行形态下 OAuth 回调与 session cookie 行为总结（仅基于 OpenAlgo 代码事实）

本小节区分「浏览器直接打开后端页面」与「OpenAlgo 页面嵌入 `srcdoc` MiniApp（或跨源 iframe）」两种形态，只陈述 OpenAlgo 代码对导航上下文、`SameSite`、CSRF 与 `state` 的确定依赖；OpenBitFun 侧原生桥接机制与交接链路见第 6 节（尤其 6.5、6.6）。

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
3. **后端自身能提供的确定性保障边界**：从 OpenAlgo 后端代码看，唯一不依赖 iframe 内 session cookie 即可通过回调校验的机制是 `STATE_BROKERS` 的 DB `state` 记录匹配（以及 `compositedge`/`iiflcapital` 的无 `user` 入口补写逻辑），但它**不能解决 session cookie 种下/携带本身在跨站 iframe 中被 `SameSite=Lax` 或第三方 cookie 策略拦截的问题**。因此，在 `srcdoc` MiniApp 形态下要让 OAuth 完整流程可靠工作，回调导航与 session 建立必须落在与后端可达地址同源的系统浏览器顶层窗口中完成，绝不能把回调放进 `srcdoc` iframe。跨 OpenBitFun 桥接的完整原生走通契约（系统浏览器顶层窗口打开后端可达 Web 入口，其 `HOST_SERVER`/`REDIRECT_URL` 指向后端真实监听端口且对发起设备可达；桌面本机用 `http://127.0.0.1:<真实port>`，远控手机改用可达局域网/域名基址且券商后台回调地址同步一致；发起登录与 `/<broker>/callback` 在同一系统浏览器 cookie 容器内完成；随后 MiniApp worker 经 `/auth/broker/resume`（worker 缺 `user` 时先 `/auth/login` 建 session）与 `/auth/session-status` 同步取得 `logged_in` 会话与 `api_key`，后续 `/api/v1/*` 用 `apikey` 调用）见 6.5.3 与 6.6 统一结论。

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
  # 种子成品另加（上游原文无此行）：
  data_type = fields.Str(required=False, validate=validate.OneOf(["bars", "aggTrades"]))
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

种子成品中的常量扩充结果（由合成阶段 `patchOpenAlgoNativeDataRoutes` 写入 `app/` 源码，原料树本身不变）：
- `VALID_EXCHANGES` 在原生 14 项上增加 `SH`、`SZ`、`BJ`、`SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX` 共 9 个国内交易所，全部 `OneOf(VALID_EXCHANGES)` schema 随之放行；前端 `FALLBACK_EXCHANGES` 同步加入这 9 所。
- `FNO_EXCHANGES` 与 `data_schemas.py` 的 `F_AND_O_EXCHANGES` 增加国内期货 6 所（`SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX`），前端 `FNO_CODES` 同步加入这 6 所；`CRYPTO_BROKERS` 增加 `binance`、`okx`、`bybit`。
- 原生 `validate_symbol_exchange`（校验 `VALID_EXCHANGES` 并查询 `get_token(symbol, exchange)` 主合约表）保持原样执行，不跳过合约表校验；前端 `terminal.ts` 的 `DERIVATIVE_EXCHANGES`、产品类型映射（6 个国内期货所返回 `['NRML', 'MIS']`）、`SymbolSearchDialog.tsx` 交易所分组、`market_calendar_db.py` 交易日历与交易时段（期货所 `09:00–15:00` CST、沪深北 `09:30–15:00` CST）、`python_strategy.py` 交易所选项及 `token_db_enhanced.py` 的 FUT 品种过滤同步承接国内交易所。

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

- `SUPPORTED_INTERVALS` 原生共 23 项（上面代码块逐项列出），**不包含 `aggTrades`**；种子合成不修改 `SUPPORTED_INTERVALS`，因此 `/api/v1/history` 与 `HistorySchema` 不接受 `aggTrades` 作为 K 线周期。逐笔成交不借用 K 线周期参数：通过 `POST /api/v1/history` 的可选参数 `data_type="aggTrades"`（HTTP 入口）或本地 Python 函数 `get_agg_trades`/`query_agg_trades` 读取（见 5.5.3）。
- 消费处：
  - `restx_api/data_schemas.py` 的 `HistorySchema` 等：`interval` 字段 `validate.OneOf(SUPPORTED_INTERVALS)`，因此 HTTP 请求传不在列表里的 `interval`（例如 `"7m"`、`"aggTrades"` 或 `"1d"` 小写）会在 schema 层直接 400（`"1d"` 不是合法值，日线是 `"D"`）。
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
   - 数据库文件路径由常量 `HISTORIFY_DB_PATH` 决定：`os.getenv("HISTORIFY_DATABASE_PATH", "db/historify.duckdb")`（相对后端工作目录的 `db/historify.duckdb`，可用环境变量改绝对路径）。注意它与 SQLAlchemy 主库（`app/db/openalgo.db`）是**两个独立文件**。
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
2. **Schema 校验与参数提取**：`restx_api/history.py` 中模块级 `history_schema = HistorySchema()`，`post(self)` 内执行 `history_data = history_schema.load(request.json)`，提取 `symbol`、`exchange`、`interval`、`start_date`、`end_date`、`source = history_data.get("source", "api")`、`api_key = history_data["apikey"]`；种子合成另提取 `data_type = history_data.get("data_type")` 并作为 `data_type=data_type` 透传给 `get_history`（上游未传该参数时默认为 `None`，K 线逻辑不变）。校验失败 `except ValidationError as err:` 返回 `make_response(jsonify({"status": "error", "message": err.messages}), 400)`；未知异常记日志后返回 500 `{"status": "error", "message": "An unexpected error occurred"}`。
3. **服务函数调用**：`post(self)` 以关键字参数调用 `services/history_service.py` 的 `get_history(symbol=..., exchange=..., interval=..., start_date=..., end_date=..., api_key=api_key, source=source, data_type=data_type)` 并用 `make_response(jsonify(response_data), status_code)` 原样透传状态码。`get_history` 完整签名：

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
    data_type: str | None = None,  # 种子合成追加形参（上游默认 None）
) -> tuple[bool, dict[str, Any], int]:
```

4. **分支 0：`data_type == "aggTrades"`（种子新增逐笔分支，先于 `source` 校验与 K 线逻辑执行）**：调 `database.auth_db.get_auth_token_broker(api_key)` 校验 `apikey`（未传或无效返回 HTTP 403 `{"status": "error", "message": "Invalid openalgo apikey"}`）；将 `start_date`/`end_date`（`date` 对象或 `"YYYY-MM-DD"` 字符串）按 UTC 日界转为 `s_ms`（起始日 00:00:00.000 UTC 毫秒）与 `e_ms`（结束日 23:59:59.999 UTC 毫秒，即起始毫秒加 `86_399_999`）；经 `broker._shared.contract_store.native_perp_symbol(symbol)` 归一合约名后调用 `broker.cnhistory.hist1m.read.get_agg_trades(native_perp_symbol(symbol), s_ms, e_ms)`。成功返回 HTTP 200 `{"status": "success", "data_type": "aggTrades", "data_source": "cnhistory_agg_trades", "data": df_tr.to_dict(orient="records")}`；内部异常捕获后返回 HTTP 500 `{"status": "error", "message": str(exc)}`。此分支中 `interval` 仍须通过 `HistorySchema` 的 `SUPPORTED_INTERVALS` 校验（如传 `"5m"`），但不参与逐笔数据分桶。**注意当前合成补丁缺陷**：该分支插入代码首行局部 `from database.auth_db import get_auth_token_broker` 造成 Python 函数级局部变量遮蔽，导致未进入本分支的普通 K 线 Case 1 抛出 `UnboundLocalError` 并返回 500（根因与最小修正见 8.4）。
5. **分支 A：`source == "db"`（本地库路径）**：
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

6. **分支 B：`source == "api"`（默认，券商 API 路径）**：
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
- 种子成品的处理：`services/history_service.py` `get_history_with_auth` 仅对 7 个自建源（`cngm`、`cntqsdk`、`cnhistory`、`cnquotes`、`binance`、`okx`、`bybit`）把 DataFrame 的 `oi` 列转为 `object` 类型并将缺失列/`NaN` 统一置为 `None`（JSON 输出 `null`），其余上游券商仍执行原生补 `0` 逻辑；`get_history_from_db`（`source="db"`）保持上游原样。自建源插件自身在 `BrokerData.get_history` 中直接产出真实 `oi` 列，缺真实持仓量时填 `None`。

**加密逐笔成交（`aggTrades`）归档与读取契约**（本地归档表 + 原生 `POST /api/v1/history` 的 `data_type="aggTrades"` 分支承接）：
- 存储位置与表结构：`brokers/cnhistory/hist1m/store.py` `default_dir()` 优先取环境变量 `OPENALGO_1M_DIR`；未设置且 `DATABASE_URL` 为 `sqlite:///...` 时取该 SQLite 文件所在目录下的 `history_1m/` 子目录（默认 `DATABASE_URL = 'sqlite:///db/openalgo.db'` 对应释放目录 `app/db/history_1m/`）；再兜底 `<MiniApp根>/data/history_1m/`（`store.py` 的 `parents[4]`）。库文件为 `<default_dir()>/crypto_1m.db`（WAL 模式），表 `agg_trades(symbol, trade_id, ts, price, qty, is_buyer_maker)` 以 `(symbol, trade_id)` 为主键（`WITHOUT ROWID`）。
- 归档函数（`brokers/cnhistory/hist1m/sync_1m.py`）：`archive_agg_trades(symbol, start_ms=None, end_ms=None, root=None, conn=None, max_pages=2)` 优先分页拉取 Binance `/fapi/v1/aggTrades`（`fromId` 游标），REST 不可达时回退 Binance 官方 UM 数据站（`data.binance.vision` 及镜像）历史日归档 `_agg_trades_from_archive`；`archive_agg_trades_range(symbol, start_ms, end_ms, root=None, conn=None)` 支持任意区间回补（历史日走归档、当日走 REST，断点游标持久化于 `meta` 表）。后台 `sync_1m.start_background()`（由 `openalgo_start.py` `run_child` 在 Flask `db_ready` 后启动 daemon 线程）调用 `sync_crypto_once` 对已有 1m K 线的 symbol 增量归档逐笔成交，全程由 `disk_ok(root)` 检查磁盘剩余空间（环境变量 `OPENALGO_MIN_FREE_GB`，默认 20 GiB），不足即暂停写入。
- 读取签名：`brokers/cnhistory/hist1m/read.py`
  ```python
  def get_agg_trades(symbol, start_ms, end_ms, root=None)
  def query_agg_trades(symbol, start_ms=None, end_ms=None, root=None, limit=None)
  ```
  `symbol` 传 Binance 原生交易对（如 `BTCUSDT`，函数内转大写），`start_ms`/`end_ms` 为毫秒时间戳；返回 pandas `DataFrame`，列包含标准 K 线列 `COLUMNS`（`timestamp` 为秒级 `ts // 1000`，`open = high = low = close = price` 为该笔成交价，`volume = qty`，`oi = None`）以及 `trade_id`、`price`、`qty`、`is_buyer_maker` 与 `side`（由 `is_buyer_maker` 推出：maker 买方成交对应主动卖 `"sell"`，否则 `"buy"`）。本地无库或无匹配记录时返回带全部上述列的空 `DataFrame`（不报错、不伪造记录），查询按 `trade_id` 升序排列。`get_agg_trades(symbol, start_ms, end_ms, root=None)` 先调用 `sync_1m.archive_agg_trades_range(symbol, start_ms, end_ms, root=root)` 按需把指定区间逐笔成交归档到本地 `agg_trades` 表（内部受磁盘安全闸约束），再调用 `query_agg_trades` 读取该区间记录。消费入口有两条：①HTTP 调用原生 `POST /api/v1/history`，请求体携带有效 `apikey`、合法 K 线 `interval`（如 `"5m"`）、`start_date`/`end_date` 与 `"data_type": "aggTrades"`，经 `services/history_service.py` `get_history` 的 `data_type` 分支调用 `get_agg_trades` 返回逐笔 records JSON；②本地 Python 侧直接调用 `get_agg_trades`（按需归档后读取）或 `query_agg_trades`（仅读已归档数据）。`SUPPORTED_INTERVALS` 与四象/乾坤指标的 K 线周期参数保持原生语义，不把 `aggTrades` 当 K 线周期。

## 6. OpenBitFun 原生 MiniApp window.app / worker.js / srcdoc / 外链与窗口能力及 OAuth 交接契约

路径基准约定：下文未加前缀的 `src/...` 路径相对 OpenBitFun 原料树根 `E:/lvpa-baselines/openbitfun`（基线 `main` commit `3dab058366d460e6ec142852211cc2a9bebefc6f`）；`blueprints/...`、`utils/...`、`restx_api/...`、`database/...`、`frontend/...`、`app.py`、`csp.py`、`cors.py` 相对 OpenAlgo 原料树根 `E:/lvpa-baselines/openalgo`；`crates/seams/...`、`scripts/...` 相对种子根 `E:/openlvpa`（按当前分支 `fix/45-miniapp-broker-agent` 工作区源码核对）。所有定位均精确到文件与函数/方法/接口字段，不依赖行号。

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

**无 `allow-same-origin` srcdoc 的 Web Storage 转换契约**
- **沙箱事实**：桌面与远控的 MiniApp 页面均在无 `allow-same-origin` 的不透明源沙箱 iframe 中以 `srcdoc` 加载（远控外层见 `crates/adapters/obp/src/server/http.rs` `MINIAPP_FRAME_HTML` / `MINIAPP_FRAME_CSP`，内层 `<iframe id="app">` 赋 `srcdoc`）。此环境下访问 `window.localStorage` / `window.sessionStorage` 的属性 getter 本身即抛 `SecurityError`（OpenAlgo 原前端 `pages/Trading.tsx`、`components/trading/panelShell.tsx`、`WatchlistPanel.tsx` 及部分 store persist 初始化未捕获该异常，会直接进入 ErrorBoundary）。上游有意不加 `allow-same-origin`，转换严禁添加。
- **原生存储桥链路（`window.app.storage`）**：`src/crates/contracts/product-domains/src/miniapp/bridge_builder.rs` `build_bridge_script` 提供 `window.app.storage.get(key)` → `_call('storage.get', { key })`、`window.app.storage.set(key, value)` → `_call('storage.set', { key, value })`；`_call` 走 `_rpc('worker.call', { method, params })`，桌面（`src/apps/desktop/src/miniapp_desktop/mod.rs` `"rpc"` 分支）与远控（`src/nsh-ui/src/spaceFrame.ts` `call("rpc", { method: "worker.call", ... })` 经设备 `invoke`）最终都进入 `miniapp_desktop/sdk.rs` `call` 的 `"worker.call"` 分支。
- **返回值与落盘约定**：
  - 种子 `meta.json` 为 `permissions.node.enabled: true`、`timeout_ms: 90000` 且非 market strict，`sdk.rs` 因此调 `miniapp_api::miniapp_worker_call` 进入 JS worker（不走 `node.enabled == false || strict` 下的 `miniapp_api::get_miniapp_storage` / `set_miniapp_storage` Rust 直调分支；两条路径返回形态一致）。
  - worker 侧 `src/apps/desktop/resources/worker_host.js` `dispatch` 先查种子 `worker.js` 导出的 `userHandlers[method]`（种子不含 `storage.*`），未命中且 `ns === 'storage'`、`name` 为 `'get'` 或 `'set'` 时经 `storageCall(method, params)` 发送 `{ hostRequest: 'storage', id, method, params }`；宿主 `src/crates/services/services-integrations/src/miniapp/worker.rs` 处理：`storage.get` 用 `read_storage_file` 读 `<app_dir>/storage.json` 的 `key` 对应项并 `.cloned().unwrap_or(Value::Null)`，`storage.set` 调 `update_storage_file(&storage_path, key, value)` 单键加锁写回 JSON 对象文件后返回 `Ok(Value::Null)`。`worker_host.js` 收到 `hostResponse` 后执行 `pending.resolve(msg.result)`。
  - 故页面 `window.app.storage.get(key)` 的 Promise resolve 值是**直接 JSON 值或 `null`**（不是 `{ value: ... }` 包装对象），`window.app.storage.set(key, value)` resolve `null`；桥只提供 `get`/`set` 两个方法，无 `remove`/`clear` RPC。
  - 共享通道注意：`miniapp_worker_call` 与 worker 自定义方法共用同一 worker 进程请求处理，`worker.js` `ensureBackend` 冷启动可能长时间占住处理循环，因此页面侧预载 `storage.get` 必须有短超时兜底，不能无限等待。
- **种子承接落点（`scripts/openalgo-miniapp-entry.tsx`）**：
  - 执行顺序：入口顶层 `await installOpenAlgoStorageShim()` 完成后，才通过 `Promise.all([import('@/components/ErrorBoundary'), import('@/utils/errorReporter'), import('@/components/auth/AuthSync'), import('./src/App.tsx')])` 动态导入业务模块并调用 `createRoot(...).render(...)`。因 ESM 静态 `import` 先于入口模块体执行，凡依赖图顶层或模块初始化可能触碰 Web Storage 的业务模块均不得在垫片安装前静态引入；构建产物 `ui.js` 中这些模块工厂被包在动态 `import()` 对应的 `Promise.resolve().then(() => (...))` 内，于垫片挂载后才执行。
  - 原生优先判定：分别对 `localStorage` 与 `sessionStorage` 执行 `window[name].getItem('')` 探测，未抛异常则保留原生实现不覆盖；抛异常（`SecurityError`）时用 `Object.defineProperty(window, name, { configurable: true, value: shim })` 覆盖为内存 `Map<string, string>` 支撑的同步 `Storage` 接口（`length` getter、`key(index)` 越界/非整数返回 `null`、`getItem` 缺失返回 `null`、`setItem`/`removeItem` 的键与值均 `String(...)` 转换、`clear`）。
  - `localStorage` 预载与回写：挂载前以 `Promise.race` 加 3000ms 超时 `await window.app.storage.get('openalgo.localStorage')`；返回值非 `null`、为对象且非数组时逐条 `map.set(k, String(v))`，返回 `null`、超时或 reject 时以空表继续挂载（`catch` 容错、`finally` 清理定时器）。写操作（`setItem`/`removeItem`/`clear`）立即同步更新内存表，同时重置 200ms 防抖定时器，到期 best-effort 调 `window.app.storage.set('openalgo.localStorage', Object.fromEntries(map))`（同步 `try/catch` 与 Promise `.catch(() => {})` 双层静默容错，不打印存储内容）；删除项通过回写不含该键的新 JSON 对象覆盖落盘实现。
  - `sessionStorage` 转换：仅在原生不可用时挂载独立纯内存 `Storage`，不经 `window.app.storage` 预载或回写。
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
   - 若 `permissions.node.enabled != false` 且非 `strict`：**所有** `worker.call`（含 `app.net.fetch` 与自定义方法）一律调 `miniapp_api::miniapp_worker_call` → `pool.call(&app_id, &worker_revision, &policy_json, app.permissions.node.as_ref(), &request.method, request.params)`，进入 JS worker 进程池执行。worker 单次调用超时由 `permissions.node.timeout_ms` 决定（未配置时默认 `30_000`ms；种子 OpenAlgo `crates/seams/edge/assets/openalgo/meta.json` 设 `node.enabled: true`、`timeout_ms: 90000`）。因此 OpenAlgo MiniApp 必须保持 `node.enabled: true`，其 `http` 自定义方法与 `app.net.fetch` 都在同一 worker 进程内执行。

**worker 进程、互斥锁、目录与入口函数签名**
- `JsWorkerPool`（`src/crates/services/services-integrations/src/miniapp/worker_pool.rs`）按 `app_id` 复用或拉起 worker（`WorkerEntry` 持有 `Arc<tokio::sync::Mutex<JsWorker>>`）；`JsWorkerPool::call` 与 `JsWorkerPool::call_with_app_dir` 取 `timeout_ms = permissions.and_then(|n| n.timeout_ms).unwrap_or(30_000)` 后执行 `let guard = worker.lock().await; guard.call(method, params, timeout_ms).await`，即**同一 worker 的 `tokio::sync::Mutex<JsWorker>` 跨整个 RPC 请求-响应 await 持续独占**，该 app 后续的 `worker.call`（包括所有 `window.app.call('http')`）必须等前一个调用返回或超时释放锁才能执行。
- `JsWorker::call(&self, method: &str, params: Value, timeout_ms: u64)`（`src/crates/services/services-integrations/src/miniapp/worker.rs`）在写出 stdin JSON-RPC 请求后用 `tokio::time::timeout(Duration::from_millis(timeout_ms), rx).await` 等待响应，超时返回 `Worker call timeout (<timeout_ms>ms)` 并释放 `worker` 锁；它只放弃本次响应等待，不会中止 worker 子进程内仍在运行的 `fetch`。
- `NodePermissions`（`src/crates/contracts/product-domains/src/miniapp/types.rs`：`pub struct NodePermissions { pub enabled: bool, pub max_memory_mb: Option<u32>, pub timeout_ms: Option<u64> }`）中 `timeout_ms` 直接反序列化 `meta.json` 的 `permissions.node.timeout_ms`。`JsWorker::spawn`（同 `worker_pool.rs` 同目录 `worker.rs`）以 `<miniapps_dir>/<app_id>` 为 `app_dir` 与工作目录（Windows 默认 `%APPDATA%\openbitfun\data\miniapps\openalgo`），启动参数为 `create_tokio_command(runtime.path).arg(worker_host_path).arg(policy_json).current_dir(app_dir)`，stdin/stdout/stderr 均 piped，`kill_on_drop(true)`。
- **桥内超时预算顺序契约**：`worker.js` 导出的自定义方法（含 `ensureBackend`）与 `http` 一样都经 `worker.call` 进入 `JsWorkerPool::call`，统一受 `permissions.node.timeout_ms` 外层约束并在整个 RPC await 期间持有单 worker `Mutex<JsWorker>`。种子 `meta.json` `permissions.node.timeout_ms` 设为 `90000`（90s）：`worker.js` `ensureBackend()` 已改为非长阻塞契约——先查 `flaskPort(true)`，未命中时按 8 秒冷却 `spawn`（`detached: true`、`windowsHide: true`、`stdio: 'ignore'`、`unref()`）拉起 `openalgo_start.py` 后立即返回 `{ ok: false, starting: true }`，不循环 sleep 等后端健康；`backendInfo()` 未命中时触发非阻塞 `ensureBackend()` 并立即抛错，`sendNative`/`http` 在后端未就绪时立即返回 HTTP 503（`OPENALGO_BACKEND_STARTING`）避免持锁空等；外层 90s 仅兜底普通慢请求与极端挂起，防止长期独占 worker 互斥锁。普通非流式 HTTP 内层预算先于外层触发：worker 内 `rawFetch(port, method, rawPath, headers, body, params, onRes)` 非流式默认 `timeoutMs` 与 `sendNative` 非流式默认 `budgetMs` 均为 `25000`ms（`params.timeoutMs > 0` 时按入参覆盖），页面包装器 `scripts/openalgo-miniapp-entry.tsx` 非流式 Promise 兜底计时器基数同步为 `params.timeoutMs || 25000`（加 `5000`ms 余量即 30000ms，仍小于外层 90000ms），保证内层 fetch 25s 预算先于外层 `guard.call` 90s 超时触发并释放互斥锁；`stream: true` 时 `rawFetch` 超时为 `0`（不限时）且 `rawFetch` 在收到响应头后即返回 `{ stream: true, streamId }` 释放锁，后续流式分块经 `worker:stream` 事件异步推送，不占 `worker` 互斥锁。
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
- `worker.js` 顶层导出方法为 `http`、`doc`、`ensureBackend`、`backendInfo`、`wsOpen`、`wsSend`、`wsClose`、`streamClose`（不导出 `stopBackend` RPC，手动停止后端直接运行种子 `openalgo_stop.py`；不新增悬浮启停窗）。`http` 对 `/api/v1/*` 请求**不做任何隐式 `apikey` 注入**：上游前端 `apiClient` 与业务 hooks 从 Zustand `useAuthStore.apiKey` 显式携带 `apikey`（`useAuthStore` 由 `frontend/src/components/auth/AuthSync.tsx` 的 `AuthSync`/`syncBrokerSession` 从 `GET /auth/session-status` 返回的 `api_key` 同步填充）。`rawFetch` 超时为 `params.stream ? 0 : 25000`（流式请求 `0` 表示桥层不设总时长硬顶，页面 `BridgeEventSource` 不传 `timeoutMs`；非流式默认 25 秒并可由 `params.timeoutMs` 覆盖，`sendNative` 单次请求预算 `budgetMs` 默认同为 25 秒）。`backendInfo(params)` 在后端就绪时返回 `{ baseUrl: 'http://127.0.0.1:<port>' }`（`port` 由 `flaskPort()` 从 `openalgo-runtime.json` 且 `status === 'ready'`、`supervisor_pid` 与 `child_pid` 双 PID 存活且不等、TCP 监听归属 PID 等于 `child_pid` 及 `/health/status` HTTP 200/503 且 `serviceId === 'openalgo'` 校验通过后取得，缓存 2000ms，不回退 `app/.env`/`FLASK_PORT`/默认 5000），未就绪时触发非阻塞 `ensureBackend()` 并抛错，供页面经 `app.call('backendInfo', {})` 取得后端真实 loopback 基址。
- 该 cookie jar 的生命周期等于 worker 进程生命周期：worker 池复用期间跨 MiniApp 页面重载保留；worker 停止或进程退出即丢失（不写入磁盘，也不与系统浏览器共享）。
- 同源 30x 跟随与 CSRF 重试细节：`sendNative` 对 HTTP 301/302/303/307/308 且 `Location` 解析后同源（`http://127.0.0.1:<port>`）的响应在 `for (let hop = 0; hop < 4; hop++)` 内跟随最多 3 跳（超限返回 HTTP 508 JSON `Too many redirects`），302 对非 GET/HEAD 转 GET 并删 body 与 `content-type`/`content-length`；跟随过至少一跳 30x 时最终响应带 `x-openalgo-redirected: 1`、`x-openalgo-final-path` 与 `x-openalgo-final-url`。CSRF 重试判断位于跳转循环内部、对每一跳响应执行，仅对非 GET/HEAD/OPTIONS 方法的 HTTP 403 或 HTTP 400 且响应体含 `csrf`（不区分大小写）触发，每次调用最多重试一次；重试前清空 `csrfCache` 递归调用 `sendNative`，新一轮 `makeHeaders` 剔除入参 `x-csrftoken` 并按最新 `Cookie` 重新取 token 写入 `X-CSRFToken`，同时用 `rewriteCsrfBody` 以同一新 token 替换请求体 `csrf_token` 字段。302/303 跳 `/auth/login` 不属 CSRF 重试条件：上游 `blueprints/core.py` `setup()` 首次建号成功、已建号与 `app.py` `csrf_error`（`parseJsonHeaders` 剔除 `referer` 使 `request.referrer` 恒为 `None` 时）都返回同一 302 `/auth/login`，桥内无法与业务成功区分，因此 `/setup` 建号成功只 POST 一次并正常跟跳到 `/login`，表单 CSRF 由同代 Cookie session、`X-CSRFToken` 与 body `csrf_token` 三者一致保证。

### 6.3 `srcdoc` 加载、虚拟 origin、请求转发与直接访问后端的差异

**页面容器与 `srcdoc` 生成位置**
- 宿主挂载组件为 `src/nsh-ui/src/ui/miniAppFrame.tsx` 的 `MiniAppFrame`，使用 NSH 的 `<WebView>` 组件，而不是直接裸写 `<iframe srcdoc>`。
- **原生桌面路径**：`webHostContext()` 返回 `null`（客户端 `platform.os !== "web"`），渲染 `<WebView html={boot().html} baseUrl={boot().baseUrl} incognito injectedJavaScriptBeforeContentLoaded={SPACE_FRAME_SHIM} onMessage={e => void props.session.receive(e.data)} ... />`。
  - `html` 是 `SpaceFrameSession.open()` 调 `miniapp_inline` `"open"`（`inline.rs` `open()`）拿到的 `app.compiled_html`（返回时剔除 `source` 与 `ai_context` 字段）。
  - `baseUrl` 由 `src/nsh-ui/src/spaceFrame.ts` 的 `export function spaceDocumentBaseUrl(os: string, html: string): string | undefined` 给出：仅当 `os === "windows"` 且 `html.length * 2 >= 2 * 1024 * 1024`（规避 Windows WebView2 `NavigateToString` 的 2 MiB UTF-16 上限）时返回 `https://miniapp-<nonce>.invalid/`，其余情况返回 `undefined`。`incognito` 属性使 WebView 使用隐私会话，cookie 存储与系统浏览器隔离。
- **Web 远控路径**：`webHostContext()` 在客户端 `platform.os === "web"` 且宿主窗口 `location.origin` 匹配 `^https?://[^/\s]+$`、pathname 不以 `/app/` 开头时生效，渲染 `WebHostedMiniAppFrame`：外层 `<WebView src={`${props.hostOrigin}/obp/miniapp-frame.html#${encodeURIComponent(channelId)}`} incognito ... />`。
  - `/obp/miniapp-frame.html` 由 `src/crates/adapters/obp/src/server/http.rs` 的 `miniapp_frame_html` 提供，响应头写入 `Content-Security-Policy: MINIAPP_FRAME_CSP`、`X-Frame-Options: SAMEORIGIN`、`Cache-Control: no-store`。该文件注释说明 NSH 将此外层页渲染在**无 `allow-same-origin` 的 sandboxed opaque-origin iframe** 中。
  - `MINIAPP_FRAME_HTML` 内层包含 `<iframe id="app"></iframe>`（标签自身未写 `sandbox` 属性），收到 `{ __obfSpaceHost, type: "render", html, shim }` 消息后执行 `app.srcdoc = injectBeforeHead(d.html, prefix)`。`prefix` 由三段内联脚本组成：`preShim`（创建 `MessageChannel`，定义 `window.nsh.postMessage` 向 parent frame 转发 `{ __obfSpaceInner, seq, data }`，并定义 `window.__obfSpaceInnerReady` 传递 `port2`）、`SPACE_FRAME_SHIM`、`postShim`（触发握手）。此后页面与宿主之间的消息经外层窗口 `message` 中转，再调 `props.session.receive(msg.data)`。
  - `src/nsh-ui/src/spaceFrame.ts` 的 `SPACE_FRAME_SHIM` 在桌面端负责：重写 `window.parent` getter（平时返回 `window` 自身，握手瞬间短暂返回真实 parent），使桥内 `window.parent.postMessage` 能在本窗口触发 `message`；重写 `window.postMessage`，将 `jsonrpc: '2.0'`、`openbitfun/` 方法前缀或 `openbitfun:` 类型前缀的消息转给 `window.nsh.postMessage(JSON.stringify(data))` 发去宿主；并提供 `window.__obfSpaceDeliver(data)` 以 `MessageEvent('message', { data, source: window })` 形式把宿主回包重新派发回本窗口的 `message` 监听器，完成 `_rpc` 的 Promise resolve。在 Web 远控中 `preShim` 已提前定义了面向外层 frame 的 `window.nsh.postMessage`，与外层 `deliver` 消息配合完整流程。

**虚拟 origin 与相对路径请求的真实去向**
- 原生桥**不拦截、不重定向**页面里的相对路径 `fetch('/api/v1/...')`。未包装的原生 `fetch` 行为取决于文档 URL 与 CSP：
  - 桌面未设 `baseUrl` 时文档为内存 HTML / `srcdoc` 语义，URL 为 `about:srcdoc`、origin 为 opaque（`"null"`）；以它为基准解析相对路径 `/api/v1/...` 得不到可路由的 http(s) 后端地址（解析结果落在 `about:` 或无效基址上），请求直接失败。桌面超 2 MiB 给了 `baseUrl`（`https://miniapp-<nonce>.invalid/`）时，相对路径会解析到不存在的 `.invalid` 域名，DNS 解析失败。
  - 即使显式写绝对地址 `fetch('http://127.0.0.1:<port>/api/v1/...')`，页面还受 CSP 与 CORS 双重约束：编译 CSP `connect-src` 只在 `net.allow` 原样字符串恰好构成合法源表达式时放行该端口；而在远控 `WebHostedMiniAppFrame` 下，内层 `srcdoc` 文档继承外层文档 CSP，外层 `MINIAPP_FRAME_CSP` 为 `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data: https:; style-src 'unsafe-inline' blob: data: https:; img-src 'self' blob: data: https:; font-src 'self' data: https:; connect-src 'self' blob: data: https:; media-src blob: data: https:; worker-src blob:; frame-src blob: data:; object-src 'none'; base-uri 'self' blob: data:; form-action 'none'; frame-ancestors 'self'`——其 `connect-src` **不含 `http:`**，`form-action` 为 `'none'`，`frame-src` 仅允许 `blob:` 和 `data:`。
- 种子 OpenAlgo MiniApp 正常请求后端的机制（`scripts/openalgo-miniapp-entry.tsx`）：
  - 页面侧自行包装 `w.fetch`、`w.XMLHttpRequest`（`BridgeXHR`）、`w.EventSource`、`w.WebSocket`（`BridgeWebSocket`）和 `w.open`，这是种子前端自己写的适配层，不是 OpenBitFun 原生桥提供的功能。
  - `useBridge(u, raw)` 的判定（`BASE = 'http://127.0.0.1/'` 作解析基准）：非 `blob:`/`data:`/`ws:`/`wss:`，且满足 `u.protocol === 'about:'`、或 `raw` 以单 `/` 开头（非 `//`）、或 `isLoopback(u.hostname)`（`127.0.0.1` / `localhost` / `[::1]`）。命中后由 `toPath` 取 `pathname + search`（`about:` 特判提取路径段），调用 `w.app.call('http', { method, path, headers, body 或 bodyBase64, stream, timeoutMs? })` 交给 worker 的 `http` 方法。
  - worker 请求完成后，页面侧用 `r.bodyBase64` 解码（或 `new TextEncoder().encode(r.body || '')`）组装 `new Response(empty ? null : bytes, { status: r.status || 200, headers: hdrs })`（`cleanHeaders` 后赋值给 `hdrs`；`empty` 仅对 204/304 为真）；若 `r.stream === true`，则用 `ReadableStream`（`responseStream`）构造 `new Response(responseStream, { status: r.status || 200, headers: hdrs })` 读取 `app.on('worker:stream', ...)` 分片。按 Fetch 规范由构造函数新建的 `Response` 其 `redirected` 恒为 `false`、`url` 恒为 `""`，即使 worker 内部跟随了 302 后端跳转也不会把 `redirected` 置真（对 `/setup` 的影响见 8.1）。未命中 `useBridge` 的外部 https 请求走原始 `_origFetch`（此时受 `connect-src` 约束）。
  - 页面路由跳转：OpenAlgo 原料 `frontend/src/App.tsx` 原本使用 `BrowserRouter`；种子 `scripts/openalgo-miniapp.mjs` 的 Vite 插件 `openAlgoRouterPlugin` 把 `App.tsx` 改写为 `<MemoryRouter><OpenAlgoNavBridge /></MemoryRouter>`，并用 `locationRewrites` 表把 `BrokerSelect.tsx` 等文件中的 `window.location.href = ...` 改写为 `globalThis.__openalgoNavigate(...)`（其中 `BrokerSelect.tsx` 的 `window.location.href = started.url` 单独改写为 `globalThis.__openalgoBrokerLoginUrl(started.url)`，由 `OpenAlgoNavBridge` 绑定到页面端 `w.__openalgoOpenBrokerLogin`）。`__openalgoNavigate` 内部对内部页面调 react-router 的 `useNavigate()`（`nav(...)`），对非内部 URL 调 `openExternal`，从而避免在 `srcdoc` 文档上做真实地址栏跳转。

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
- **`/apikey` 明文读取与轮换契约**（`blueprints/apikey.py` `manage_api_key()`，需有效 Flask `session["user"]` 与 `@check_session_validity`）：**`GET /apikey` 带请求头 `Accept: application/json`** 才返回 JSON `{"login_username", "has_api_key", "api_key", "order_mode"}`（其中 `api_key` 为 `get_api_key_for_tradingview` 解出的明文，供程序显式传给 `/api/v1/*` 使用）；不带该 `Accept` 头的 `GET /apikey` 返回 HTML 页面；**`POST /apikey` 会调用 `generate_api_key()` 与 `upsert_api_key` 轮换生成新 API Key** 并返回新明文，不是只读查询接口，脚本与前端读取明文时不得用 POST 代替。自定义指标页面（如四象 `sixiang.js`、乾坤 `qiankun.js`）在 `attach` 时先 `GET /auth/session-status` 取响应中的 `api_key` 并缓存，再显式放进 `POST /api/v1/history` 请求体 `apikey` 字段。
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
- **后端身份存活探针与实例归属契约**：上游 `blueprints/health.py` `simple_health()`（`/health/status`）在业务健康 `pass`/`warn` 返回 HTTP 200、`fail` 返回 HTTP 503，正常返回 body 均带 `"serviceId": "openalgo"`。因此各层探活均按「HTTP 200 或 503 且 JSON `serviceId` 为 `"openalgo"`」判定本实例存活：①`openalgo_start.py` `healthy(port)`（内部 `probe(port)` 捕获 `urllib.error.HTTPError` 读取 503 body）供 `supervise` 60s 就绪窗口与 `running_backend()` 使用，业务 503 不再误判离线或触发就绪超时自杀；`run_mcp` 复用 `healthy(port)`。②`worker.js` `isOpenAlgo(port)` 与 `flaskPort` 配合 `listeningPidsForPort` 双 PID 核对；`worker.js` 未就绪时返回的 503 body 为 `{"status":"error","code":"OPENALGO_BACKEND_STARTING",...}`，不含 `serviceId`。③壳层 `Host` `check()` 每 3s 经 `call('http', { method: 'GET', path: '/health/status', timeoutMs: 4000 })` 探活，解析 `r.body`（字符串安全 `JSON.parse`），仅当 `(r.status === 200 || r.status === 503) && parsed && parsed.serviceId === 'openalgo'` 时置 `everReady = true` 与 `ready` 且不调用 `ensure()`，否则置 `everReady ? 'offline' : 'starting'` 并按 5s 节流调 `call('ensureBackend', {})` 自动重拉；后端随 `OPENLVPA_HOST_PID` 退出由 supervisor 回收，关标签页、`close_view`/`miniapp_worker_stop` 或 worker 池空闲回收均不停后端，宿主 worker 单次 RPC 超时由 `meta.json` `permissions.node.timeout_ms = 90000`（90000ms）约束。
- **`/api/v1/*` 鉴权与 session 的关系**：
  - `/api/v1/*` 视图读的是 API key 而非网页 session（蓝图整体 `csrf.exempt(api_v1_bp)`）：`restx_api/` 下标准端点（如 `HistorySchema` 等 schema `load`）从 JSON body 的 `apikey` 或 query 参数 `apikey` 取值，交由 `services/` 调 `database/auth_db.py` 的 `get_auth_token_broker` / `verify_api_key` 校验（无效返回 HTTP 403 `"Invalid openalgo apikey"`）。仅 `telegram_bot.py`、`whatsapp_bot.py`、`webhook_alerts.py` 等少数模块额外自行读取 `X-API-KEY` 请求头。
  - `utils/device_auth/api_gate.py` 的 `install_api_v1_gate(bp, app=None)`（`API_KEY_FIELD = "apikey"`、`API_KEY_HEADER = "X-API-KEY"`）中，`request_carries_api_key()` 只要检测到 JSON `apikey`、query `apikey` 或 `X-API-KEY` 请求头三者之一就返回 True，使 `_gate` 忽略 `Authorization` 头直接放行（不注入、不校验）。因此调用方不要只发 `X-API-KEY` 头而省略 JSON/query `apikey`，否则标准资源会因 schema 缺 `apikey` 返回 400。只有在完全没有这三者但带 `Authorization: Bearer <device_token>` 时，`_gate` 才进入设备令牌认证（`authenticate_device_request(scope)` 加 scope 检查），随后由 `substitute_api_key` 把账户真实 API key 注入 `request.args`（GET）或 `request._cached_json`（非 GET），其 docstring 明确该路径不读网页 session。
  - 因此原生架构下的鉴权分工非常清晰（全文统一口径，与 4.2.2、5.1.1 一致）：**Flask session cookie（由 worker 内存 cookie jar 或系统浏览器 cookie 容器持有）只服务于网页会话、`/auth/*` 与 `/broker` 页面链；数据面 `/api/v1/*` 只认 API key（JSON/query `apikey`）或经设备令牌（`Authorization: Bearer`）换发注入的 API key**。worker 持有自己的 session 的用途，是通过 `POST /auth/broker/resume` 等会话接口以及 `GET /auth/session-status` 换取 `api_key` 后供 `/api/v1/*` 请求使用（上游前端由 `AuthSync`/`syncBrokerSession` 写入 `useAuthStore` 后由前端请求显式携带；种子 `worker.js` 保持这一契约，不在桥层代填 `apikey`）。

#### 6.5.2 种子当前的登录交接链（`__openalgoOpenBrokerLogin` 与回窗同步）

种子通过 `scripts/openalgo-miniapp.mjs` 与 `scripts/openalgo-miniapp-entry.tsx` 的组合，把上游 `BrokerSelect` 点击登录接到「同一系统浏览器顶层容器完成 OAuth，worker session 随后经原生会话接口同步」的完整流程上：

- **worker 侧职责收敛**（`crates/seams/edge/assets/openalgo/worker.js`）：
  - 导出方法：`http`、`doc`、`ensureBackend`、`backendInfo`、`wsOpen`、`wsSend`、`wsClose`、`streamClose`。
  - `http(params)` 原样透传请求体，不注入 `apikey`，也不为补 key 额外调用 `/auth/session-status`；前端 `/api/v1/*` 的 `apikey` 由上游 `apiClient`/业务代码从 `useAuthStore.apiKey` 显式携带，状态由 `AuthSync`/`syncBrokerSession` 维护。
  - `backendInfo()` 返回 `{ baseUrl: 'http://127.0.0.1:<port>' }`（经 `app.call('backendInfo', {})` 调用），`port` 来自 `openalgo-runtime.json` 且 `status === "ready"`、双 PID 存活、端口监听归属 `child_pid` 并经 `serviceId` 身份存活校验（HTTP 200/503）的端口（不查 `.env` 或默认 5000）；未就绪时 `backendInfo` 触发非阻塞 `ensureBackend` 后抛错，`http` 返回 503（`OPENALGO_BACKEND_STARTING`）。
  - 普通非流式请求默认超时与预算为 25000ms（`rawFetch` 默认 `timeoutMs` 与 `sendNative` `budgetMs`，`params.timeoutMs > 0` 时按入参覆盖），与 `meta.json` `permissions.node.timeout_ms = 90000` 配合确保普通 HTTP 内层 fetch 先于外层 90s 互斥锁超时释放，外层 90s 不再需覆盖后端冷启动长等待（`ensureBackend` 非阻塞立即返回）；流式请求 `params.stream ? 0 : 25000`，`BridgeEventSource` 不传 `timeoutMs`，流式连接无桥层总时长硬顶。
- **路由与入口改写**（`scripts/openalgo-miniapp.mjs`）：
  - `openAlgoRouterPlugin` 把 `App.tsx` 的 `BrowserRouter` 改为 `<MemoryRouter><OpenAlgoNavBridge /></MemoryRouter>`，`locationRewrites` 把常规内部跳转改为 `globalThis.__openalgoNavigate(...)`，把 `BrokerSelect.tsx` 的 `window.location.href = started.url` 改为 `globalThis.__openalgoBrokerLoginUrl(started.url)`。
  - `OpenAlgoNavBridge` 中 `globalThis.__openalgoBrokerLoginUrl = (u) => globalThis.__openalgoOpenBrokerLogin?.(u, nav)`；`__openalgoNavigate` 遇到 `/auth/*`、`/dhan/initiate-oauth` 或 `/<broker>/callback` 时也转交 `__openalgoBrokerLoginUrl(p)`，其余内部路径走 React Router `nav(p)`，非内部外链走 `__openalgoOpenExternal`。
- **页面端登录分流 `w.__openalgoOpenBrokerLogin(raw, nav)`**（`scripts/openalgo-miniapp-entry.tsx`）：
  1. `raw` 为相对路径（如 7 个自建源由 `login_url` 兜底返回的 `/<broker>/callback`）、loopback 地址或当前页面源：先通过桥 `fetch(p, { credentials: 'include', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } })`（底层经 worker `http` 携带 worker cookie jar 与 `X-CSRFToken`）请求后端：
     - 若响应 `location` 头指向非 loopback 外部地址，或 HTML 中包含跳往非 loopback 地址的 `window.location` 脚本，判定为外部 OAuth，调用内部 `openNativeBrokerEntry()`。
     - 若返回 JSON `status === 'success'`，执行 `await syncBrokerSession()` 后 `nav(d.redirect || '/dashboard')`；`totp_required` 转 `nav('/login')`；429 转 `nav('/rate-limited')`；401/403 转 `nav('/login')`；带 `code` 的错误转 `nav('/broker?error=...')`。
     - 若是普通 HTML 表单/TOTP 页面，取 `x-openalgo-final-path` 非 `/login` 前缀时先 `syncBrokerSession()`，再 `nav(finalPath)`。
  2. `raw` 本身为非 loopback 的外部 `https://` 授权地址，或上述桥内响应指向外部地址：调用 `openNativeBrokerEntry()`。
- **系统浏览器同容器会话链 `openNativeBrokerEntry()`**：
  - 先 `await call('backendInfo', {})` 取得真实后端 loopback 基址 `baseUrl`，置 `externalLoginPending = true`、清空节流时间戳，然后 `openExternalUrl(baseUrl + '/broker')`（即 `window.app.system.openExternal('http://127.0.0.1:<port>/broker')`）在系统浏览器顶层打开后端原生 React 选券商页 `/broker`（对应上游 `blueprints/react_app.py` 的 `react_broker` 路由）。
  - **不直接把外部 OAuth URL 交给系统浏览器的原因**：`POST /auth/broker/login` 写入的 `session["user"]` 与 `session["broker_login"]` nonce 保存在发起请求的 cookie 容器中。若从 worker 桥拿到外部授权 URL 直接交给系统浏览器，系统浏览器缺少 worker 的 session cookie，回调到 `_broker_callback` 时会因 `"user" not in session` 被重定向到登录页，或因 `has_pending_login` 找不到 nonce marker 抛 `BrokerLoginRefused`。
  - 改为打开后端原生 `/broker` 页后：若系统浏览器尚未登录 OpenAlgo，先在该页跳转的登录页输入 OpenAlgo 用户名密码（或 TOTP）完成原生登录；随后在该系统浏览器内点击券商登录，由该浏览器原生执行 `POST /auth/broker/login`（写入同一浏览器 cookie 的 `broker_login` nonce）→ 整页跳券商授权 → 券商顶层 GET 回调 `REDIRECT_URL`（`http://127.0.0.1:<port>/<broker>/callback`，`align_host_env` 已把 `HOST_SERVER` 对齐到真实端口）→ `_broker_callback` 通过 `"user"` 与 `nonce` 校验 → `handle_auth_success`/`upsert_auth` 把券商 token 加密写入数据库。发起、授权、回调全程在同一系统浏览器顶层 cookie 容器内完成，`SameSite=Lax` 对跨站顶层 GET 正常携带 session cookie，`X-Frame-Options: DENY` 与 CSP `frame-ancestors 'self'` 不构成阻碍。
- **回到 MiniApp 的会话同步 `resumeBrokerAfterReturn()`**：
  - 触发源（全部无 `setInterval` 高频轮询，带 ≥30 秒节流且 `resumeInFlight` 单飞去重）：宿主桥 `app.onActivate`（由 `bindActivateOnce` 模块级单次注册）、窗口 `focus` 事件、`visibilitychange`（变为 `visible` 时）。触发时同步派发可关闭的轻提示状态（`openalgo-auth-notice` 事件，提示用户「在系统浏览器登录后回到本窗口会自动同步」或「需在 MiniApp 内登录一次以同步」）。
  - 执行顺序：
    1. 先 `GET /auth/session-status`（上游 `get_session_status` 无独立 limiter）：若返回 `status === 'success' && logged_in && broker`，直接 `syncBrokerSession()` 清除待同步标记与提示。
    2. 若 `!sd.authenticated`（worker session 中尚无 `"user"`）：不调用 `resume`，显示可关闭提示并提供「登录以同步 / Sign in to sync」入口跳 MiniApp 内 `/login` 原生登录。用户在 MiniApp 内 `/login` 登录时，上游 `blueprints/auth.py` `login()` 成功会自动调用 `_try_resume_broker_session(username)` 从 DB 恢复该用户已保存的券商 token 到 worker session，随后 `syncBrokerSession()` 即可生效。
    3. 若 `sd.authenticated` 为真、尚未 `logged_in` 且 `externalLoginPending` 为真：调用一次 `POST /auth/broker/resume`（上游 `resume_broker_session` 要求 session `"user"`，限流 `5/min` 与 `25/hour`）。遇 HTTP 429 设置 `resumeCooldownUntil = Date.now() + 10*60*1000`（冷却 10 分钟不自动重试）；遇 401 提示在 MiniApp 内登录且不循环重试；HTTP 200 成功后调用 `syncBrokerSession()` 把 `api_key` 写入 `useAuthStore` 并清除提示。
  - 外部 OAuth 的回调地址可达性前提：系统浏览器完成回调要求 `REDIRECT_URL` 对该系统浏览器可达。`openalgo_start.py` `align_host_env(port)` 保证 `HOST_SERVER` 端口等于真实监听端口；桌面本机 loopback 场景回调 `http://127.0.0.1:<port>/<broker>/callback` 天然可达。

#### 6.5.3 外部 OAuth 完整流程的原生契约要点（桌面 WebView 与 NSH 远控）

- **同 cookie 容器原则**：发起 `/auth/broker/login`（产生 `session["user"]` 与 `session["broker_login"]` nonce）与回调 `/<broker>/callback` 必须处于同一 cookie 容器；OpenBitFun 原生桥没有向系统浏览器写入 cookie 或与系统浏览器共享 cookie jar 的接口，因此用「在系统浏览器打开后端原生 Web 入口 `/broker`」而非「在 worker 发起后把外部 OAuth URL 丢给系统浏览器」来满足该原则。
- **跨 cookie 容器同步靠 DB token 与原生会话接口，不靠共享 cookie**：券商 token 的唯一真相在数据库（`upsert_auth`/`get_auth_token` 加密读写）；worker session 与系统浏览器 session 各自独立。worker 通过 `GET /auth/session-status`、`POST /auth/broker/resume` 以及用户在 MiniApp 内 `/login`（触发 `login()` 内 `_try_resume_broker_session`）取得 `logged_in` 会话和 `api_key`。
- **`HOST_SERVER` 与 `REDIRECT_URL` 契约**：上游 `app.py` `create_app()` 内注册的 `GET /api/config/host` 处理器 `def get_host_config():` 每次请求直接读取 `os.getenv("HOST_SERVER", "http://127.0.0.1:5000")` 返回 `{"host_server": host_server, "is_localhost": ...}`，前端 `frontend/src/pages/TradingView.tsx` 组件在 `useEffect` 中请求 `/api/config/host` 后直接拼 `` `${hostConfig.host_server}${endpoint}` ``（`endpoint` 为 `/api/v1/placeorder` 或 `/api/v1/placesmartorder`）；上游 `utils/config.py` 模块导入时执行 `load_dotenv(override=True)`，`app.py` `create_app()` 亦以 `HOST_SERVER` 是否以 `https://` 开头决定 `SESSION_COOKIE_SECURE`。因此 `HOST_SERVER` 落盘 `.env` 值与后端进程 `os.environ` 必须一致且为合法 URL。
  - 种子 `openalgo_start.py` `align_host_env(port)` 只在后端启动/复用链执行：`run_child(port)`（`ensure_keys()` 后、`runpy.run_path("app.py")` 前）以及父进程 `launch()` 的三个出口——`running_backend()` 健康直接复用分支（以 `existing` 端口调用）、`cur.get("status") == "starting"` 且监督进程存活分支（以 `cur_port` 调用）、以及 `prepare_runtime()` 后选新端口启动分支（以新 `port` 调用）。复用分支先对齐落盘 `app/.env` 并同步本进程 `os.environ["HOST_SERVER"]` 再返回；新启动子进程由 `supervise(port, host_pid, job_full_name, inst_token)` 经 `_clean_child_env` 继承父进程环境后，在 `run_child` 内再次执行 `align_host_env(port)`，确保 `app.py` 加载前 `os.environ["HOST_SERVER"]` 已覆盖为正确值（即便父环境原值是 `"null"` 字符串也不会残留）。已在运行的复用后端进程其既有 `os.environ` 不受另一次启动器调用改写。MCP 进程 `run_mcp` 不调用 `align_host_env`，只设置当前 MCP 进程 `os.environ["HOST_SERVER"]` 不改写 `.env`；`launch()` 生成按代唯一 Job 名 `full_job_name = f"{base_job_name}.{secrets.token_hex(8)}"` 与 `inst_token = secrets.token_hex(16)`，`Popen` 前先 `write_runtime` 写 `status: "starting"`（含 `port`、`job_name`、`token`、`started_at`），再 `Popen` 拉起 `--supervise <port> <host_pid> <full_job_name> <inst_token>`（`supervise(port, host_pid, job_full_name, inst_token)` 校验 `Local\OpenLVPA.OpenAlgo.` 前缀；`StartupMutex` 固定用 `base_job_name + ".StartupMutex"` 跨代互斥），随后仅当 runtime 仍为本次 `token` 且 `status == "starting"` 时才更新写入 `supervisor_pid = proc.pid`（若 supervisor 已抢先写 `ready` 则不覆盖 `status`）；`launch()` 的 `starting` 分支用 `pid_image_matches(cur_pid)`（`GetExitCodeProcess == 259` 且镜像路径等于 `<释放根>/python/python.exe`）核对监督进程存活。`supervise` 把后端子进程放进本代独占命名 Job（supervisor 自身不入 Job），`write_runtime` 以带 PID 的临时文件 `openalgo-runtime.<pid>.json.tmp` 原子替换 merge 写入 `job_name`、`supervisor_pid`、`child_pid`、`status`、`token`。supervisor 用 `WaitForMultipleObjects` 只等待子进程句柄与 `OPENLVPA_HOST_PID` 句柄（**不监听 JS worker 句柄**，JS worker 空闲 3 分钟回收、容量 5 LRU 淘汰、revision 替换或 `miniapp_worker_stop`/`close_view` 杀 worker 都不会连带停止后端）；宿主退出或后端子进程退出（含被 `openalgo_stop.py` 终止 Job 后 child 退出）进入 `finally` 先 `TerminateJobObject` 只杀本代 Job 内进程树、等待 `child.wait(timeout=5)` 后仅在 runtime `token` 等于本代 `inst_token` 时删除 `openalgo-runtime.json` 并关闭句柄，杜绝旧代 `finally` 误杀新代后端。`run_stop(25)` 返回 `returncode == 0` 的布尔结果（超时/异常返回 `False` 不吞错），`launch()` 中停止失败写 `OPENALGO_STOP_FAILED` 并返回 1，成功才 unlink 旧 runtime 并拉起新代。手动停止后端由直接运行种子 `openalgo_stop.py`（`python/python.exe openalgo_stop.py`，独立持 `StartupMutex`）触发，`worker.js` 不导出 `stopBackend` RPC；若 MiniApp 标签页仍开着，壳层 `Host` 探活发现离线会按前端自启定标调 `ensureBackend` 重新拉起后端，因此需彻底手动停止时先关闭 OpenAlgo MiniApp 标签页再运行 `openalgo_stop.py`。
  - `align_host_env(port)` 归一化规则：对首个 `HOST_SERVER` 行经 `_env_value` 去引号取值后，原始字符串 trim 且小写后为 `"null"`/`"none"`、或 `urlsplit` 解析抛 `ValueError`、或 scheme 不在 `("http", "https")` 内、或 `hostname` 为空/trim 后为空、或 `hostname` 小写为 `"null"`/`"none"`、或 `hostname` 含空白字符时，统一回退归一化为 `http://127.0.0.1:<port>`；合法值保留原 scheme、hostname（IPv6 补方括号，非 loopback 自定义域名/IP 保留原 hostname）与路径并修正端口为真实 `port`。结果统一写回 `app/.env`（`HOST_SERVER = '<new_host>'`）并赋 `os.environ["HOST_SERVER"] = new_host`；`REDIRECT_URL` 为空、含 `<` 占位符、host 为 loopback 或端口与真实 `port` 不一致时从 `.env` 与 `os.environ` 删除（使上游 `default_redirect_url(broker)` 用对齐后的 `HOST_SERVER` 推导 `/<broker>/callback`），用户显式配置的端口匹配且非 loopback 的 `REDIRECT_URL` 予以保留。
- **边界与禁项**：`app.net.fetch` 不适合承接 OpenAlgo 会话与 API（受 `meta.json` allowlist 的 hostname 匹配与 loopback 限制，见 6.2），页面统一走 worker `http`；不开设私有 OAuth 回调转发端口、不改 `X-Frame-Options`/CORS 去迁就 iframe 嵌套、不在 URL 参数中明文搬运 Flask session cookie、不在缺真实 `api_key` 时由桥层伪造或注入凭据。原生桥无 `isRemote` 字段，`system.openExternal` 属 `spaceFrame.ts` `LOCAL_METHODS` 在查看端客户端本机执行；远控客户端（手机 App/远端浏览器）点 `openNativeBrokerEntry` 时本机 `127.0.0.1` 指向远控客户端自身，故远控下推荐方式 A 是在**宿主本机系统浏览器**完成 OAuth 回调闭环（token 落 DB）后回到远控界面触发 `resumeBrokerAfterReturn` 自动同步，不伪造跳转破坏 `state`/`broker_login` nonce 与 Cookie 安全。

### 6.6 跨形态统一结论与远控物理网络边界

综合第 4 节（4.3、4.5、4.7）与 6.5 节源码事实，当前跨形态完整流程结论如下：

1. **桌面 WebView（客户端即宿主本机）**：MiniApp 内点击外部 OAuth 券商登录 → `__openalgoOpenBrokerLogin` 识别外部跳转 → `openNativeBrokerEntry` 经 `backendInfo` 取得 `http://127.0.0.1:<真实port>` 并调 `window.app.system.openExternal` 在桌面系统浏览器打开 `http://127.0.0.1:<port>/broker` → 用户在系统浏览器完成 OpenAlgo 登录与券商授权、回调 → 回到 MiniApp 窗口触发 `onActivate`/`focus`/`visibilitychange` → `resumeBrokerAfterReturn` 经 `/auth/session-status`（已 `logged_in`）或 `POST /auth/broker/resume`（已有 `"user"`）或引导 `/login`（worker 无 `"user"`）完成 worker session 同步，`syncBrokerSession()` 更新 `useAuthStore` 后，数据面 `/api/v1/*` 经 worker 携带显式 `apikey` 调用。普通 `https://` 外链（非券商登录跳转）与界面右下角文档/AGPL 链接统一由 `entry.tsx` 捕获阶段 `<a>` 拦截与 `w.open` 包装走 `window.app.system.openExternal(原完整 URL)` 原址打开。
2. **NSH 远控（手机 App / 远控浏览器）的物理网络边界**：`system.openExternal` 属于 `spaceFrame.ts` `LOCAL_METHODS`，在**运行界面的客户端本端设备**执行；而 `worker.js` 与 `backendInfo()` 返回的 `http://127.0.0.1:<port>` 位于**宿主设备**上。
   - 手机在本地系统浏览器打开 `http://127.0.0.1:<port>/broker` 时，`127.0.0.1` 指向**手机自身**，物理上无法访问宿主桌面的 loopback 端口；若 `REDIRECT_URL` 配为 `127.0.0.1` 或 `localhost`，券商 OAuth 回调同样回不到宿主。
   - 因此代码不伪造「远控手机本地打开 `127.0.0.1` 即可完成外部 OAuth」的完整流程。推荐方式 A：由用户在**运行后端的宿主 Windows 本机系统浏览器**打开 `/broker`（回调须满足 OAuth `state`/`broker_login` nonce 与 `"user"` session cookie 校验），完成 OAuth 授权使 token 落库后回到远控界面触发 `resumeBrokerAfterReturn` 经 `/auth/broker/resume` 原生链同步会话。若需远控手机直接走通 OAuth 跳转（方式 B），原生前提是后端监听地址（`FLASK_HOST_IP` 等）与 `HOST_SERVER`/`REDIRECT_URL` 配成**手机网络可达的局域网 IP 或域名**（`align_host_env` 保留非 loopback 自定义 hostname 不覆写），券商开发者后台登记的回调 URL 与该 `REDIRECT_URL` 一致，并由能访问该地址的系统浏览器完成 OpenAlgo 登录与授权；同时注意当前 `openNativeBrokerEntry` 传给 `openExternal` 的是 `backendInfo()` 的 loopback `baseUrl`，方式 B 下远控手机应在手机浏览器手动访问可达局域网/域名基址的 `/broker` 完成登录授权。
   - 若现场只有 loopback 可达条件：在**桌面端系统浏览器**完成外部 OAuth（token 已落 DB），远控 MiniApp 回到前台后按 `resumeBrokerAfterReturn` 原生链经 `/auth/broker/resume` 或在 MiniApp 内 `/login` 登录恢复 worker session 的 token 与 `api_key`；也可直接选用站内表单（`form`）或保存密钥直连（`saved_keys`）类券商模式。
3. **为什么不把回调放进 `srcdoc` iframe**：`srcdoc`（opaque origin，远控下还嵌在 `MINIAPP_FRAME_CSP` 外层页内）中的 iframe 跳后端回调属于跨站子框架请求，`SameSite=Lax` 不携带 session cookie，且受 OpenAlgo `X-Frame-Options: DENY` / `frame-ancestors 'self'`、跨源 `/auth/*` 无 CORS、远控外层 CSP `frame-src blob: data:` 与 `form-action 'none'` 多重拦截，回调后的相对 302 还会破坏 MiniApp 宿主环境。
4. **MCP 会话与数据面稳定性**：MCP 子进程与 worker 各自独立持有连接参数与 `apikey`，`/api/v1/*` 由 `apikey` 鉴权（蓝图豁免表单 CSRF）；`POST /auth/broker/login`、`/auth/broker/resume` 只改变对应 cookie 容器的 session，不终止其他 worker/MCP 的 API key 有效性。券商 `auth_token` 存 DB，MiniApp worker 重启或后端重启后可经 DB token 恢复会话。

### 6.7 证据边界说明

- 本文所有 OpenBitFun 机制结论均以 `E:/lvpa-baselines/openbitfun`（`main` commit `3dab058366d460e6ec142852211cc2a9bebefc6f`）正读源码及种子 `crates/wiring/seams.json` 对该源码的合成补丁为准；种子侧结论引用自 `E:/openlvpa` 仓库（上游仓 `https://github.com/1688mengdie/openlvpa`）当前工作区的 `crates/seams/edge/assets/openalgo/`（`worker.js`、`index.html`、`meta.json`、`openalgo_start.py`、`locales.json` 等）与 `scripts/openalgo-miniapp.mjs`、`scripts/openalgo-miniapp-entry.tsx`、`scripts/openalgo-payload.mjs`、`crates/seams/edge/src/quant_eco.rs`；OpenAlgo 会话与 OAuth 细节引用自 `E:/lvpa-baselines/openalgo`（声明分支 `main`，本地 HEAD commit `66e7318a2b836fa2342a71421319bd35e680cced`）。
- `SpaceFrameSession` 最终调用的 `this.deps.openUrl(url)` 指向宿主外层包（`nsh`）注入的系统打开函数，其实现文件不在本仓库源码树内；本文如实锚定到 `SpaceFrameSession` 的 `openUrl` 调用点及宿主自身 OAuth 走 `openUrl` 的同通道事实，不虚构该外部包的内部代码位置。


### 6.8 原生自定义指标、内置 Bundle 编译与 Space 沙箱补充契约（函数签名级）

1. **内置 MiniApp bundle 与编译链**：
   - 上游 `src/crates/contracts/product-domains/src/miniapp/builtin.rs` 定义 `pub struct BuiltinMiniAppBundle { pub id: &'static str, pub version: u32, pub meta_json: &'static str, pub html: &'static str, pub css: &'static str, pub ui_js: &'static str, pub worker_js: &'static str, pub esm_dependencies_json: &'static str }`；常量 `BUILTIN_APPS` 固定列出 5 个官方内置应用：`builtin-gomoku`、`builtin-daily-divination`、`builtin-regex-playground`、`builtin-coding-selfie`、`builtin-ppt-live`，全部为 `ui.js`＋`worker.js` 单文档结构，无自带 HTTP 监听端口或外部 Python 后端进程字段；`builtin.rs` 的 `builtin_content_hash` 参与内容版本比对。OpenAlgo MiniApp 属于在此原生容器上扩展「Python 后端自启＋worker 代连回环＋原生指标/路由」的形态，地位与释放目录同官方内置 MiniApp。
   - `src/crates/contracts/product-domains/src/miniapp/compiler.rs` 的 `compile` / `compile_with_request` 调 `compile_internal(..., market_strict)`：编译产物将 `ui.js` 作为 `<script type="module">` 内联进单文档 HTML，**不注入 `<base>` 标签**；因此上游代码里的相对模块路径在 `srcdoc` 下不能直接靠相对 URL 解析，种子 `customIndicatorPlugin`/`__oaLoadCustomModule` 将模块源码获取改为经桥/worker 拉取后生成 `blob:` URL 再 `import()`，加载后仍交回原生 `customIndicators.ts` 的 `registerOnce` 注册，不改注册表机制。接缝 `bridge_builder.rs` `build_csp_content` 的 `script-src` 已含 `blob:`（接缝 #61），`blob:` 动态 `import()` 不被 CSP 拦截。
   - `builtin.rs` 释放后内容哈希与种子侧 `seed-stamp.json`/`seed_bundle` 触发 `ensure_runtime_synced`：仅在内置 bundle 内容变化或运行时未同步时执行同步；`openalgo_user_path` 命中的路径由 `openalgo_sync_tree` 跳过且同步逻辑从不删除目标目录多余文件。
2. **Space 沙箱桥方法分类与关闭语义**（上游 `src/nsh-ui/src/spaceFrame.ts`）：
   - 桥 RPC 内 `window.app` 的 `_rpc(method, params)` 发送 `window.parent.postMessage({ jsonrpc: '2.0', id, method, params }, '*')` 并按 `id` 匹配响应；`app.call(method, params)` 即 `_rpc('worker.call', { method, params })`。
   - `SPACE_FRAME_SHIM`：平时 `window.parent` getter 返回 `window` 自身，握手瞬间放行真实 parent；重写 `window.postMessage` 把满足 `isHostMsg`（`jsonrpc === '2.0'`，或 `method` 以 `openbitfun/` 开头，或 `type` 以 `openbitfun:` 开头）的消息经 `window.nsh.postMessage(JSON.stringify(data))` 外送，普通同窗口 `postMessage` 走原生 `nativePost`；`__obfSpaceDeliver(data)` 在页面内派发 `new MessageEvent('message', { data, source: window })`，与桥内 agent 分支 `if (e.source !== window.parent) return` 自洽。
   - `SHELL_ONLY` 方法集（`dialog.*`、`clipboard.readText`、`system.revealInFolder`、`notifications.system` 等依赖本地 Shell UI 的方法）在非 window 模式（如远控浏览器壳）直接抛错拒绝；私有方法 `authorizeLocal`、`grantSelectedPath` 禁止页面直接调用。`LOCAL_METHODS = {"system.openExternal", "clipboard.writeText", "system.saveFile"}` 经 `authorizeLocal` 授权后由当前查看端客户端本机执行（`system.openExternal` 限 `^https?://`）；其中 `SpaceFrameSession.close` 只发送 `miniapp_inline` `close` 释放当前设备视图租约，浏览器壳 `browserShell.ts` 的 `close()` 是空操作，不能关闭远端浏览器标签页。
3. **自定义指标后端与前端注册契约**（上游 OpenAlgo）：
   - 后端蓝图 `blueprints/custom_indicators.py`：`INDICATORS_DIR = Path("strategies") / "indicators"`，`custom_indicators_bp` 挂载于 `/custom-indicators`；路由 `index()`（列表）与 `module(filename)`（按文件名读源码）均带 `@check_session_validity` 装饰器。指标文件落 `<释放根>/app/strategies/indicators/`，前端请求 `/custom-indicators/<filename>?v=<mtime>` 获取源码。
   - 前端 `customIndicators.ts`：`urlOf` 生成 `/custom-indicators/<file>?v=<mtime>`，`importOnce` 做动态 `import()` 模块缓存，`registerOnce` 调模块默认导出（签名为 `({ registerIndicator }) => ...`）注册指标，`guardCalc`/`calcOutputError` 校验计算输出。
   - 指标定义对象契约：`id`、`name`、`category`、`placement`（`'pane'` 副图或 `'onchart'` 主图）、`inputs`、`plots`，核心计算入口 `calc(bars, settings, store, ctx)` **必须同步返回**非数组对象，且每个 plot 输出数组长度严格 `=== bars.length`，`bars[i].time` 为 UTC epoch 秒。外部异步数据的原生接入方式是在 `attach(ctx)` 中维护 `ctx.store` 缓存、用 `AbortController` 取消请求并调用 `ctx.requestRecompute()`（清理函数随卸载执行），或使用原生 `createTier2Indicator`（按 `<= bar.time` 对齐、不插值不前视、前导无数据给 `null` 不补 `0`）。
4. **OBP 远控通道与 `miniapp_inline` 封闭协议补充**：
   - OBP 服务端（`src/crates/adapters/obp/src/server/http.rs`）HTTP 路由仅有 `/obp`（WebSocket upgrade）、`/obp/session`、`/obp/pair`、`/obp/miniapp-frame.html`、`/pair` 及 Mesh 的 `/obp/mesh/info` 与 `static_files` fallback（`static_files` 只服务 NSH 前端静态资源并做 canonical path 防 `..` 校验），**没有**通用 `/proxy` 或 `/miniapp/*` HTTP 反代路由。WebSocket 唯一调用入口 `call` 经 `scope.rs` `check_command` → `check_wire_command_rpc` 做 scope 与 `operation(command)` 白名单检查；`miniapp_inline` 在远控操作表（`remote_surface/table.rs`）中登记为 `Proxied`，其内部再由 `inline.rs` 的 `INLINE_METHODS`/`WINDOW_ONLY_METHODS` 封闭白名单约束。因此远端页面与宿主后端之间唯一原生数据通道是「桥 RPC → `miniapp_inline` → worker `http` → `127.0.0.1:<port>`」，而非远控通道透传任意 TCP/HTTP 流。

## 7. 种子券商插件、合成补丁与 MiniApp 桥接审计

本章审计 OpenLVPA 种子对 OpenAlgo 与 OpenBitFun 的吸收、转换与定制落点，判定当前机制如何承接原生契约。判定标签统一为三类：

- **符合原生（继承）**：未改上游源码或行为与上游原生契约完全一致（种子自写插件满足上游接口契约亦归此类）；
- **转换承接必需**：workspace 位置、MiniApp 沙箱/宿主桥、内置运行时释放或资源配置等位置与资源契约变化所必需的承接；
- **最小硬编码冲突定制**：上游硬编码常量、白名单或默认值与需求冲突，且无法通过上游参数/配置绕开时所做的最小调整。

### 7.1 审计基线与原生契约锚点

- **取证基线**：
  - `openbitfun` 只读原料树 `E:/lvpa-baselines/openbitfun`：`main` commit `3dab058366d460e6ec142852211cc2a9bebefc6f`；
  - `openalgo` 只读原料树 `E:/lvpa-baselines/openalgo`：声明分支 `main`（本地 HEAD commit `66e7318a2b836fa2342a71421319bd35e680cced`，上游声明分支为 `main`）；
  - 种子 `scripts/absorbed-sources.json` 声明两棵吸收树均取 `main` 分支最新提交；
  - 种子仓库 `E:/openlvpa`（上游仓 `https://github.com/1688mengdie/openlvpa`）当前已落盘的源码工作区。
- **路径约定**：下文 `app/` 指合成后 OpenAlgo 运行时源码根 `<释放根>/app/`（`buildOpenAlgoRuntime` 由 `openalgo` 原料树复制并打补丁生成），`brokers/` 种子源路径为 `crates/seams/edge/assets/openalgo/brokers/`（合成复制到 `app/broker/`），`openbitfun` 补丁文件路径为相对 OpenBitFun 源码根的路径（由 `crates/wiring/seams.json` 定位声明）。
- **核心原生契约锚点**：
  - 登录与回调：`blueprints/brlogin.py` `_broker_callback` 对专门名单（如 `CALLBACK_START_BROKERS`）走专属分支，其余走末尾通用 `else`（`auth_function(code)` 返回 `(auth_token, error_message)` 二元组），校验 `session["user"]` 与 `has_pending_login` nonce，POST 校验 `_form_csrf_ok()`；`utils/broker_login.py` `login_url(keys, state)` 对未列入专门分支的券商末尾兜底返回 `f"/{broker}"` 或 `f"/{broker}/callback"`（7 个自建源均命中 `/<broker>/callback` 兜底）；`blueprints/core.py` `setup()` 建号时自动调用 `upsert_api_key` 生成平台 API key，`blueprints/auth.py` `login()` 登录成功自动调用 `_try_resume_broker_session(username)` 从 DB 恢复券商 token 到 session。
  - 密钥解析：`utils/broker_keys.py` `resolve(broker)` 从环境变量/DB 解析 `BrokerKeys`，无凭据返回 `None`；`database/broker_keys_db.py` `save_broker_keys` 首次保存要求 `api_key` 非空；`utils/broker_keys.py` `_never_expires(broker)` 默认对 `broker_type(broker) == "crypto"` 免日切，`pin_keys_for(broker)` 在 token 读取后把该券商 keys 固定到当前请求上下文。
  - 行情、资金与下单：`services/history_service.py` `get_history_with_auth` 对非 DB 响应补 `oi` 列（上游默认补 `0`）；`utils/constants.py` `SUPPORTED_INTERVALS` 为 23 项（`1s/5s/10s/15s/30s/45s/1m/2m/3m/5m/10m/15m/20m/30m/1h/2h/3h/4h/D/W/M/Q/Y`），不含 `aggTrades`；`restx_api/data_schemas.py` `HistorySchema.interval` 用 `validate.OneOf(SUPPORTED_INTERVALS)` 校验；`utils/symbol_utils.py` `validate_symbol_exchange(symbol, exchange)` 做 `exchange.upper()` 并查 `get_token` 主合约表（symbol 大小写敏感），`is_future(symbol, exchange)` 判断 `FUT` 后缀；`MarginData` 约定五键 `availablecash/collateral/m2mrealized/m2munrealized/utiliseddebits` 为数值字符串；上游服务层 `modify_order` 期望 `(response_data, status_code)` 二元组、`cancel_all_order_service` 期望 `(canceled_order_ids, failed_order_ids)`。
  - MCP 与密钥：`mcp/mcpserver.py` 仅接受 `sys.argv[1]`（平台 API key）与 `sys.argv[2]`（后端 host），`len(sys.argv) < 3` 抛 `ValueError`，不读取 `API_KEY` 环境变量，`api(api_key, host)` 一次派生 `base_url` 与 `ws_url`；平台 API key 加密存于 `app/db/openalgo.db` 的 `api_keys` 表（`database/auth_db.py` `ApiKeys.api_key_encrypted` + `decrypt_token`），平台 API key 不在 `.env`（`.env` 存 `BROKER_API_KEY`、`API_KEY_PEPPER`、`FERNET_SALT`、`DATABASE_URL` 等）；`blueprints/health.py` `simple_health` 返回含 `serviceId: "openalgo"` 的健康 JSON，且该端口即 Flask 直接监听端口，无额外代理端口。
  - MiniApp 宿主桥与多语：业务数据经 worker `http` RPC（页面注入 fetch 或 `apiClient`）访问 loopback 后端；上游 OpenAlgo React 前端本身无 i18n 框架（原料源码为英文字面量，MiniApp 合成构建期经 `miniappI18nPlugin` 对展示位做 AST 转换，见 7.2.4），宿主原生多语接口是 `window.app.locale`、`window.app.t(table, fallback)`、`window.app.onLocaleChange(fn)`、`openbitfun/request-locale` 与 `meta.json` `i18n.locales`；`window.app.system.openExternal(url)` 与 `window.app.onActivate(fn)` 为宿主原生系统打开与窗口激活事件接口。

### 7.2 逐项审计表

#### 7.2.1 合成补丁 `patchOpenAlgoNativeDataRoutes`（`scripts/openalgo-payload.mjs`，共 28 处 `replaceOnce`）

以下 28 项是 `patchOpenAlgoNativeDataRoutes` 全部 28 处 `replaceOnce` 修改点（第 1–23 项为交易所白名单、券商常量、会话与登录放行修改，第 24–28 项为 `/api/v1/history` 的 `data_type` 参数与逐笔分支补丁），OpenAlgo Python 后端其余源码（包括 `mcp/mcpserver.py`、`utils/broker_keys.py` `resolve`、`utils/broker_login.py` `login_url`、`blueprints/brlogin.py` 分支结构、`SUPPORTED_INTERVALS`）保持上游原文继承：

| # | 目标文件与符号 | 机制与原生契约依据 | 定类/性质 | 作用与必要性 |
|:--|:--|:--|:--|:--|
| 1 | `app/utils/constants.py` `VALID_EXCHANGES` | 在原生列表中加入 `SH/SZ/BJ/SHFE/DCE/CZCE/CFFEX/INE/GFEX` 9 个国内交易所代码 | 最小硬编码冲突定制 | 上游 `VALID_EXCHANGES` 硬编码不含中国所，所有 `OneOf(VALID_EXCHANGES)` schema 据此统一放行 |
| 2 | `app/utils/broker_keys.py` `BROKER_NAMES` | 增加 7 源显示名（`cngm` CNGM 掘金、`cntqsdk` TqSdk 天勤、`cnhistory`、`cnquotes`、`binance`、`okx`、`bybit`） | 转换承接必需 | 使原生设置页与登录页展示可读的中文/品牌名称 |
| 3 | `app/utils/broker_setup_guide.py` `GUIDES` | 增加 7 源配置指南：`cngm` 的 `api_key`（GM Token）与 `api_secret`（Account ID）`required: False`；`cntqsdk` 的 `api_key`（账号）与 `api_secret`（密码）`required: True` 且 `sign_in: "saved_keys"`；5 公共源 `fields: ()` | 最小硬编码冲突定制 | 原生向导按 `GUIDES` 硬编码字段生成配置表单与必填校验；引导 `cntqsdk` 账号密码入库，5 公共源与 `cngm` 免必填引导 |
| 4 | `app/services/history_service.py` `get_history_with_auth` | 仅对 7 自建源把缺失列或 `NaN` 的 `oi` 输出为 `None`（JSON `null`），其余源保持上游补 `0` | 最小硬编码冲突定制 | 上游对所有源强制 `oi` 补零会把缺持仓量伪造成 `0`；限定自建源缺值输出 `null` |
| 5 | `app/frontend/src/hooks/useSupportedExchanges.ts` `FNO_CODES` | 集合加入国内期货 6 所（`SHFE/DCE/CZCE/CFFEX/INE/GFEX`） | 最小硬编码冲突定制 | 前端衍生品交易所集硬编码为印度所与加密所，须纳入国内期货所 |
| 6 | `app/frontend/src/hooks/useSupportedExchanges.ts` `FALLBACK_EXCHANGES` | 数组加入 9 个国内交易所代码 | 最小硬编码冲突定制 | 交易所回退列表硬编码，须与后端 `VALID_EXCHANGES` 对齐 |
| 7 | `app/utils/broker_keys.py` `_never_expires` | 条件由 `broker_type(broker) == "crypto"` 扩为包含 4 个国内源（`cngm,cntqsdk,cnhistory,cnquotes`） | 最小硬编码冲突定制 | 国内券商会话不采用印度 IST 时区每日午夜日切规则 |
| 8 | `app/utils/session.py` `is_session_expiry_disabled` | 免过期判定扩展纳入上述 4 个国内源 | 最小硬编码冲突定制 | 原生 session 过期判断读取该开关，需同步覆盖国内源 |
| 9 | `app/utils/session.py` `get_session_expiry_time` | `crypto_login` 分支条件纳入上述 4 个国内源 | 最小硬编码冲突定制 | 与 `_never_expires`/`is_session_expiry_disabled` 保持一致，国内会话按非日切逻辑计算有效期 |
| 10 | `app/database/market_calendar_db.py` `SUPPORTED_EXCHANGES` | 列表加入 9 个国内交易所代码 | 最小硬编码冲突定制 | 交易日历模块硬编码支持的交易所集合，须加入国内所 |
| 11 | `app/database/market_calendar_db.py` `DEFAULT_MARKET_TIMINGS` | 写入国内期货 6 所（`SHFE/DCE/CZCE/CFFEX/INE/GFEX`）`start_offset: 23400000, end_offset: 45000000`（按 IST 午夜基准对应 IST 06:30–12:30、北京时间 09:00–15:00）与沪深北 `SH/SZ/BJ` `start_offset: 25200000, end_offset: 45000000`（IST 07:00–12:30、北京时间 09:30–15:00） | 最小硬编码冲突定制 | 上游 `MarketTiming` 为单区间时段模型，偏移基准为 IST 午夜（偏移量 = 北京当日偏移 − `9000000` ms），单区间结构不支持表达午休两段交易与夜盘分段；换算后窗口与北京时间交易时段对齐 |
| 12 | `app/blueprints/python_strategy.py` `EXCHANGE_CHOICES` | 下拉列表增加国内 6 期货所与 3 股票所 | 最小硬编码冲突定制 | Python 策略托管页交易所选项硬编码，须支持用户选择国内所 |
| 13 | `app/utils/constants.py` `CRYPTO_BROKERS` | 由 `{"coindcx", "deltaexchange"}` 扩为加入 `"binance", "okx", "bybit"` | 最小硬编码冲突定制 | 原生加密券商集用于行情/周期/货币单位等分流判定，须包含新增 3 加密源 |
| 14 | `app/utils/constants.py` `FNO_EXCHANGES` | 集合并入国内期货 6 所 | 最小硬编码冲突定制 | 衍生品/合约表分类逻辑引用该硬编码集合 |
| 15 | `app/utils/symbol_utils.py` `is_future` | 对国内期货 6 所返回 `not symbol.endswith(("CE", "PE"))`（非期权后缀即期货），其余保持 `symbol.endswith("FUT")` | 最小硬编码冲突定制 | 国内期货代码（如 `rb2606`、`CF601`）不以印度 `FUT` 结尾，需按国内命名排除期权 `CE/PE` |
| 16 | `app/restx_api/data_schemas.py` `F_AND_O_EXCHANGES` | 列表加入国内期货 6 所 | 最小硬编码冲突定制 | REST schema 独立的 F&O 交易所 list 常量，须与 `FNO_EXCHANGES` 同步 |
| 17 | `app/database/token_db_enhanced.py` 合约查询过滤（`inst_type == "FUT"` 分支） | 原 `not symbol_upper.endswith("FUT")` 条件后增加 `and (symbol_data.instrumenttype or "").upper() != "FUT"` | 最小硬编码冲突定制 | 上游按印度 symbol 尾缀筛选期货会漏掉国内 `FUT` 合约，须按 `instrumenttype` 放行 |
| 18 | `app/frontend/src/components/trading/SymbolSearchDialog.tsx` 交易所类别映射 | 增加 `SH/SZ/BJ` 为 `Cash`、`SHFE/DCE/CZCE/INE/GFEX` 为 `Commodity`、`CFFEX` 为 `F&O` 标签 | 最小硬编码冲突定制 | 前端合约搜索分组标签硬编码映射，缺项导致国内交易所分组标签缺失 |
| 19 | `app/frontend/src/lib/trading/terminal.ts` `DERIVATIVE_EXCHANGES` | 集合加入国内期货 6 所 | 最小硬编码冲突定制 | 终端衍生品参数面板以该集合判断交易所类型 |
| 20 | `app/frontend/src/lib/trading/terminal.ts` 产品类型列表函数 | 国内期货 6 所返回 `['NRML', 'MIS']`，其余保持 `DERIVATIVE_EXCHANGES.has(exchange) ? ['MIS', 'NRML'] : ['MIS', 'CNC']` | 最小硬编码冲突定制 | 国内期货保证金体系为 NRML 而非印度现货 CNC |
| 21 | `app/utils/broker_keys.py` `_resolve_or_refuse` | 当 `resolve(broker)` 为 `None` 且 `broker` 属于 6 免密钥源（`cngm,cnhistory,cnquotes,binance,okx,bybit`）时返回本次登录临时空 `BrokerKeys(source="public", ...)`；`resolve` 本体不改 | 最小硬编码冲突定制 | 上游 `resolve` 为 `None` 一律拒绝登录；6 源凭据来自终端本地 token 或公开接口无需预存 key |
| 22 | `app/utils/broker_keys.py` `pin_keys_for` | 跨券商 pin 分支中 `resolve(broker)` 为 `None` 时对 6 免密钥源返回 `True`（其余券商 `False`；同 broker / 未发布新 key 的原生分支不变） | 最小硬编码冲突定制 | 允许 6 源在未预存 broker key 时固定/延续登录上下文，不扩散到需要 key 的券商；但第 21、22 项只改局部特判而未改 `resolve` 本体，导致登录 commit 阶段 `resolve()` 仍返回 `None` 触发 `_commit_refusal` 拒存（根因与归并修正见 8.3） |
| 23 | `app/frontend/src/pages/BrokerSelect.tsx` 登录按钮启用条件 | 由 `broker.configured` 改为 `broker.configured \|\| ['cngm','cnhistory','cnquotes','binance','okx','bybit'].includes(broker.id)` | 最小硬编码冲突定制 | 原生未 `configured` 时按钮为配置引导，6 免 key 源需可直接点击发起登录；`cntqsdk` 不在名单内仍须先保存账号密码 |
| 24 | `app/restx_api/data_schemas.py` `HistorySchema` | 在 `source` 字段声明后新增 `data_type = fields.Str(required=False, validate=validate.OneOf(["bars", "aggTrades"]))` | 最小硬编码冲突定制 | 为原生 `/api/v1/history` 增加可选逐笔数据类型参数，未传或 `"bars"` 不影响原有 K 线请求 |
| 25 | `app/restx_api/history.py` `History.post` 参数提取 | 在 `source = history_data.get("source", "api")` 后读取 `data_type = history_data.get("data_type")` | 最小硬编码冲突定制 | 从校验后的 JSON 请求体取出 `data_type` 传给服务层 |
| 26 | `app/restx_api/history.py` `History.post` 调用 `get_history` | 调用 `get_history(..., source=source)` 末尾增加关键字参数 `data_type=data_type` | 最小硬编码冲突定制 | 把 `data_type` 透传至 `services/history_service.py` `get_history` |
| 27 | `app/services/history_service.py` `get_history` 函数签名 | 签名末尾增加 `data_type: str \| None = None`（位于 `background: bool = False` 之后） | 最小硬编码冲突定制 | 以可选默认参数扩展 `get_history`，保持所有既有调用方签名兼容 |
| 28 | `app/services/history_service.py` `get_history` `data_type == "aggTrades"` 分支 | 在 `source` 合法性检查之前插入 `data_type == "aggTrades"` 分支：调 `get_auth_token_broker(api_key)` 验 Key（无效返回 403 `"Invalid openalgo apikey"`），`start_date`/`end_date` 转 UTC 日界 `s_ms` 与 `e_ms`（结束日 `+ 86_399_999` ms），经 `native_perp_symbol(symbol)` 归一后调 `broker.cnhistory.hist1m.read.get_agg_trades(...)`，成功返回 200 `data_type="aggTrades"`、`data_source="cnhistory_agg_trades"` 与 `data` 记录列表，异常返回 500 `status="error"`；当前插入串首行多余的局部 `from database.auth_db import get_auth_token_broker` 须删除以消除对模块顶部全局导入的局部遮蔽（见 8.4） | 定制承接必需 | 在原生 `/api/v1/history` 内提供按需归档并读取逐笔 `aggTrades` 的真实接口，无需私有 HTTP 路由，同时保持 `SUPPORTED_INTERVALS` 23 项周期不变 |

保持上游原生、未打补丁的契约边界（与上表共同构成完整结论）：
- `app/mcp/mcpserver.py` **100% 上游原文继承**，零补丁（不改参数解析、不读 `API_KEY` 环境变量、不改 stdout 日志行为）。
- `utils/broker_keys.py` `resolve` 本体在当前已落盘补丁中未改（仅第 21、22 项改 `_resolve_or_refuse` 与 `pin_keys_for` 局部特判）；该现状造成 8.3 所述 `stage_broker_keys` 与 `_commit_refusal` 两侧 `resolve` 结果不一致的根因，最小修正方向是把 6 免密钥源公共空 key 兜底前移至 `resolve` 并撤掉局部特判；当前无全局 `configured` 恒为 True 补丁（仅第 23 项放宽特定 6 源按钮点击条件）。
- `utils/broker_login.py` `CALLBACK_START_BROKERS` 未扩充；`blueprints/brlogin.py` 无新增 `elif` 专属分支（7 源 `authenticate_broker(code=None)` 返回 `(auth_token, error_message)` 走通用 `else` 分支，`login_url` 走 `/<broker>/callback` 兜底）。
- `validate_symbol_exchange` 原生合约表校验完整保留，无跳过补丁；`SUPPORTED_INTERVALS` 保持原生 23 项，其 `interval` 参数不接受 `aggTrades` 作为 K 线周期；逐笔数据通过同接口的可选参数 `data_type="aggTrades"`（第 24–28 项）获取。

#### 7.2.2 种子券商插件与共享模块（`crates/seams/edge/assets/openalgo/brokers/` → 合成后 `app/broker/`）

| 文件与函数/类/符号 | 机制与原生契约依据 | 定类/性质 | 作用与必要性 |
|:--|:--|:--|:--|
| 7 个插件 `plugin.json` | `binance/okx/bybit` 的 `broker_type: "crypto"`（`supported_exchanges: ['CRYPTO']`）；`cngm/cntqsdk/cnhistory/cnquotes` 的 `broker_type: "IN_stock"`，其 `supported_exchanges` 声明国内期货所/股票所/CRYPTO 等交易所 | 符合原生（继承） | 按上游插件元数据字段声明，`broker_type()` 读取该值；国内期货分类由 7.2.1 常量扩充与合约表共同承接 |
| 各插件 `api/auth_api.py` 的 `authenticate_broker(code=None)` | 7 源均返回 `(auth_token, error_message)` 二元组：`cntqsdk` 由 `_credentials()` 读 DB keys（`api_key` 账号、`api_secret` 密码）或环境变量登录；`cngm` 有 token 用 token（Account ID 存 `api_secret`），无 token 回退 `gm_session.local_token()`；其余 5 源免外部券商凭据返回会话兼容凭据 | 符合原生（继承） | 对齐 `brlogin.py` 通用 `else` 分支二元组解包与 `handle_auth_success`/`upsert_auth` 入库格式 |
| `cngm/api/gm_session.py` `local_token()` 与桥进程管理 | 从本机掘金终端（`gmterm-serv`）本地会话读取有效 token；桥子进程以 `subprocess.Popen` 拉起 `gm_bridge.py`，识别断连特征后重建桥进程实现死桥复用 | 符合原生（继承） | 掘金 SDK 依赖本机终端会话，插件封装本地 token 获取与桥自愈，不修改上游 OpenAlgo 源码 |
| `cngm/api/gm_bridge.py` 与 `cnhistory/hist1m/gm_download.py` 的 `csdk` 加载 | 以 `importlib.util.find_spec("gm")` 从当前解释器 `Lib/site-packages` 定位 `gm/csdk`，用 `os.add_dll_directory` 注册 DLL 搜索目录 | 转换承接必需 | `gm==3.0.185` 统一安装在 `<释放根>/python/Lib/site-packages` 标准包目录，直接按当前解释器解析，无外部依赖目录 |
| `cngm/api/data.py` `get_history` / `_bar_open_ts` / `_quote_dict` / `get_oi` | 主连与普通合约返回真实 `oi` 持仓量列，无真实值给 `None`（object 列）；`_bar_open_ts` 优先取 bar 开盘时刻字段 `bob`，缺失时以 `eob` 减去对应周期秒数换算为 bar 开盘时间戳（日线按 `86400` 秒）；K 线与快照的价格、`volume`、`oi` 均经 `_opt_float` 解析，缺值或 NaN/inf 给 `None`（`volume` 转 `Int64` 可空整数列），`open` 缺失或 `<= 0` 的 bar 跳过；`get_depth` 对不足五档的档位价格与量给 `None`，不构造伪档位价格 | 定制（自建数据源插件） | 保证持仓量、价格、成交量与 K 线时间戳真实，缺数据不补零；bar 时间戳与上游 K 线开盘时刻语义对齐 |
| `cngm/api/order_api.py` `modify_order` / `cancel_all_orders_api` / `close_all_positions` 与 `_shared/http_feed.py` `make_order_api` | `modify_order` 返回 `(dict, 400)` 显式不支持改单；公共行情源工厂 `make_order_api._cancel_all` 直接 `raise RuntimeError(...)` 如实报错，不返回空成功列表；`cngm` `close_all_positions` 读取真实持仓可用量并按上期所/上期能源今仓（`CLOSETODAY`）与昨仓（`CLOSE`）拆腿，按盘口价构造 LIMIT（无盘口价回退 MARKET）保护价经 `place_order_api` 下单，逐腿捕获异常统计成功数与失败原因并据此返回状态码 | 定制（自建数据源插件） | 撤单与平仓结果反映真实下单回执，失败不冒充成功；国内期货今昨仓与交易所平仓规则契合上游 `place_order_api` 链 |
| `cngm/api/funds.py` 与 `cntqsdk/api/funds.py` `get_margin_data` | 返回五键两位小数字符串（缺值为 `None`）：`availablecash/collateral/m2mrealized/m2munrealized/utiliseddebits`；`cngm` 的 `get_cash` 失败或响应无可用资金字段时抛错，缺值字段可回退从持仓汇总（`fpnl`/`realized_pnl`）计算，仍无真实值则经 `_fmt(None)` 给 `None`；`cntqsdk` 经 `session.call` 串行读取 `get_account()` 字段，`clean_float` 非有限值给 `None` | 定制（自建数据源插件） | 保持上游 `MarginData` 五键 schema 兼容，同时遵守资金字段缺真实数据不补零契约 |
| `_shared/delta_est.py`（`record_quote` / `classify` / `bucket_start_ms` / `read_buckets` / `BUCKET_MS` / `WEEK_ANCHOR_MS`）与 `cntqsdk/api/data.py` `BrokerData.get_history` / `fetch_tq_quote` | 采用盘口价差法在独立 WAL SQLite `cn_delta_est.db`（表 `bars`、`snaps`）真实累积估算：成交价 `>= ask1` 归主动买、`<= bid1` 归主动卖，价差内或缺盘口固定归主动买，满足 `buy_volume + sell_volume == delta_volume` 守恒，来源标注 `delta_source="quote_rule_estimated"`；`record_quote` 在 `_STATE_LOCK` 内先 `INSERT OR IGNORE INTO snaps`，撞键（`rowcount == 0`）立即返回 `False` 且不更新内存 `_LAST_VOL`/`_LAST_PRICE` 游标，写入 `bars.ts` 固定为按 1 分钟（UTC+8 对齐）聚合的桶起点；`BUCKET_MS` 键集为 `1m/2m/3m/5m/10m/15m/20m/30m/1h/2h/3h/4h/1d/D/W/1w`（共 16 个周期，`W` 与 `1w` 均为 `604_800_000` ms），完整覆盖 `cntqsdk` `symbol_map.INTERVAL_SECONDS` 全部 12 个周期（`1m,2m,3m,5m,10m,15m,20m,30m,1h,2h,D,W`），不在表内周期仍由 `_bucket_ms` 抛 `ValueError`；`bucket_start_ms(ts_ms, interval)` 统一计算桶起点：当 `interval` 为 `"W"` 或 `"1w"` 时按北京时区周一 00:00（即 UTC 周日 16:00）对齐，`WEEK_ANCHOR_MS = 4 * 86_400_000 - SH_OFFSET_MS = 316_800_000`（1970-01-05 周一 00:00 CST），公式为 `((int(ts_ms) - WEEK_ANCHOR_MS) // step) * step + WEEK_ANCHOR_MS`；其余周期按 `(int(ts_ms) + SH_OFFSET_MS) // step * step - SH_OFFSET_MS` 对齐 UTC+8；`read_buckets` 的 `first_bucket` 与行桶键 `bt` 均经 `bucket_start_ms` 推导（周桶内已累积的 1m 估算样本按 `(buy, sell)` 累加求和，`buy+sell` 守恒），无样本的桶不写入返回 dict（不补零）；`BrokerData.get_history` 中 tqsdk K 线原始 `item["datetime"]` 为纳秒，`out["timestamp"]` 取 `(df["datetime"] // 10**9)` 转为秒级 Unix 时间戳，映射估算桶时以 `delta_est.bucket_start_ms(int(ts) * 1000, interval)` 将秒转毫秒并推导桶起点与 `read_buckets` 同键查询，不再用 `except ValueError: buckets = None` 吞错（不在 `BUCKET_MS` 的周期仅由上游入口校验，`get_history` 已先用 `interval not in INTERVAL_SECONDS` 拦截）；有样本桶 `delta = buy - sell`、`delta_source = "quote_rule_estimated"`，无样本 `delta = None`、`delta_source = None`；K 线与行情字段经 `_oi_float` 转换缺值给 `None`（未就绪快照超 5 秒仍无 `last_price` 抛 `TqTimeoutError`），`_fetch` 在超时时复查 `_is_ready` 且结束在 `finally` 退订 `set_chart` | 定制（自建数据源插件） | 上游 `tqsdk` 不提供全市场主动买卖 delta，价差法在独立 WAL 真实累积并支持含周线在内的全部原生周期读取，不伪造更早历史、不补零冒充成功 |
| `cntqsdk/api/tq_session.py` `Session` 与 `cntqsdk/api/order_api.py` `close_all_positions` | `Session` 类提供 `__init__(self, api, mode)` 与 `call(self, fn, *args, **kwargs)`（以实例 `threading.RLock` 串行化 API 访问并刷新 `last_used`），无其它冗余方法；模块级公开接口为 `watch`、`unwatch`、`active_token`、`get_session`、`require_session`、`open_session`、`close_session`、`import_tqsdk`；`watch`/`unwatch`/`_sample_loop` 通过 `_WATCHED_LOCK` 保护订阅表并按 `_WATCH_TTL=60.0` 秒过期淘汰，`unwatch` 主动移除订阅；`_resume` 在 `_RESUME_LOCK` 内校验 DB 中存在未撤销且解密后等于该 `auth_token` 的记录，并在 `_SESSION_CREDS` 已绑定凭据指纹 `_cred_fp` 时校验凭据一致后才恢复会话；`close_all_positions` 按 SHFE/INE 今昨仓拆分，计算保护限价 `_leg_protect_price` 后统一调 `place_order_api`，随后按订单对象状态（`is_error`、`status == "FINISHED"` 且 `volume_left == 0`）确认结果，超时/拒单分别返回 504/502 | 定制（自建数据源插件） | 账号密码独立登录（默认 `TqKq` 快期模拟，可选 `TqAccount`），不依赖掘金终端；平仓、会话恢复与订阅生命周期安全可控 |
| `cnhistory/api/data.py` 与 `cnquotes/api/data.py` `BrokerData.get_history` | `cnhistory` 的 `get_history` 先按 `_covers_window` 检查本地 1m 缓存是否覆盖已收盘窗口，未覆盖时拉取 `get_cached_history` 并与本地 1m 数据按 `timestamp` 去重合并，合并后仍不覆盖已收盘窗口则抛 `ValueError`（不以非空部分缓存冒充完整区间）；`cnquotes` 走 `get_cached_history` 并按请求区间裁剪返回，两者共用东财→腾讯（期货新浪）上游回退链 | 定制（自建数据源插件） | 缓存隔离（`cnhistory_klines.db` / `cnquotes_klines.db`）与多源回退保证历史区间完整性与数据真实性 |
| `_shared/cn_common.py`（唯一共享模块，`DEFAULT_DB_NAME = "cnhistory_klines.db"`） | `get_cached_history` 通过区间覆盖表 `_is_covered` 与 `_merge_ranges` 判断 `[start_ts, end_ts]` 覆盖区间并合并相邻覆盖段；右端未覆盖或临近最新 bar（`end_ts >= now - bar_sec`）时调 `fetch_klines_upstream` 拉取并按实际返回 bar 的首尾时间戳更新区间右端（`min(end_ts, 最后一根 bar 时间戳 + bar_sec - 1)`），不虚标未返回数据的右端；复合周期由基础周期聚合生成，`oi` 缺失写 `None` 并保持 object 列 | 转换/定制承接必需 | 避免缓存右端虚标导致新鲜尾部不刷新，保证本地缓存区间与上游实际返回区间一致 |
| `_shared/http_feed.py`（`cached_history` / `align_oi` / `merge_oi` / `contract_row` / `depth_from_quote` / `make_order_api`） | `cached_history` 用 `feed_ranges` 区间覆盖表 `_covered` 判定完整覆盖且非临近尾部才直接返回缓存，否则拉取上游并以 `ON CONFLICT ... DO UPDATE` 更新（`oi` 用 `COALESCE` 保留已有非空值）并按实际返回区间 `_merge_feed_ranges`；`align_oi` 默认容差 `300` 秒且 `merge_oi` 仅接受该容差内的 OI 快照，否则保留行内已有 `oi` 或 `None`；`contract_row` 对非永续行 `token` 默认取 `brsymbol` 不跨交易所混淆，`contract_store` 按 `(symbol, exchange, brexchange)` 三元组去重与更新；`depth_from_quote` 只收价格 `> 0` 的真实盘口档位，买卖盘均无有效档位时抛 `ValueError` 不伪造档位 | 转换/定制承接必需 | 缓存区间合并与来源隔离防止跨品种/跨来源覆盖，盘口与持仓量对齐遵守不伪造原则 |
| `_shared/order_data.py` 与 `cngm/mapping/order_data.py` | `cngm/mapping/order_data.py` 直接从 `broker._shared.order_data` 导入并复用 `map_portfolio_data`、`map_trade_data`、`transform_order_data`、`transform_positions_data`、`transform_holdings_data`、`transform_tradebook_data` 与统计函数，本地无函数定义、纯 `from broker._shared.order_data import ...` 导入全部 10 个映射与统计函数（`map_order_data`、`calculate_order_statistics`、`transform_order_data`、`map_position_data`、`transform_positions_data`、`map_portfolio_data`、`calculate_portfolio_statistics`、`transform_holdings_data`、`map_trade_data`、`transform_tradebook_data`）；`_shared/order_data.py` 内部定义 `_rows(payload)` 统一兼容 dict 响应（`status == "error"` 返回空列表，否则取 `payload.get("data", [])`）与 list 入参并仅保留 `dict` 元素，`map_order_data` 与 `map_position_data` 均直接返回 `_rows(...)`；`map_product_type` 与 `reverse_map_product_type` 在 `cngm`、`cntqsdk` 各自的 `mapping/transform_data.py` 中定义并被上游产品类型映射链正常引用 | 转换承接必需 | 复用共享映射消除重复实现，映射函数保持上游 mapping 调用契约可用 |
| `_shared/contract_store.py` `upsert_contracts(rows, prune_crypto=False, brexchange=None, fallback=False)` 与 `sync_crypto_perp_contracts` | 以 `_row_key`（`symbol`、`exchange`、`brexchange` 三元组）去重并按同三元组匹配更新 `SymToken`（继承旧行时兼容 `brexchange` 为空的旧 CRYPTO 记录），非永续行 `token` 默认取 `token or brsymbol or symbol`，永续行 `token` 取带交易所命名空间前缀的 `f"{brexchange}:{token or brsymbol or symbol}"`；prune 仅删除 `exchange == "CRYPTO"` 且 `instrumenttype == "PERPFUT"`、归属 `prune_owner`（显式 `brexchange` 或单一来源 `brexchange`）且不在本次合约集内的行；入库后调 `database.token_db.clear_cache()`；`sync_crypto_perp_contracts(fetch_json, brexchange="BINANCE", prune_crypto=True)` 合约表回退：先经调用方 `fetch_json` 请求 `https://fapi.binance.com/fapi/v1/exchangeInfo` 拉 Binance 永续合约，失败或无有效行时依次回退 `https://api.bybit.com/v5/market/instruments-info`（游标分页，`brexchange="BYBIT"`）与 `https://www.okx.com/api/v5/public/instruments?instType=SWAP`（`lotSz*ctVal` 折算 `lotsize`，`ctVal` 传 `contract_value`，回退行 `token` 传真实 `instId`，`brexchange="OKX"`）；因 `token_db_enhanced` 缓存索引 `by_symbol_exchange` 仅以 `(symbol, exchange)` 为键（不含 `brexchange`），回退源写入时强制 `prune_crypto=False` 保护存量合约不被清理，且按 `(symbol, exchange)` 去重只补缺不覆盖：表中同 `(symbol, exchange)` 已存在主源或其它 `brexchange` 归属行时跳过该回退行不写入；主源正常入库时写入主源 `brexchange` 行，并清理同表 `exchange="CRYPTO"` 下本次已覆盖 `(symbol, exchange)` 的陈旧 `BYBIT`/`OKX` 回退残留行，保证 `by_symbol_exchange` 每个 `(symbol, exchange)` 键只对应唯一且归属确定的行；全部来源失败抛 `RuntimeError` | 转换承接必需 | 避免跨数据源/交易所同 symbol 合约互相覆盖或误删，保持原生 `token_db` 缓存同步失效 |
| 合约下载 `master_contract_download`（各源 `database/master_contract_db.py`）与 `contract_store.contract_row` | 国内期货品种→交易所映射统一来自 `_shared/cn_common.py` `FUT_PRODUCT_EXCHANGE`，合约乘数取 `fetch_fut_product_multipliers` 或上游 `volume_multiple`/合约信息字段，到期日取 `fetch_fut_expiry_map`/`expiry_date` 真实值；`contract_row` 仅对 CRYPTO 永续行在入参缺失时给 `cv_val=1.0` 等存储默认值，非永续行 `contract_value` 与 `strike` 缺失保持 `None`，不伪造期货到期日或乘数 | 转换/定制承接必需 | 入库字段来源于真实合约资料，统一对接上游 `token_db` 主合约表 |
| 3 加密源（`binance`/`okx`/`bybit`）`api/data.py` | 1m 历史与最新 K 线、OI 历史与快照分源采集落本地 SQLite（统一 `CRYPTO_EXCHANGE = "CRYPTO"` 标签，`store.open_db` 内 `_migrate_legacy_crypto_exchange` 自动迁移旧 `"BINANCE"` 标签）；`binance` 插件经 `_shared/binance_um.py` 的 `fapi_get`（默认 `allow_fallback=True`）拉 K 线/盘口/24h 行情并经 `fetch_oi_history`（默认 `allow_fallback=True`）拉 `binance` 插件自身查询用 OI（该回退结果供外部展示/缓存，不写 1m 历史库 `open_interest` 列）；`OI_PERIOD_MAP`/`OI_PERIODS` 覆盖 `1m/3m/5m/15m/30m/1h/2h/4h/6h/12h/D/W/M`（`W`/`M` 映射 `1d`）并按周期秒数容差 `merge_oi` 对齐；`binance` 与 `bybit` `fetch_bars` 只保留已收盘 bar（`close_time < now_ms` 或 `t + bar_ms <= now_ms`）；`insert_bars` 冲突更新以 `COALESCE` 保护已有 `taker_buy_volume` 与 `open_interest` 非空值，`backfill_1m_range` 按本地缺口段分段回填 | 定制（自建数据源插件） | 分源采集真实行情与持仓量，缺值用 `COALESCE` 保护不被空值覆盖，避免未收盘 bar 与 exchange 标签分裂 |
| `_shared/binance_um.py`（`fapi_get`、`_fapi_fallback`、`fetch_oi_history`、`_http`） | 已删除模块级 `requests.Session`，统一经 `_http()` 调用 `utils.httpx_client.get_httpx_client()` 全局共享同步 `httpx.Client`（`trust_env=True`，调用方不 `.close()`，`_zip_day` 归档下载亦走该 client）。`FAPI_BASES = ("https://fapi.binance.com",)` 仅含官方主域名；归档 `ARCHIVE_UM_MIRRORS` 保留 `https://data.binance.vision/data/futures/um` 与官方 S3 镜像 `https://s3.ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um`。`fapi_get(path, params=None, timeout=10, allow_fallback=True)` 仅在连接异常/超时或 HTTP 401/403/429/451/5xx 源故障（`_is_source_outage`）时视为源不可用，普通参数类 4xx 直接抛错；`allow_fallback=True`（默认）且 `path` 在回退白名单内时走 `_fapi_fallback`：`/fapi/v1/klines`→Bybit `/v5/market/kline`（行内 `r[9]` 主动买量未知置 `None` 不伪造、来源字符串 `"bybit"` 置于 `r[12]`），`/fapi/v1/openInterest`→Bybit `/v5/market/open-interest` 再备 OKX `/api/v5/public/open-interest`（返回 dict 附 `data_source` 标明 `"bybit"`/`"okx"`），`/fapi/v1/ticker/24hr`→Bybit `/v5/market/tickers`（附 `"data_source": "bybit"`），`/fapi/v1/depth`→Bybit `/v5/market/orderbook`（附 `"data_source": "bybit"`）；`allow_fallback=False` 或路径不在上述 4 项白名单时主源不可用直接抛 `RuntimeError`（备源亦失败时抛 `RuntimeError`）；Bybit host 按 `BYBIT_BASES` 依次尝试 `https://api.bybit.com`、`https://api.bytick.com`。`fetch_oi_history(symbol, start_ms, end_ms, period="5m", allow_fallback=True)` 周期经 `OI_PERIOD_MAP` 转换，非支持周期记 warning 落 `5m`；Binance REST `/futures/data/openInterestHist`（内部调 `fapi_get` 但该路径不在回退白名单，主源故障抛 `RuntimeError` 后由本函数捕获并记 warning 转归档）与官方 metrics 归档同属 Binance 源可合并；当 Binance 源不可用/不完整（`binance_archive_ok` 为 False 且数据不全或 `out` 为空且 `rest_ok` 为 False）时：`allow_fallback=False` 直接抛 `RuntimeError`，不返回备源历史；`allow_fallback=True`（默认）才经 `_fallback_oi_history` **整段窗口一次性切单一备源 OI**（Bybit `/v5/market/open-interest` 优先，OKX `/api/v5/rubik/stat/contracts/open-interest-history` 备），返回 `{ts_ms: oi_float}` 结构不变，不与部分 Binance OI 拼接、不跨源差分、不补零。上述跨源回退特指 Binance UM 共享取数层 `binance_um.py`（及合约表 `sync_crypto_perp_contracts`）在 Binance 源故障时的备源承接；独立 `okx`/`bybit` 插件自身取数域名仍固定（`https://www.okx.com`、`https://api.bybit.com`），不做无差别互切 | 定制（加密取数与备源承接） | Binance 源故障时以 Bybit/OKX 公共端点承接公开行情与 OI，缺主动买量与 OI 不伪造、不跨源拼接差分、不补零 |
| `cnhistory/hist1m/store.py`（`default_dir()`）与 `sync_1m.py`（`archive_agg_trades` / `archive_agg_trades_range` / `backfill_1m_range`） | `default_dir()` 三级解析：`OPENALGO_1M_DIR` → sqlite `DATABASE_URL` 父目录下 `history_1m` → `<MiniApp根>/data/history_1m/`；`sync_crypto_once` 后台周期任务对核心与已入库 symbol 拉取 1m K 线、同步 OI 并调 `archive_agg_trades` 增量归档 `aggTrades`（游标 `agg_cursor:<sym>` 落库，REST `/fapi/v1/aggTrades` 失败回退官方日 zip 归档）；`archive_agg_trades_range` 按日分段归档指定区间并记录区间游标；全程受 `disk_ok` 磁盘安全空间闸保护（`OPENALGO_MIN_FREE_GB` 默认 20 GB）；`fetch_klines` 月 zip 单源失败仅记录告警并切换镜像或推进下一月，不中断跨月回填；`aggTrades` 不加入 `SUPPORTED_INTERVALS`（K 线周期），通过 `/api/v1/history` 的 `data_type="aggTrades"` 参数对外提供。1m 本地库 OI 严格同源：`sync_1m.py` 内包装函数 `fetch_oi_history(symbol, start_ms, end_ms, period="5m")` 固定以 `allow_fallback=False` 调用 `binance_um.fetch_oi_history`（本源不可用抛 `RuntimeError`，由 `_sync_oi` / `backfill_1m_range` 外层捕获记 warning，桶 OI 留 `NULL` 或保留已有同源值）；`_sync_oi`（增量游标段与 `open_interest IS NULL` 段均走该包装函数，随后调 `_fill_oi_for_range`）与 `backfill_1m_range` 的实时 OI 快照固定调 `_fapi_get("/fapi/v1/openInterest", ..., allow_fallback=False)` 并校验 `snap.get("openInterest") is not None` 且 `snap.get("data_source") in (None, "binance")` 后才经 `_apply_oi` 写入当前分钟桶 `(now_ms // 60_000) * 60_000`（不写过去已收盘桶），绝不把 Bybit/OKX OI 写进本地 K 线 `open_interest` 列；`_fill_oi_for_range(conn, symbol, start_ms, end_ms, oi_map)` 用 `bisect_right` 在 300 秒容差内匹配桶并以不带 `open_interest IS NULL` 条件的 `UPDATE bars SET open_interest=? WHERE symbol=? AND exchange=? AND ts=?` 覆盖更新匹配桶（可纠回历史异源污染桶），`_apply_oi` 仍只填 `open_interest IS NULL` 的桶；`store.py` `insert_bars` 保持 `open_interest=COALESCE(excluded.open_interest, bars.open_interest)`（非空新值优先、NULL 保留旧值）。外部展示用报价与 K 线（如 `brokers/binance/api/data.py` `fetch_quote`/`fetch_bars` 经 `_um_get`/`fapi_get` 默认 `allow_fallback=True`）在源故障时可回退 Bybit/OKX 并附 `data_source` 标注（K 线回退行不含 OI），与 1m 本地历史库 OI 写库链隔离 | 定制（加密数据底座） | 1m 历史库 OI 同源连续不跨源混写、外部展示报价可用备源且带标注，逐笔与 K 线真实落库并受磁盘安全闸保护 |
| `cnhistory/hist1m/read.py` `get_agg_trades(symbol, start_ms, end_ms, root=None)` 与 `query_agg_trades(symbol, start_ms=None, end_ms=None, root=None, limit=None)` | `query_agg_trades` 读取本地 `agg_trades` 归档表（按 `trade_id` 升序）并返回标准 OHLCV 兼容 DataFrame（附 `trade_id`/`price`/`qty`/`is_buyer_maker`/`side` 列，`oi=None`），无归档时返回带列空 DataFrame；`get_agg_trades` 先调 `sync_1m.archive_agg_trades_range` 按需归档目标区间（守 `disk_ok` 磁盘闸）再调 `query_agg_trades` 读取。HTTP 消费入口为 `POST /api/v1/history` 传 `data_type="aggTrades"`（由 `services/history_service.py` 直接调 `get_agg_trades`）；本地 Python 侧可直接调 `get_agg_trades` 或 `query_agg_trades`（`cnhistory/api/data.py` 中的冗余转发函数已删除，无 0 调用包装层） | 定制（加密数据底座） | 为接口调用方、自定义指标与本地分析提供真实逐笔聚合成交读取链路，不改动原生 `SUPPORTED_INTERVALS` |

#### 7.2.3 环境安装、环境变量、启动器与进程脚本

| 文件与函数/符号 | 机制与原生契约依据 | 定类/性质 | 作用与必要性 |
|:--|:--|:--|:--|
| `scripts/openalgo-payload.mjs` `installOpenAlgoDependencies` | 于上游源码根 `source` 用 `uv python install 3.12 --install-dir <root>/python --no-bin` 安装独立 CPython，找到 `<root>/python/cpython-*` 目录并以其中 `python.exe` 为 `pyExe`；在 `<root>` 临时写 `uv-overrides.txt`（`protobuf==6.33.5`、`cachetools==7.1.7`、`setuptools==84.1.0`，与上游版本 pin 一致）后于 `source` 执行 `uv pip install --python <pyExe> --break-system-packages --overrides <overridesPath> . tqsdk==3.10.6 gm==3.0.185`（`finally` 删除 `uv-overrides.txt`）；随后删除 pythonDir 顶层符号链接并将 `<cpython-home>` 下全部条目 `renameSync` 平移到 `<root>/python/`（得到 `python/python.exe`、`python312.dll`、`Lib/site-packages` 等），执行 `stripPythonCaches` 并清理 `Lib` 下 `test`/`idlelib`/`turtledemo`/`ensurepip`，写 `python-path.txt` | 转换承接必需 | 将上游项目、`tqsdk` 与 `gm` 一次解析装入同一最终 `python/python.exe` 环境；overrides 仅消解 PyPI `gm==3.0.185` 对 `protobuf<4` 等旧硬钉与上游 pin 的解析冲突，无 `--target` 拼装与多目录 `sys.path` 注入 |
| `scripts/openalgo-payload.mjs` `buildOpenAlgoRuntime` | 将 `source` 复制为 `app/`（filter 排除 `.git`/`.github`/`.venv`/`node_modules`/`__pycache__`/`.env` 与符号链接，不影响已就位的同级 `python/`），写 `.env`、许可文件与 `OPENALGO_LICENSE.txt`，拷入种子 `brokers/` 到 `app/broker/`，执行 `patchOpenAlgoNativeDataRoutes(app)`，构建前端并调用 `buildOpenAlgoMiniAppBundle`，向 `frontend/dist/index.html` 注入右下角 `agplTag`（「完整源码 (AGPL-3.0)」「许可 (License)」指向 `https://github.com/1688mengdie/openlvpa`），最后 `landMiniAppDocs` | 转换承接必需 | 原生只构建一次后端运行时与前端产物，并按 MiniApp 加载契约产出打包后的前端与合规声明 |
| `scripts/openalgo-payload.mjs` `mergeEnvText` | 把 7 个自建源并入 `.env` `VALID_BROKERS`；剔除 `.sample.env` 的 `FLASK_PORT`/`REDIRECT_URL` 占位行；4 个 `BROKER_API_KEY`/`BROKER_API_SECRET`/`BROKER_API_KEY_MARKET`/`BROKER_API_SECRET_MARKET` 中 `YOUR_BROKER_` 前缀占位值置为 `''` | 最小硬编码冲突定制 | 上游 `.sample.env` 硬编码了 `REDIRECT_URL` 与示例 `FLASK_PORT` 以及 `VALID_BROKERS` 白名单，占位值会导致端口/回调错误与白名单拦截 |
| `crates/seams/edge/assets/openalgo/openalgo_start.py` `align_host_env(port)`、`launch()`、`run_child(port)`、`run_mcp` | `align_host_env` 通过写同目录临时文件后 `os.replace` 原子写回 `app/.env`；对 `HOST_SERVER` 为空、`null`/`none` 字面量（含 `'http://null'` 等 hostname 为 `null`/`none` 的 URL）、非法 scheme（非 `http`/`https`）、URL 解析异常、空 hostname 或含空白字符的 hostname 统一归一化为 `http://127.0.0.1:<port>`；合法值保留 scheme、hostname（IPv6 补方括号，非 loopback 自定义域名/IP 保留 hostname）与路径并将端口修正为真实 `port`，同时写回 `app/.env` 与 `os.environ["HOST_SERVER"]`；`REDIRECT_URL` 若为空、含 `<` 占位、host 为 loopback 或端口不等于 `port` 则删除，端口匹配的非 loopback `REDIRECT_URL` 保留。`launch()` 在 `running_backend()`（经 `runtime_owns_port` 核对 `status == "ready"`、`supervisor_pid`/`child_pid` 镜像为本释放目录 `python.exe`、TCP 监听表端口归属含 `child_pid` 且 `healthy(port)` 通过）复用分支、`status == "starting"` 且 `pid_image_matches` 存活分支与选新端口启动分支均先调 `align_host_env`，`run_child` 在 `ensure_keys()` 后亦调一次（`run_mcp` 不调用 `align_host_env`，只设本进程 `os.environ["HOST_SERVER"]`，不改写 `.env`） | 最小硬编码冲突定制 | 上游 `get_host_config()` 每次直接读 `os.environ["HOST_SERVER"]` 供 `TradingView.tsx` 拼 webhook 地址，`load_dotenv(override=True)` 亦以 `.env` 覆盖环境；须在所有启动与复用出口消除 `null`/非法 host 与端口残留，同时不破坏用户可达域名配置 |
| `openalgo_start.py` `run_child(port)` 与 `ensure_keys()` | `ensure_keys()` 保证 `API_KEY_PEPPER`、`FERNET_SALT` 等本地密钥稳定存在（供 token/数据库加解密）；`run_child` 设置 `FLASK_PORT`，以 `runpy.run_path` 加载上游 `app.py`，等待 `flask_app.db_ready.wait()` 后启动 `broker.cnhistory.hist1m.sync_1m.start_background()`，并以 `sio.run(flask_app, host=os.getenv("FLASK_HOST_IP","127.0.0.1"), port=port, use_reloader=False, ...)` 直接监听该 `port` | 符合原生（继承） | 完全使用上游 Flask-SocketIO 原生启动入口与数据库初始化事件，无中间反向代理端口 |
| `openalgo_start.py` `run_mcp`（`--mcp <mcpserver_path>` 参数分支） | 读释放根 `openalgo-runtime.json` 的 `port`，复用 `healthy(port)`（`probe(port)`：HTTP 状态码 200 或 503 且 JSON `serviceId == "openalgo"` 即在线；上游 `blueprints/health.py` `simple_health()` 在业务健康 `warn` 返回 200、`fail` 返回 503 且 body 均带 `serviceId`，503 不判离线；`supervise` 60s 就绪窗口同样用 `healthy(port)` 故业务 503 不触发超时 `TerminateJobObject`）校验端口存活；随后在 `redirect_stdout` 重定向下执行 `chdir(app_dir)`、`ensure_keys()` 并设置本进程 `os.environ["HOST_SERVER"] = f"http://127.0.0.1:{port}"`（不写 `app/.env`）保证 stdout 零字节污染；从 `database.auth_db` 导入 `ApiKeys, decrypt_token, db_session` 按 `ApiKeys.id` 取首行解密 `api_key_encrypted`（`finally: db_session.remove()`）；设 `sys.argv = [mcpserver_path, api_key, f"http://127.0.0.1:{port}"]` 后同进程 `runpy.run_path(mcpserver_path, run_name="__main__")` 执行原生 `mcpserver.py`（PID 不变） | 转换承接必需 | 原生 `mcpserver.py` 要求 `argv[1]`/`argv[2]`；动态解析当前端口与 DB 平台 key 并以同进程 `runpy` 启动，避免固化密钥、旧端口误连或额外子进程层级 |
| `openalgo_start.py` `run_mcp` 三处 stderr 报错与退出码 1 | ①脚本不存在：「OpenAlgo MCP 服务脚本不存在，请检查 MCP 配置路径。…」；②后端未上线或端口文件缺失：「OpenAlgo 后端未在运行时记录端口上线，请先打开 OpenAlgo MiniApp 待后端启动后再重连 MCP。…」；③无可用 key/解密失败：「未找到可用的 OpenAlgo 用户 API Key，请先完成 /setup 建号并在 /apikey 获取 API Key 后再重连 MCP。…」；均中英双语写 stderr、flush 后返回退出码 1 由进程退出 | 转换承接必需 | 宿主 OpenBitFun `src/crates/services/services-integrations/src/mcp/server/process.rs` 的 `stderr_tail` 收集 stderr 尾部 2048 字节并拼入 `MCPServerStatus::Failed` 的 `status_message`，用户在原生 MCP 设置页可直接看到原因 |
| `crates/seams/edge/assets/openalgo/openalgo_stop.py` `image_matches` 与退出清理 | 固定互斥名为 `base_job_name + ".StartupMutex"`；独立入口先持该锁（最多等 15s，超时退出码 1 不强杀）再 `stop()` 返回布尔结果（`--under-mutex` 直接执行供持锁的 `launch()` 调用）。`stop()` 先读 runtime 原文 `before` 与解析出的 `info`，取合法 `info["job_name"]`（`Local\OpenLVPA.OpenAlgo.` 前缀，缺失回退 `base_job_name`）先 `OpenJobObjectW` + `TerminateJobObject` 杀 Job 内 child，再用 `OpenProcess(0x101000, ...)`（`SYNCHRONIZE | QUERY_LIMITED_INFORMATION`）收集镜像经 `image_matches` 核对的 `supervisor_pid`/`child_pid` 句柄，一次 `WaitForMultipleObjects(n, handles, False, 8000)` 配合 `GetExitCodeProcess`（退出码 `259` 为仍存活）确认退出，让 supervisor 因 child 退出自然走完 `finally`；仅对 8s 后仍存活的 `image_matches` 进程以 `OpenProcess(0x0001)` `TerminateProcess` 兜底并再等 2000ms。最后仅当 runtime 内容未变或不存在才 unlink。宿主 `miniapp_worker_stop` 与 worker 池回收（3 分钟空闲、LRU、revision 替换）只终止 JS worker 不停后端；后端随 `OPENLVPA_HOST_PID` 宿主退出自动 `TerminateJobObject` 回收，手动停止直接运行 `openalgo_stop.py`（`worker.js` 不导出 `stopBackend`；标签页未关时 `Host` 会按自启定标重新拉起，需彻底停止先关标签页） | 符合原生（继承） | 保护正在运行的 MCP 子进程、其他 Python 任务与池化 worker 存续期间共用的后端不被误杀；多代 Job 隔离避免旧 supervisor `finally` 杀新后端 |

#### 7.2.4 MiniApp 桥接、多语与 OpenBitFun 侧集成

| 文件与函数/符号 | 机制与原生契约依据 | 定类/性质 | 作用与必要性 |
|:--|:--|:--|:--|
| `scripts/openalgo-miniapp.mjs` `openAlgoRouterPlugin` 与 `locationRewrites`、`navBridgeCode` | 将 `App.tsx` 包为 `<MemoryRouter><OpenAlgoNavBridge /></MemoryRouter>`；`locationRewrites` 把多处内部 `window.location.href` 改为 `__openalgoNavigate`，其中 `BrokerSelect.tsx` 的 `window.location.href = started.url` 改为 `globalThis.__openalgoBrokerLoginUrl(started.url)`；`navBridgeCode` 中 `OpenAlgoNavBridge` 绑定 `globalThis.__openalgoBrokerLoginUrl = (u) => globalThis.__openalgoOpenBrokerLogin?.(u, nav)`，`__openalgoNavigate` 对 `/auth/`、OAuth 发起与回调路径转交 `__openalgoBrokerLoginUrl` | 转换承接必需 | `srcdoc` MiniApp 无独立服务端路由地址栏，内部导航须走 MemoryRouter；登录跳转须先经页面桥判断同容器/外部 OAuth 类型 |
| `scripts/openalgo-miniapp.mjs` 词表内联构建、`miniappI18nPlugin(frontendDir, i18nDataPath, onFileTransform)` 的 `resolveId`/`load` 与 `scripts/openalgo-miniapp-entry.tsx` `t` | 构建脚本读取种子 `crates/seams/edge/assets/openalgo/locales.json`（14,426 个 key，值含 `en-US`/`zh-CN`/`zh-TW`），在构建目录生成临时模块 `.miniapp-locales-data.ts`（`export default <词表对象>`），由 `entry.tsx` 顶部 `import ROWS from './.miniapp-locales-data'` 与虚拟模块加载器静态导入内联进单文件 `ui.js`，构建结束在 `finally` 删除临时文件；`miniappI18nPlugin` 返回 Vite 插件（`name: 'openalgo-display-i18n'`，`enforce: 'pre'`），常量 `I18N_VIRTUAL_ID = 'virtual:openalgo-i18n'`、`I18N_RESOLVED_ID = '\0openalgo-i18n'`：`resolveId(source)` 将二者解析到 `I18N_RESOLVED_ID`；`load(id)` 输出 3 个导出：`LocaleContext = createContext(globalThis.app?.locale || '')`、`t = (key, values) => { ... }`（`ROWS[key]` 为空时直接返回 `String(key)`，否则先取 `globalThis.app.t ? globalThis.app.t(ROWS[key], key) : (ROWS[key]?.['en-US'] ?? key)`，若传入 `values` 数组则用单次正则 `out.replace(/\{(\d+)\}/g, (m, d) => { const i = Number(d); return i < values.length ? String(values[i]) : m; })` 一次性把 `{0}`、`{1}`… 替换为对应下标值，values 元素内含 `{1}` 不会被二次替换，越界占位保留原样，未传 `values` 不替换，`{{...}}` 不含 `{数字}` 模式不受影响）与 `useT = () => { useContext(LocaleContext); return t; }`；`entry.tsx` 壳层 `t(key: string, values?: Array<string | number>): string` 行为一致（`window.app.t` 回退后用同一单次正则替换 `{0}` 占位，同样对缺失 `ROWS[key]` 做 `String(key)` 回退；壳层另挂 `globalThis.__openalgoT = t` 供非组件模块与 class 兜底经 `locationRewrites` 调用）。唯一语言源与查词桥为宿主原生 `window.app.locale` / `window.app.t(table, fallback)` / `window.app.onLocaleChange(fn)`，运行期无 DOM 遍历替换、无自维护 locale 订阅表 | 转换承接必需（复用宿主原生多语桥） | 词表单份内联，壳层与业务转换展示位统一交宿主原生 `app.t` 查词并按需插值，不自建多语状态源或 DOM 替换器 |
| `scripts/openalgo-miniapp.mjs` `miniappI18nPlugin` 的 `transform(code, id)`、`loadFrontendParser(frontend)`、`displayI18nReplacements(code, ROWS, parser, isTSX = true, filePath = '')`（含 `makeKeyNormalizer`、`isComponentFunction`、`I18N_DISPLAY_ATTRS`、`I18N_OBJECT_LABEL_KEYS`、`I18N_BUSINESS_TEXT`） | `transform` 仅处理解析后路径位于 `<frontend>/src/` 下、以 `.ts` 或 `.tsx` 结尾且不以 `.test`/`.spec`/`.bench` 结尾的文件；`loadFrontendParser` 用 `createRequire(join(frontend, 'package.json'))` 解析上游前端依赖树中已有的 `@babel/parser`（上游 `package-lock.json` 已声明，无需额外安装依赖），以 `{ sourceType: 'module', plugins: ['jsx', 'typescript'], errorRecovery: false }` 解析 AST，收集不重叠源码区间后按 `start`/`end` 降序 splice 原码（不重印 AST）。`isTSX` 为真（`.tsx`）时允许 JSX 转换与组件 hook 注入；`.ts` 文件仅做对象展示字段 getter 与 `toast`/`alert` 首参普通 `t` 转换，绝不注入 React hook。转换点：①函数组件归属内（`ownerComponent(nextStack)` 非空且不在类体内）的 JSX 子文本 `JSXText`；②JSX 展示属性按属性名集合 `I18N_DISPLAY_ATTRS`（`label`/`title`/`aria-label`/`placeholder`/`description`/`hint`/`note`/`meta`/`caption`/`heading`/`alt`/`text`/`noun`/`footnote`/`sub`）匹配，不设标签白名单；③函数组件归属内的 JSX 子节点 `JSXExpressionContainer` 与展示属性表达式容器内直接出现的字符串字面量、可拼 `{0}` 模板的模板字面量、三元分支与 `||`/`??`/`&&` 右侧展示值（`ownerComponent` 为 null 的非组件归属 JSX——如模块顶层常量里的 JSX——`JSXText`、`JSXExpressionContainer` 与 JSX 展示属性一律不转换，保留上游原文不注入普通 `t`）；④对象展示字段限 `I18N_OBJECT_LABEL_KEYS`（10 键）或满足条件的 `description`（同对象有非计算 `label` 属性、不含 `params`/`properties`/`schema`/`name` 兄弟键、且 `filePath` 不在 `/src/lib/agent/` 或 `/src/components/agent/viz/` 下；JSX 属性 `I18N_DISPLAY_ATTRS` 仍含 `description`；非计算键且值未被同文件 `===`/`!==`/`==`/`!=` 字符串比较使用）改写为 `get key() { return ...; }`，读取接口与可枚举性不变、模块级对象与 `useMemo` 也能随重渲染取新语言；⑤`toast.success`/`error`/`info`/`warning`、`alert`、`window.alert` 首个 `StringLiteral` 实参（用模块级普通 `t`）。组件内 JSX 展示位统一用 `t as __oaT`（组件内 `useT` 返回值）；对象展示字段 getter 与 toast/`alert`（包括模块顶层作用域中的 getter 与 `toast` 调用，因读取/触发时才执行）用 `t as __oaPlainT` 普通 `t`；含组件内 JSX 转换的函数组件由 `ownerComponent`/`isComponentFunction` 识别（大写函数声明、大写变量函数/箭头、`memo`/`forwardRef` 包裹、默认导出函数），仅在函数体块顶或隐式返回箭头包装块 `{ const __oaT = __oaUseT(); return (...); }` 注入一次 hook，`ClassBody`/`ClassMethod`/`ObjectMethod`/`ClassProperty` 不注入也不转换类内 JSX。模板字符串按 quasis 拼 `{0}`、`{1}` 候选 key 命中 `ROWS` 后转为 `t(key, [args])`（`makeKeyNormalizer` 过滤长度 2–300、URL/路径/扩展名/纯小写标识符/kebab/snake/`{{` 文本及 `I18N_BUSINESS_TEXT`）。保护边界：无显式 `value` 属性的 `<option>` 跳过；`value`/`status`/`type`/`side`/`product`/`action`/`priceType`/`orderType` 等非展示属性不改；比较两侧、`ConditionalExpression.test`、`SwitchCase.test`、`TSLiteralType`、函数调用参数、逻辑左值、二元拼接、`I18N_BUSINESS_TEXT`（`BUY`/`SELL`/`LIMIT`/`MARKET`/`NRML` 等）不改。语境消歧（`allowedByContext`，只按 AST 兄弟字段/同组 `value` 语义判断，不写文件路径黑名单）：①`Open`：对象 `label` 或 JSX `label` 属性仅当满足精确 OHLC 兄弟语义时翻译——同对象/元素的兄弟 `value` 或兄弟 `get` 表达式 AST 中引用标识符或成员属性 `open`（如 `price(open)`、`data.open`、`get: (q) => ... q.open`）、或兄弟 `id` 字符串值等于 `'open'`（含 JSX `id="open"` 属性，如 `WatchlistPanel` 列定义 `id: 'open'`），`label: 'Open'` 且 `value: counts?.total_open_orders ?? MISSING` 等不含精确 `open` 引用（`total_open_orders` 不命中）的不翻；`<SelectItem>Open</SelectItem>` 仅当所属 `<Select>` 范围（无最近 `<Select>` 祖先时用所属 JSX 元素）的兄弟 `SelectItem` 中存在 `value` 为 `high`/`low`/`ltp` 时判定为价格字段下拉翻译，订单状态 `value="open">Open` 下拉不翻；其它位置（含动作 JSX 文本、`statusChip('open', 'Open')` 等函数实参、`Link`/`Button`）裸 `Open` 保留英文。②`Close`：与 `Open` 对称——对象 `label` 键或 JSX `label` 属性位须兄弟 `value`/`get` 引用精确 `close`（成员名精确等于 `close`，`closed_orders` 不命中）或兄弟 `id` 为 `'close'` 才翻译（如 `developer/QuoteCard` 的 `value: data.close`）；不满足的 `label: 'Close'`（如 `value: counts.closed_orders`）、JSX 裸 `Close`（按钮、`aria-label`/`sr-only`、三元 `{hasFilter ? 'Close' : 'Close All'}` 分支）与 `<SelectItem>` 内的 `Close` 一律保留英文不翻。③`Low`/`High`：对象 `label` 若同对象带 `hint` 键或兄弟 `value` 字符串为 `low`/`medium`/`high`（推理档位 `REASONING_CHOICES`/`EFFORTS`），或 JSX `label` 属性同元素 `value` 为 `low`/`medium`/`high` 时不翻；OHLC 行情 `label: 'Low'`（兄弟 `value: price(low)`/`data.low`）与价格 `SelectItem value="low">Low` 正常翻译。④`Day`/`Week`/`Month`/`Year`：仅在明确 K 线周期位置翻译——对象 `label` 且同对象兄弟 `value` 为 `'D'`/`'W'`/`'M'`/`'Y'`，或 `<SelectItem value="D|W|M|Y">` 文本；其余一切位置（`legend`/`nav aria-label`/`TableHead`/`th`/`span`/`Label`/`Field label="Month"`/`aria-label="Week"` 及 `{d === '1' ? 'Day' : 'Days'}` 三元分支）裸 `Day`/`Week`/`Month`/`Year` 保留英文；`lib/flow/constants.ts` choices 数组元素、`profileSettings.ts` `['day','Day']` 元组第二项、`usageCharts.ts` `columns: ['Day', ...]` 均不在对象展示键/转换位内，保持原值。⑤`Close ... {0}` 模板仅限 `label` 字段标签位；按钮/链接（`button`/`Button`/`a`/`Link`）内裸 `Change` 保留英文；`WatchlistPanel` 经 `locationRewrites` 将 `label: 'Last'` 改为 `label: 'Last Price'` 并把菜单比较改为按 `column.id`（`change`/`changePercent`/`volume`）判断，`Chg`/`Chg%`/`Vol` 恢复对象 label getter 翻译。复合 JSX 连续 `JSXText`（首段含大写开头英文词、各段非纯小写单词、无换行分隔空白段）与 `Identifier`/`MemberExpression` 表达式容器交替且总数 ≥5 时，在 `JSXElement` 分支整段替换为单一 `t(key, [args])`（如 `Search.tsx` 的 `Showing {0} to {1} of {2} results`，变量为 `showingStart`、`showingEnd`、`sortedResults.length`）。路由与特定展示位经 `locationRewrites` 承接：`usePageTitle.ts` 订阅 locale 并对 `getPageTitle` 结果用 `__openalgoT` 翻译（保留英文 `'OpenAlgo'` 特判后比较）；`navPlace.ts` 仅在 `pageHeading` 两处最终 return 映射翻译 `title`/`phoneTitle`/`parents`（内部英文比较不变），`PageHeading.tsx` 组件内补 locale 订阅触发重算；`BotSidePanel.tsx` 的 `PAGE_TITLES`/`backLabel`/`entry.label` 经 `__openalgoT` 翻译；`option-chain.ts` `LOGICAL_COLUMNS` 改为 `get label() { return col.label; }` 透传 `COLUMN_DEFINITIONS` 的 getter 值，`ColumnConfigDropdown` `key` 改为 `col.keys.join(',')`；`OptionChainPanel` 改按 `m.id === 'ltp' || m.id === 'oi'` 判断是否隐藏 symbol 前缀；`ErrorBoundary.tsx` class `render` 中 7 处已有词表键文案改为 `globalThis.__openalgoT('...')`（崩溃兜底页切语言不热刷新）。`locales.json` 中 `Interval` 改为「时间间隔/時間間隔」、`EMA Length` 改为「EMA 长度/EMA 長度」，`Period`/`EMA Period` 保持「周期/週期」，`'Last'` 保持「上次」，`'Last Price'` 为「最新价/最新價」 | 转换承接必需（构建期 AST 展示位转换） | 仅将展示位字符串替换为宿主原生桥查词调用，避开取值与逻辑位置，上游 `.ts`/`.tsx` 源文件在吸收树内零改动 |
| `scripts/openalgo-miniapp-entry.tsx` `Host`（`LocaleContext.Provider`、`onLocaleChange` 订阅）与 `displayI18nReplacements` 的组件内 `useT()` 注入 | `Host` 内以 `const [locale, setLocale] = useState(w.app?.locale || '')` 保存当前语言，并在一次 `useEffect` 中调用 `w.app?.onLocaleChange?.(cb)` 注册回调（`cb` 执行 `setLocale(next || w.app?.locale || '')`，卸载时从 `_lifecycleHandlers.localeChange` 数组移除该回调避免叠加订阅），渲染树中以 `<LocaleContext.Provider value={locale}>` 包裹 `<App />` 与 `<DocsLauncher />`（`LocaleContext` 从 `virtual:openalgo-i18n` 导入，与转换后业务组件消费的是同一 Context 实例）；`displayI18nReplacements` 对每个含组件内 JSX 转换点的函数组件体内插入一次 `const <tAlias> = <useTAlias>()`（对象 getter 与 toast/`alert` 只导入普通 `t` 别名不注入 hook；非组件归属的模块级 JSX 不转换）（表达式体箭头函数包装为块语句 `{ const ...; return ...; }`）；重渲染链：宿主语言变化 → `onLocaleChange` 回调更新 `Host` 的 `locale` state → `LocaleContext.Provider` value 变化 → 各转换文件内 `useT()` 的 `useContext(LocaleContext)` 订阅触发消费组件原地重渲染，React Context 更新穿透 `React.memo` 使被 `memo` 包裹的组件同样刷新 → 组件内 `t(key, values)` 重新执行 `window.app.t(ROWS[key], key)`（并按需替换 `{0}` 占位） 取新语言文本；整个过程不卸载重挂 `<App />`、不更换 key，保留 `MemoryRouter` 当前路由与组件局部 state。宿主桥 `window.app.t(table, fallback)`（`src/miniapp/bridge_builder.rs` `build_bridge_script` 注入）回退顺序为 `table[_locale]` 精确命中 → 当前 locale 以 `zh` 开头回退 `table['zh-CN']` → `table['en-US']` → `table['zh-CN']` → 表首值 → `fallback` | 转换承接必需（复用宿主原生多语桥与 React Context） | 壳层与已转换业务展示位随宿主语言原地重渲染同步切换，不丢失路由与页面局部状态 |
| `crates/seams/edge/assets/openalgo/locales.json` 与 `meta.json` `i18n.locales` | `locales.json` 为英文源字符串 key → `{en-US, zh-CN, zh-TW}` 词表数据（14,426 键），构建期内联编进 `ui.js` 并由构建期 `miniappI18nPlugin` 读取用于键集与歧义词判定，运行期不从用户释放目录读取 `locales.json`；`meta.json` `i18n.locales` 声明 `zh-CN`、`zh-TW`、`en-US` 三档名称、描述与标签（宿主侧语言元数据声明） | 符合原生（继承词表契约） | 词表数据随种子收入，驱动壳层与构建期命中的业务展示位三语切换；动作语境裸 Open/Close、比较字面量保护与未转换位置保持英文 |
| `scripts/openalgo-miniapp.mjs` `customIndicatorPlugin` 与 `__oaLoadCustomModule`（`entry.tsx` `w.__oaLoadCustomModule`） | 上游自定义指标加载处的 `import(urlOf(mod))` 由 `customIndicatorPlugin` 改写为 `globalThis.__oaLoadCustomModule(urlOf(mod))`；`entry.tsx` `w.__oaLoadCustomModule` 用页面桥 `fetch(url)` 拉取指标 JS 源码文本后生成 `Blob`（`type: 'text/javascript'`）对象 URL 执行动态 `import()`（CSP `script-src` 已含 `blob:`）；指标源码接口 `/custom-indicators/<filename>` 与索引 `/custom-indicators/index.json` 均受上游 `@check_session_validity` 门禁保护，且指标内 `fetchHistory` 调 `/api/v1/history` 默认 `source="api"`（前置依赖与门禁见 8.4），不私建指标接口 | 符合原生（继承） | 四象、乾坤与第三方自定义指标全部走 OpenAlgo 原生指标发现与加载机制 |
| `crates/seams/edge/assets/openalgo/meta.json` `permissions.node.timeout_ms`、`crates/seams/edge/assets/openalgo/worker.js`（`rawFetch`/`sendNative` 非流式超时与 `ensureBackend`）与 `scripts/openalgo-miniapp-entry.tsx`（非流式 Promise 兜底计时器） | `meta.json` `permissions.node` 为 `{ "enabled": true, "timeout_ms": 90000 }`；上游 `JsWorkerPool::call` / `JsWorkerPool::call_with_app_dir`（`src/crates/services/services-integrations/src/miniapp/worker_pool.rs`，未配置时默认 `30_000`ms）在同一 app 的 `tokio::sync::Mutex<JsWorker>` 上跨整个 RPC await 持锁，`JsWorker::call` 用 `tokio::time::timeout(Duration::from_millis(timeout_ms), rx)` 限制单次响应等待，且 `ensureBackend` 同样经 `worker.call('ensureBackend', ...)` 调用并受该 `timeout_ms` 约束。worker.js 的 `ensureBackend` 非阻塞拉起 `openalgo_start.py`（8s 冷却，spawn 后立即返回 `{ ok: false, starting: true }`），后端冷启动健康等待由壳层 `Host` 每 3s 探活与每 5s 节流 `ensureBackend` 退避重试承担，worker 不再长持 `Mutex<JsWorker>` 等健康；worker.js `rawFetch` 非流式默认 `timeoutMs` 与 `sendNative` 非流式 `budgetMs` 均为 `25000`ms（`params.timeoutMs > 0` 可覆盖），`entry.tsx` 非流式页面兜底计时器基数同步为 `params.timeoutMs || 25000`（加 `5000`ms 余量为 30000ms，小于 90000ms）；`stream: true` 时 `rawFetch` 超时保持 `0` 不限时且拿到响应头即返回释放锁 | 转换承接必需 | 既避免后端冷启动 30～60s 期间 worker RPC 长阻塞独占互斥锁或被外层超时提前截断，又防止慢回源非流式 `http` 请求持锁 120～320s 阻塞该 MiniApp 后续全部 `window.app.call` 与 `worker.call`，同时不截断 SSE/流式响应 |
| `crates/seams/edge/assets/openalgo/worker.js`（`http`/`rawFetch`/`sendNative`/`streamClose`）与 `scripts/openalgo-miniapp-entry.tsx`（`streamChannels`/`streamBody`/`allocStreamId`） | worker 导出 `http, doc, ensureBackend, backendInfo, wsOpen, wsSend, wsClose, streamClose`（无 `stopBackend` 导出）；不自动向请求补 `apikey`（前端从 `useAuthStore.apiKey` 显式携带）；维护 Flask session cookie jar 与 CSRF token、同源 30x 有限跟随、WS 桥与 `ensureBackend` 自启后端；`backendInfo()` 仅在 `flaskPort` 命中时返回 `{ baseUrl: 'http://127.0.0.1:<port>' }`（`flaskPort` 核对 `status === 'ready'`、合法 `port`、`supervisor_pid` 与 `child_pid` 均 `pidAlive` 且不相等、异步 `listeningPidsForPort(port)`（execFile `System32\netstat.exe -ano -p TCP`，1500ms 超时，结果缓存 2000ms 并合并并发请求）返回的监听 PID 集合包含 `child_pid`、且 `isOpenAlgo(port)` 通过 HTTP 200/503 与 `serviceId === 'openalgo'` 校验），未就绪时触发非阻塞 `ensureBackend()` 并抛错，`http` 未就绪时返回 503 `OPENALGO_BACKEND_STARTING`。流式请求时序：`entry.tsx` 的 `allocStreamId()` 先分配 `streamId` 并在发起 RPC 前调 `streamBody(preId)` 把 channel 写入模块级 `streamChannels`（模块顶层已提前注册 `w.app.on('worker:stream', ...)` 监听），随后把 `streamId` 随 `params` 传给 worker `http` RPC；`worker.js` `rawFetch` 流式分支收到上游首个响应头后先调 `onRes` 收集 cookie，边读流边经 `global.rpcEmit('stream', { id, dataBase64, done })` 推送分块与结束/错误帧，最后向 RPC 返回 `{ stream: true, streamId: id }`；宿主侧 `worker_host.js` 将 worker stdout/stderr 的 RPC/事件帧按协议分发到 `worker:stream` 事件，页面 `streamBody` 队列缓存早到的数据帧再交 `ReadableStream` 消费 | 转换承接必需 | 页面在发送流式 RPC 前已完成 `streamId` 分配、`streamChannels` 注册与 `worker:stream` 监听，消除了响应块早于订阅到达而丢块的竞态；cookie/CSRF 与 `apikey` 链保持原生契约 |
| `scripts/openalgo-miniapp-entry.tsx`：`openExternalUrl`（`w.open` 与 `<a>` 捕获 click）、`__openalgoOpenBrokerLogin`、`openNativeBrokerEntry`、`resumeBrokerAfterReturn`（`bindActivateOnce`）、`DocsLauncher` | 外部 `https://` 外链统一调 `window.app` RPC `system.openExternal(原完整URL)` 打开（`bridge_builder.rs` 中以 `openExternal: (url) => _rpc('system.openExternal', { url })` 映射至宿主方法 `system.openExternal`）；OAuth 跨源时 `openNativeBrokerEntry` 经 `call('backendInfo', {})` 取 loopback 基址并 `openExternal(baseUrl + '/broker')` 在系统浏览器顶层打开后端原生 React `/broker` 页；回窗 `app.onActivate`（单次注册）+ `focus`/`visibilitychange`（≥30s 节流）调 `resumeBrokerAfterReturn`：先 `GET /auth/session-status`，已登录 `syncBrokerSession()`，`!authenticated` 提示去 MiniApp `/login` 原生登录，已认证且待同步窗口内单次 `POST /auth/broker/resume`（429 冷却 10 分钟，401 不循环重试）后 `syncBrokerSession()`；文档与免责入口经原生桥/外链打开 | 转换承接必需 | 使 OAuth 发起（写入 `broker_login` nonce 与 `user`）与回调（`_broker_callback` 校验同一 cookie 容器）在同一系统浏览器完成，避免跨容器 403；文档/外链遵守宿主原生 `system.openExternal` 通道 |
| `crates/seams/edge/src/quant_eco.rs` `default_openalgo_mcp_servers` 与 `openbitfun` `src/crates/assembly/core/src/service/config/manager.rs` 补丁 | `quant_eco.rs` 生成预置 MCP JSON：`command = <释放根>/python/python.exe`，`args = ["<释放根>/openalgo_start.py", "--mcp", "<释放根>/app/mcp/mcpserver.py"]`（第三项为 `<释放根>/app/mcp/mcpserver.py`），`type: "stdio"`，`workingDirectory = <释放根>/app`，`enabled: true`，`autoStart: true`，`env` 含 `OPENALGO_MCP_READ_ONLY: "1"` 与 `OPENALGO_MCP_TOOLSETS: "orders,account,marketdata,research,utility"`；`seams.json` 中 `src/crates/assembly/core` crate 的 `src/service/config/manager.rs` 在 `ConfigManager` 的 `consume_installer_config_handoff` 后调用该函数及 `default_quant_agent_profiles`，仅当 `mcp_servers.mcpServers.openalgo` 键不存在时写入（不覆盖用户已改配置）并 `save_config()`。配置文件为用户配置目录 `config/app.json`（Windows `%APPDATA%\openbitfun\config\app.json`）中的 `mcp_servers.mcpServers.openalgo` | 转换承接必需 | 通过原生 `ConfigManager` 配置链预置开箱即用 MCP，复用原生 stdio 拉起、重连、环境变量与设置界面，不手搓 MCP 加载器 |
| `openbitfun` `src/crates/services/services-integrations/src/mcp/server/process.rs` `stderr_tail` 补丁与 `src/mcp/` stdio 进程启动补丁 | `stderr_tail` 收集 stderr 尾部 2048 字节，握手失败等待 EOF 后将尾段拼入 `MCPServerStatus::Failed` 的 `status_message`；MCP 子进程创建带 `CREATE_NO_WINDOW`、stderr 管道持续排空防断管/阻塞 | 转换承接必需 | 让用户在原生 MCP 设置页直接看到包装器给出的中文/英文可操作错误；保障无黑窗与 stdout 协议纯净 |
| `openbitfun` `src/nsh-ui/src/spaceFrame.ts` 补丁（`liveSpaceSessions` Set 与单一顶层 `effect`、`open()`、`stop()`、`pageLoaded` ready 分支、`openbitfun/request-locale`） | 模块级 `liveSpaceSessions` Set 持有存活会话：`open()` 首行 `liveSpaceSessions.add(this)`、`stop()` 首行 `liveSpaceSessions.delete(this)`（`close()`/`fail` 共用 `stop()`）；单一顶层 `effect` 监听 `currentLocale()` signal 向所有存活 session 发送 `session.sendEvent("localeChange", { locale })`；`pageLoaded` 置 `ready` 后 `this.event("localeChange", { locale: currentLocale() })` 补发当前 locale，`openbitfun/request-locale` 以 `currentLocale()` 回复并触发 `this.event("localeChange", ...)` | 转换承接必需 | 集中由 `SpaceFrameSession` 统一向所有内嵌 Space MiniApp 推送语言变化，避免多窗口各自重复推送或漏推 |
| `openbitfun` `src/miniapp/builtin/mod.rs` 补丁（`seed_openalgo_runtime`、`openalgo_user_path`、`openalgo_sync_tree`）与 `src/miniapp/bridge_builder.rs` CSP `blob:` | 内置 bundle 内容哈希或 `seed-stamp.json` 变化时执行 `seed_openalgo_runtime`：经 `openalgo_sync_tree` 同步 `python/` 与 `app/` 子树，但跳过 `openalgo_user_path` 命中的用户路径（`app/` 下 `db`/`data`/`log`/`logs`/`keys`/`strategies` 目录、`.env*`/`saved_keys`/`storage.json`/`strategy_configs.json` 及各类 `.db`/WAL/日志文件），且不删除目标目录多余文件；`app/.env` 仅在目标不存在且种子非空时写入一次；显式更新 `app/strategies/indicators/` 下 `sixiang.js`/`qiankun.js`，删除遗留 `lvpa_data_server.py`，写入 `openalgo_start.py`/`openalgo_stop.py` 与 `python-path.txt`；不向用户释放目录根写入也不删除 `locales.json`；`build_csp_content` 的 `script-src` 含 `blob:` | 转换承接必需 | 重释放保留用户数据库、`.env`、策略与策略配置，同时保持运行时二进制与指标同步；自定义指标经原生 `customIndicators` 动态 `import(blob:)` 不被 CSP 拦截 |

> 表中符号定位统一使用「文件相对路径 + 类/函数/方法/常量符号」；宿主侧补丁均通过种子 `crates/wiring/seams.json` 的转换规则写入 `.lvpa/` 对应源码后生效，吸收树 `E:/lvpa-baselines/` 树内零改动。

#### 7.2.5 构建期资产下载链契约（上游 `scripts/ci/download-asset.mjs`）

以下路径相对 OpenBitFun 上游根（commit `3dab058366d460e6ec142852211cc2a9bebefc6f`），合成产物为 `.lvpa/scripts/ci/download-asset.mjs`。

1. **导出签名与上游调用方**：
   - `export async function transferAsset(url, dest, { env, signal, run = exec })`：先调系统 curl（Windows 优先 `%SystemRoot%\System32\curl.exe`），失败按退出码分类映射 `httpError(status)`（408/429/5xx `retry: true`）或带 `retry` 标记的错误；特定条件下回退 Node `fetch` + `pipeline(response.body, createWriteStream(dest), { signal: abort })`。
   - `export async function downloadAsset(release, dir, options = {})`：`release` 为 `{ asset, sha256, url }`（或含其它字段的对象），`options` 含 `{ env = process.env, signal, download, attempts, delayMs }`（后三项透传给 `downloadWithRetry`）。调用方：`scripts/ci/install-nsh.mjs` 的 `installNsh` 直接调用 `downloadAsset(release, work, { env })`（`ensureNsh` 经默认 `installNsh` 间接调用）、`scripts/ci/install-remote-desktop.mjs` 的 `installRustDesk` 直接调用 `downloadAsset(release, work, { env, download: downloadFn })`（`ensureRemoteDesktop` 经默认 `installRustDesk` 间接调用）、`scripts/nsh-motion-runtime.mjs` 的 `webRuntimeEnvAsync`（`await downloadAsset(NSH_WEB_ASSET, cache, { env, signal })`）。`scripts/desktop-nsh-package-common.mjs` 不直接调用 `downloadAsset`，而经 `ensureNsh`、`ensureRemoteDesktop` 与 `platformSource` 间接使用。
   - `export function downloadAssetSync({ asset, sha256, url }, dir, env = process.env)`：未命中缓存时以 `execFileSync(process.execPath, [import.meta.filename, url, sha256, dir], ...)` 子进程回调本文件 CLI 入口（`downloadAsset({ asset, sha256, url }, dir)`）。调用方：`scripts/nsh-motion-runtime.mjs` 的 `crateSource`（`https://static.crates.io/crates/<crate>/<crate>-<version>.crate` 到 `prepare` 的临时 `stage`）与 `webRuntimeEnv`（`NSH_WEB_ASSET` 到 `cache`）。
2. **原生 `downloadAsset` 隔离与原子发布契约（原样继承，种子无接缝改写）**：
   - 先 `cachedAsset(dest, sha256)`（`existsSync(file)` 且流/全文 sha256 等于预期）命中直返 `dest`；未命中 `mkdirSync(dir, { recursive: true })`，并执行 `const stage = mkdtempSync(path.join(dir, '.download-'))`，`partial = path.join(stage, asset)`。每次调用拥有独立 `stage` 子目录，并发同名资产互不覆写。
   - `try` 内：`env.OPENBITFUN_DOWNLOAD_DIR` 下存在同名本地包 `local` 时 `await copyFile(local, partial)` 优先使用；否则 `await downloadWithRetry(release, partial, options)`。随后 `signal?.throwIfAborted()`，用 `createReadStream(partial, { signal })` 流式计算 sha256 并与 `sha256` 强校验（不一致抛 `Checksum mismatch`），通过后 `renameSync(partial, dest)` 原子落位（若因并发已被其它调用写入，则仅在 `cachedAsset(dest, sha256)` 成立时容忍），返回 `dest`。
   - `finally` 执行 `rmSync(stage, { recursive: true, force: true, maxRetries: 3 })`：任何成功、失败、校验不符或 abort 路径都删除本次独立 `stage` 全部临时产物，`dir` 中不留 `.partial` 或 `.download-*` 残留。
3. **种子转换（定类：转换，锚定原生 `downloadWithRetry` 与 `transferAsset` 接缝，不另写 `downloadAsset`）**：
   - `transferAsset` 两条 curl 参数接缝：`--ssl-no-revoke` 加入 curl 参数；低速/断点参数改为 `--connect-timeout 15 --speed-limit 10240 --speed-time 20 --max-time 300 -C -`（`-C -` 只在 `partial` 所在本次 `stage` 内续传）。
   - `function candidateUrls(url)`（新增于 `downloadWithRetry` 前）：`https://github.com/` 返回 `[url, 'https://ghfast.top/' + url, 'https://gh-proxy.com/' + url]`（官方原 URL 第一候选）；匹配 `https://static.crates.io/crates/<name>/<name>-<version>.crate` 的 URL 返回 `[url, 'https://rsproxy.cn/api/v1/crates/<name>/<version>/download']`；其余 URL 仅返回 `[url]` 不加前缀。
   - `async function downloadWithRetry({ asset, url, sha256 }, partial, { env = process.env, signal, download = transferAsset, attempts = 2, delayMs = 1500 })`：外层按序遍历 `candidates`（`target`），内层 `for (let attempt = 1; attempt <= attempts; attempt++)` 有界循环。每次尝试开头先 `rmSync(partial, { force: true })` 清掉上一次残留再调 `await download(target, partial, { env, signal })`，随后立即在循环内执行 `cachedAsset(partial, sha256)` 强校验；校验不符抛 `Checksum mismatch` 进入 `catch`（sha256 失败不跳出循环，继续重试当前候选，本候选 `attempts` 次用尽后切换下一候选）。
   - `catch` 内 `signal?.throwIfAborted()` 后记录 `lastError` 并 `rmSync(partial, { force: true })`；HTTP 416 或 curl 33（`rangeRefused`）可继续重试（因 `partial` 在独立 `stage` 内，删残留不影响外部目录）；`error.retry === false && !rangeRefused || tls` 或达 `attempts` 时切下一候选；重试间隔 `await sleep(attempt * delayMs, undefined, { signal })`（未设 `delayMs` 默认 1500ms，仅 `attempt < attempts` 时等待）。所有候选与次数耗尽后才抛汇总 `Failed to download ...`（提示 `OPENBITFUN_DOWNLOAD_DIR`），外层 `downloadAsset` 的 `finally` 兜底清理整个 `stage`；本地包 `OPENBITFUN_DOWNLOAD_DIR` 路径若 sha256 不符仍由原生 `downloadAsset` 落 `dest` 前校验拦截并清理 `stage`。


#### 7.2.6 自建数据源 SDK 级接入契约（`gm==3.0.185` 与 `tqsdk==3.10.6` 与符号映射）

以下为种子自建插件直接依赖的第三方 SDK 原生接口事实，供插件维护与改点核对时对照：

1. **掘金 `gm==3.0.185` 连接、token 与错误码**：
   - `gm.api.basic.set_token(token)` 内部仅调 C SDK `py_gmi_set_token(token)` 并设 `context.token = 'bearer ' + token`，**没有 `serv_addr` 形参**；终端服务地址须单独调 `gm.api.basic.set_serv_addr(serv_addr)`（内部调 `py_gmi_set_serv_addr`）。`gm.api.run(..., serv_addr='')` 也仅在 `serv_addr` 非空时才调 `set_serv_addr`。
   - C SDK 默认连接 `127.0.0.1:7001`；直接使用 `gm.api` 当前进程全局上下文时底层连接懒初始化，首次连接失败会把错误状态（如 `1001` 无法连接终端服务）缓存在同进程 C 上下文内，之后仅换 token 不会自动清除旧连接错误。种子 `brokers/cngm/api/gm_session.py` 因此用 `_Bridge` 子进程（拉起同目录 `gm_bridge.py`，stdio JSON 往返，`_roundtrip`/`call`/`_start`/`_stop` 由 `self._lock`（`threading.RLock`）串行化）隔离 `gm` C 上下文：当桥进程退出、`token`/`account_id`/`_serv_addr()` 任一变化或出现连接错误时 `_stop()` 后 `_start()` 重建子进程，并在子进程内分别调 `set_token` 与 `set_serv_addr`（`account_id` 作为掘金策略账户标识随桥调用传递）。子进程以 `CREATE_NO_WINDOW` 启动，`stderr` 置 `DEVNULL`。
   - 常见 C SDK 返回码：`1000` 表示 token 无效/鉴权失败，`1001` 表示无法连接本地掘金终端服务（`gmterm-serv` 未运行或 `serv_addr` 不可达）。
2. **掘金 Tick 字段与 `side` 边界**：
   - `gm` 普通行情推送 `Tick` 字段全集为 `symbol, open, high, low, price, quotes, cum_volume, cum_amount, cum_position, last_amount, last_volume, trade_type, flag, created_at, iopv`（回调里另附接收本地时间 `receive_local_time`）；**普通 `Tick` 无 `side` 字段**，`trade_type` 是交易状态码而非主动买卖方向，不能当主动买卖标记使用。
   - 仅 L2 逐笔成交结构 `L2Transaction` 带方向字段 `side`（`OrderSide_Buy = 1` / `OrderSide_Sell = 2`）。因此插件若用 `trade_type` 或价格涨跌伪造主动买卖方向即违反数据真实性契约；五档盘口在 `quotes`（含买卖档位价格与量数组）中读取，不得追加 0 价 0 量伪档位。
3. **天勤 `tqsdk==3.10.6` 行情结构与私有接口边界**：
   - `tqsdk` 的 `Quote`、行情 `Tick`、K 线 `Kline` 序列与 `get_tick_serial` 返回列均**不含全市场主动买卖 `side` 或 `delta` 字段**；`TqApi.get_trade()` 只返回本交易账户自身的成交回报（`objs.Trade`），不是全市场逐笔成交，严禁拿账户成交冒充全市场主动买卖量。
   - `api._send_pack`、`api._data`、`api._auth._has_md_grants` 属 tqsdk 私有内部接口，仅在锁定 `tqsdk==3.10.6` 版本前提下使用，升级依赖时必须重新核对签名与字段。
4. **天勤符号映射契约**（`brokers/cntqsdk` 的 `symbol_map.py`）：
   - `to_tq_symbol(symbol, exchange)` / `from_tq_symbol(tq_symbol)` 处理主连 `KQ.m@<EX>.<prod>`（`<prod>0` 归一到 `KQ.m@` 主连）；品种大小写规则为 CZCE、CFFEX 大写、其余商品期货所小写；CZCE 4 位年月按规则换算天勤 3 位年月。
   - 主连连续序列（如 `RB0`/`KQ.m@SHFE.rb`）与具体月份合约（如 `rb2605`）的持仓量与 delta 累积桶 key 必须区分，不能混写进同一连续序列导致跳变。

### 7.3 当前运行时端到端链路小结

1. **冷启动与依赖**：`scripts/run-chain.mjs` 的 `runChain('expand')` 调 `scripts/sync-upstream.mjs` `compose(...)` 依次完成种子展开（`ensureTrees`/`cloneSource`/`take`/`landPayload`/`landSeams`/`expand`）、OpenAlgo 依赖安装与原生运行时构建、`openbitfun` 合成（接缝经 `seams.mjs`/`applySeams` 与 `crates/seams/rewrite` 落地）及前端依赖安装与构建，并清理中间目录（`sweepWork`）；构建/开发入口 `pnpm run desktop:build` / `desktop:dev` 经 `runChain` 注入工具链环境并设 `OPENBITFUN_RELEASE_CHANNEL=beta` 后调上游 pnpm 脚本。`scripts/absorbed-sources.mjs` `applyReleaseMetadata()` 写入 `.release-please-manifest.json` 的 `0.0.1` 版本，并把上游 `scripts/set-build-version.mjs` 的版本号正则放宽允许前导零 `0` 后调用其原生 `setBuildVersion(root, RELEASE_VERSION)` 统一写入各产品版本字段；同时在 `scripts/package-desktop-nsh-windows.mjs` 接缝写入安装包 `fileStem`/`displayName` 为 `OpenLVPA` 并在构建后生成 `SHA256SUMS`。
2. **首启与释放**：内置 MiniApp 释放到所有 `openbitfun` 版本共享的 `%APPDATA%\openbitfun\data\miniapps\openalgo\`；`openalgo_user_path` 守卫保留 `app/db/openalgo.db`、`app/.env`、`app/strategies/` 与 `strategy_configs.json` 等用户数据，`seed_openalgo_runtime` 仅在 `app/.env` 不存在时写初始 `.env` 并更新内置指标；后端由 `openalgo_start.py` 自启并原子写 `openalgo-runtime.json`（含实际监听 `port`）。安装包许可与声明文件通过两条路径随包落地：其一，`scripts/desktop-nsh-package-common.mjs` 接缝在 NSIS/Inno 打包输入映射中加入仓根 `LICENSE`、`LICENSE-MIT`、`LICENSE-AGPL-3.0`、`NOTICE`、`DISCLAIMER.md` 与 `resources/miniapps`；其二，`buildOpenAlgoRuntime` 把 `LICENSE-MIT`、`LICENSE-AGPL-3.0`、`NOTICE` 与 `OPENALGO_LICENSE.txt` 写入 `<释放根>/app/`，并把 `README`/`INSTALL`/`DISCLAIMER`/`SECURITY` 等文档收集进 MiniApp 文档资产。
3. **MCP 连接**：`ConfigManager` 预置 `mcpServers.openalgo` → OpenBitFun 原生 stdio MCP 客户端以 `CREATE_NO_WINDOW` 启动 `python/python.exe openalgo_start.py --mcp app/mcp/mcpserver.py` → `run_mcp` 探活当前端口、解密数据库首条平台 API key → 同进程 `runpy` 执行未改动的原生 `mcpserver.py`。用户在 `/setup` 建号即自动产生 API key，在 `/apikey` 可复制/查看；改 MCP 配置或点重连即拉起新进程动态读取最新端口与 key。
4. **数据、指标与策略**：前端 `apiClient` 显式携带 `useAuthStore.apiKey` 经 worker `http` 调原生 `/api/v1/*`；自建源受原生 `validate_symbol`/`validate_symbol_exchange`（硬校验放行在 `patchOpenAlgoNativeDataRoutes` 的常量/schema/白名单修改（全函数共 28 处 `replaceOnce`）中处理）与 23 项 `SUPPORTED_INTERVALS` 约束；自定义指标（四象、乾坤等）经原生 `strategies/indicators/` 与 `/custom-indicators` 加载并以 `blob:` `import()` 执行；`aggTrades` 由 `cnhistory/hist1m/sync_1m.py` 后台任务归档落本地库（并支持 `archive_agg_trades_range` 区间归档），通过 `POST /api/v1/history` 传 `data_type="aggTrades"`（内部走 `read.py` `get_agg_trades` 按需归档后读取）或在本地 Python 侧调用 `get_agg_trades`/`query_agg_trades` 获取；它不是 `SUPPORTED_INTERVALS` 成员，`interval` 参数不接受 `aggTrades` 作为 K 线周期。
5. **外部 OAuth 与多语**：外部 OAuth 经 `system.openExternal` 在系统浏览器打开后端原生 `/broker` 页完成，回窗后经 `/auth/session-status`、`/auth/broker/resume` 或 `/login` 同步会话。多语链路由 `SpaceFrameSession` 经 `openbitfun/request-locale`/`localeChange` 事件同步 `currentLocale()`，唯一查词桥为宿主原生 `window.app.t(ROWS[key], key)`，直接查内联进 `ui.js` 的种子 `locales.json` 词表对象（运行期无 DOM 遍历替换）；壳层 `t(key, values)` 与构建期 `miniappI18nPlugin`（Vite `enforce: 'pre'` AST 展示位转换）转换后的业务展示位统一走 `virtual:openalgo-i18n` 的 `t`/`useT`（`values` 数组做 `{0}` 插值）；`Host` 通过一次 `useEffect` 订阅 `window.app.onLocaleChange` 更新 `locale` state 并以 `<LocaleContext.Provider value={locale}>` 下发，Context 更新穿透 `React.memo` 触发消费组件原地重渲染（不卸载重挂 `<App />`，保留 `MemoryRouter` 路由与局部 state）；多语覆盖壳层与业务组件的路由标题/`document.title`（`usePageTitle` locale 订阅）与面包屑（`pageHeading` 英文比较后翻译返回）、`JSXText`、`I18N_DISPLAY_ATTRS` 展示属性（不分原生/自定义标签）、10 个 `I18N_OBJECT_LABEL_KEYS` 及满足条件的 UI `description`（带 `label` 兄弟、无 schema 兄弟键、非 agent 排除目录）对象展示键 getter、`locationRewrites` 覆盖的路由标题/`pageHeading`/`ErrorBoundary` 特定展示位与 `Search.tsx` 复合 JSX 插值、函数组件内表达式容器展示分支/模板、`toast`/`alert` 首参，`'BUY'` 等业务枚举、`value`/`status`/`type` 等非展示属性、比较两侧/三元 `test`/`SwitchCase.test`、非组件归属的模块顶层 JSX、class `render` 内 JSX 不改写；`Open`/`Close` 仅在 `value`/`get` 引用精确 `open`/`close` 或兄弟 `id` 为 `'open'`/`'close'` 的 `label` 字段（及 `Open` 在同组含 `high`/`low`/`ltp` 的价格 `SelectItem`）翻译，`Low`/`High` 跳过带 `hint` 或 `value: 'low'|'medium'|'high'` 的推理档位项，`Day`/`Week`/`Month`/`Year` 仅在 `value` 为 `D/W/M/Y` 的 `label` 或 `<SelectItem>` 周期位翻译，其余裸 `Open`/`Close`/`Day`/`Week`/`Month`/`Year`、按钮内裸 `Change`、被比较引用的对象标签值保持英文；用户释放目录根不写入也不读取 `locales.json`。

### 7.4 保护面与许可边界确认

- **已验证保护功能保持不动**：四象 `sixiang.js` 与乾坤 `qiankun.js` 的公式语义与默认参数 `SZ=0, DL=1`（注：参数名与取值即源码常量 `SZ = 0, DL = 1`），乾坤只画八色 K 线、D 系看 JD 环比/K 系看 JK 环比，取数只用常规 K 线 interval + `oi` + `delta`，不请求 `aggTrades`；OpenBitFun 工具级搜索 10s 硬超时、LNFU 派发枚举移植（不带判据门禁与 Swarm 门禁）、CodeBuddy/Qoder wrapper+WASM、MCP stdio 管道排空与 `CREATE_NO_WINDOW` 无黑窗、进程树退出清理、默认 `OPENALGO_MCP_READ_ONLY="1"`、`blob:` 自定义指标加载链，均按既有保护面保留。
- **许可与来源透明**：`app/frontend/dist/index.html`（合成时由 `buildOpenAlgoRuntime` 写入）右下角固定展示「完整源码 (AGPL-3.0)」与「许可 (License)」链接指向 `https://github.com/1688mengdie/openlvpa` 及其 `LICENSE-AGPL-3.0`；MiniApp 壳层（`scripts/openalgo-miniapp-entry.tsx` `DocsOverlay` 与 `DocsLauncher`）另有右下角/文档顶栏入口，URL 与上述一致，但当前文本硬编码简体未走 `t()`（最小修正见 8.2）；`app/OPENALGO_LICENSE.txt`、`LICENSE-AGPL-3.0`、`LICENSE-MIT` 与种子根 `LICENSE`（纯 MIT）、`NOTICE` 分层声明 OpenBitFun（MIT）、OpenLVPA 原创整合（MIT）、OpenAlgo 后端与衍生部分（AGPL-3.0-only，`https://github.com/marketcalls/openalgo`）的版权与许可边界；由 OpenAlgo 技能/提示词转换而来的中文技能与词表/文档衍生物在 `NOTICE` 与 `LICENSE-AGPL-3.0` 中保留上游作者、来源与许可声明。

## 8. 首轮隔离实跑根因、原生契约与种子侧最小改点（函数/符号级）

本节基于首轮隔离实跑保留现场（只读取证，未启动/停止任何进程、未改动隔离库或配置、未触碰 `.lvpa` 与吸收树工作树）的正读结果，给出全链契约、根因定性、最小改点锚点及生效粒度。下文路径前缀约定同 1.1 节；所有函数/模块定位均只写符号签名，不使用行号。

### 8.1 未通项 A：`/setup` 误报失败、session/CSRF cookie 桥一致性与 `/apikey` 门禁

**上游原生契约**
- 页面与后端路由分工：
  - `blueprints/react_app.py` `react_setup()`（`GET /setup`）与 `react_login()`（`GET /login`）均调 `serve_react_app()` 返回 200 React HTML 壳。
  - `blueprints/core.py` `setup()`（`POST /setup`）：首行若 `find_user_by_username() is not None` 立即 `return redirect(url_for("auth.login"))`（HTTP 302 至 `/auth/login`）。首次建号调 `add_user(username, email, password, is_admin=True)` 成功后，立即调用 `blueprints/apikey.py` `generate_api_key()` 与 `database/auth_db.py` `upsert_api_key(username, api_key)` **自动创建平台 API key**；向 `session` 写入 `session["totp_setup"] = True`、`session["username"] = username`、`session["qr_code"] = qr_code`（**不写 `session["user"]`，也不写 `session["logged_in"]`**），flash 成功后 `return redirect(url_for("auth.login"))`。
  - `url_for("auth.login")` 指向 `blueprints/auth.py` `login()` 的 `/auth/login`（挂 `@limiter.limit(LOGIN_RATE_LIMIT_MIN)` 与 `@limiter.limit(LOGIN_RATE_LIMIT_HOUR)`，`.env` 默认 `"5 per minute"`、`"25 per hour"`，未 `csrf.exempt`）。`login()` 的 GET 分支按 session 状态返回 302：无用户跳 `/setup`；`session.get("logged_in")` 且 `is_session_valid()` 跳 `/dashboard`（否则 `revoke_user_tokens()` + `session.clear()` 后继续判断）；`"user" in session` 跳 `/broker`；否则 `return redirect("/login")`（跳到 `react_login` 的 React `/login` 页）。`login()` 的 POST 分支为 AJAX JSON 响应（密码验证成功但未建券商会话时日志记录 `No valid broker session, redirecting to /broker`，返回 JSON 交前端导航 `/broker`），不是传统 302 表单跳转。
- Flask-WTF CSRF 校验与前端 `Setup.tsx` 消费：
  - 上游前端 `frontend/src/pages/Setup.tsx` `handleSubmit`：先调 `frontend/src/api/client.ts` `fetchCSRFToken()`（`GET /auth/csrf-token`，`credentials: 'include'`，非 2xx 直接 throw `Could not start a secure request...`）取得 `csrf_token`，放入 `FormData` 的 **`csrf_token` 表单字段**，以 `fetch('/setup', { method: 'POST', body: form, credentials: 'include' })` 提交。
  - `handleSubmit` 的成功分支判据为 `response.ok || response.redirected`：命中后进入成功收尾（toast 成功、再次 `fetchCSRFToken()` 并 `POST /auth/logout`（带 `X-CSRFToken`）、随后 `navigate('/login')`），否则执行 `setError('Setup failed. Please try again.')`（fetch 抛异常走 catch 显示连接类错误提示）。
  - Flask-WTF `CSRFProtect._get_csrf_token()` 取值顺序**优先 `request.form` 中的 `csrf_token` 字段**，表单字段缺失才回退请求头 `X-CSRFToken`。因此只要 multipart 请求体里带了陈旧 `csrf_token` 字段，即使桥层在 header 里注入了正确的新 token，后端仍拿陈旧表单字段校验。`validate_csrf` 在 `session` 无 `csrf_token` 键时报 `"The CSRF session token is missing."`，签名/内容不匹配时报 `"The CSRF token is invalid."`（均 HTTP 400）。
  - `app.py` `@app.errorhandler(400)` `csrf_error`：非 JSON 且非 `/api` 路径请求 flash 后 `redirect(request.referrer or url_for("auth.login"))`（HTTP 302）。`app.py` `check_session_expiry` 白名单含 `/setup`、`/auth/login`、`/auth/csrf-token`、`/login` 等路径，不在 before_request 层拦截这些路径的未登录访问；`drop_ended_sessions` 对非静态路径调 `end_session_if_signed_out()`。
  - `blueprints/auth.py` `logout()`（`GET/POST /auth/logout`）：先查 `_is_foreign_initiated()`（`Sec-Fetch-Site` 非空且不为 `same-origin`/`none` 时 `abort(403)`，缺省该头视为可信），然后 `session.clear()`，原 `username` 存在时调 `revoke_pre_broker_sessions(username)` 或 `_end_broker_session(...)`；POST 返回 200 JSON，GET 返回 `redirect(url_for("auth.login"))`。若桥跟随到 `logout` 或并发请求响应乱序写回 `session.clear` 的 `Set-Cookie`，同样会回滚 worker cookie jar 中的会话。

**根因定性（属于种子桥接缺口，非上游本体缺陷）**
1. **桥层内部跟随 302 丢失原生 `Response.redirected`/`url` 语义，且 302 跟跳链把 `/setup` 成功结果折叠成异常落点**：
   - `crates/seams/edge/assets/openalgo/worker.js` `rawFetch` 用 `redirect: 'manual'`，`sendNative` 内部循环跟随同源 301/302/303/307/308，返回页面时只保留最终响应和自定义头 `x-openalgo-final-path`（原始 `Location` 头在最后落到 200 HTML 时已不存在）。
   - `scripts/openalgo-miniapp-entry.tsx` `w.fetch` 收到 worker RPC 结果后执行 `new Response(empty ? null : bytes, { status: r.status || 200, headers: hdrs })`（流式分支 `new Response(responseStream, ...)`）。按 Fetch 规范构造器新建的 `Response` 其 `redirected` 恒为 `false`、`url` 恒为 `""`。
   - 首次 `/setup` 成功后端发 302 → `/auth/login`；worker 跟跳后 `blueprints/auth.py` `login()` 的 GET 分支看到 session 无 `user`/`logged_in`，再 302 → `/login` 返回 200 React HTML（或在 session 携带 `"username"`/`"user"` 等中间状态下跳至 `/broker` 等其它页面）。页面侧拿到的 `response` 若落在最终 200 HTML 上则 `response.ok === true` 但 `response.redirected === false`，`handleSubmit` 因 `response.ok` 为真误入成功收尾并执行 `POST /auth/logout` 把刚建的会话 `session.clear()` 再 `navigate('/login')`；若跳转链落到 429 限流（`/auth/login` 有 `5 per minute` 限流，跟跳 GET 同样计入该视图限流判定）、508 `Too many redirects` 或其它非 2xx 响应，则 `response.ok === false` 且 `response.redirected === false`，直接显示 `Setup failed. Please try again.`。
   - 现场 `server.log`（UTC+8 时间戳）实证：`06:00:52` 已记录 `New admin user lvpaadmin created successfully` 与 `API key created successfully for user lvpaadmin`（**首次建号与自动建 key 后端实际成功**）；`06:05:40` 密码 POST 登录成功并记录 `No valid broker session, redirecting to /broker`（证明密码与账号有效）。后续用户因界面报错重复提交 `/setup` 时，又因用户已存在命中 `setup()` 首行 `find_user_by_username() is not None` 直接 302 到 `/auth/login`（不再 `add_user`），叠加 CSRF 400 形成持续误报。
2. **cookie jar 并发代次覆盖与 multipart 表单 `csrf_token` 陈旧双重导致 CSRF 400/302**：
   - `worker.js` 模块级 `cookies = new Map()` 由 `storeCookies(res)` 对**每个响应（含跟跳中间响应与并发在途的旧请求响应）**无条件写入或在值为空/`max-age=0` 时删除，忽略 Domain/Path 且不按请求发出时的 cookie 代次做因果排序。并发在途旧响应或 `Set-Cookie` 删 cookie 响应晚到时，会覆盖/删掉刚由 `GET /auth/csrf-token` 建立的新 Flask `session` cookie（session 内 `csrf_token` 随之失效）。
   - `sendNative` 的 `makeHeaders` 虽为非 GET/HEAD/OPTIONS 请求按当前 `jarHeader()` 注入 `X-CSRFToken`（`csrfCache` 以 `cookie` 字符串为键缓存），但**不改写请求 body**。`entry.tsx` `encodeBody` 对 `FormData` 用 `new Response(body)` 序列化为 `bodyBase64` 并补 `content-type`（含 boundary）。当 FormData 内的 `csrf_token` 字段是在旧 session 下由 `fetchCSRFToken()` 取得时，Flask-WTF 优先读表单字段而忽略 `X-CSRFToken`。
   - 非 JSON 且非 `/api` 请求 CSRF 失败后，后端 `csrf_error` flash 并发 302；`parseJsonHeaders` 剔除 `referer` 使 `request.referrer` 恒为 `None`，故固定跳 `url_for("auth.login")` 即 `/auth/login`。该 302 与 `core.py` `setup()` 首次建号成功、已建号时的 `redirect(url_for("auth.login"))` 在桥内状态码与 `Location` 完全相同，无法区分；`sendNative` 不把 302/303 跳 `/auth/login` 判为 CSRF 失败（避免正常建号成功被重复 POST 表单），只按原生重定向跟跳。`server.log` 曾记录 `/setup` 与 `/auth/login` 的 CSRF 400（`The CSRF session token is missing.` / `The CSRF token is invalid.`），由下方同代 token 机制消除。

**种子侧最小改点锚点与合法归类（A 桥部分）**
- 归类：**合法改动第 2 类「原生入口最小兼容转换」**（种子侧归类：**转换**）——只改种子 MiniApp fetch/worker 桥接层对原生重定向、cookie 与 CSRF 表单的承接，使上游原生 `Setup.tsx` 与 Flask-WTF 原样工作；不改 OpenAlgo `.py` 源码、不改 Flask-WTF、不改 `Setup.tsx` 业务逻辑、不豁免 CSRF。
- 改点一（重定向语义还原，精确到符号）：
  - `crates/seams/edge/assets/openalgo/worker.js` `sendNative`：记录本次非流式调用是否实际跟随过至少一跳 30x（在 `for (let hop = 0; ...)` 循环 `continue` 分支处把局部/外层标记置真），返回非流式 `res` 前若跟随过则设置 `res.headers['x-openalgo-redirected'] = '1'`（保留现有 `x-openalgo-final-path`）；超 3 跳返回 `jsonResult(508, ...)` 前同样不伪装成正常 `redirected`（保持 508 错误供重试）。
  - `scripts/openalgo-miniapp-entry.tsx` `w.fetch`（非流式 `return new Response(empty ? null : bytes, ...)` 处）：`const hdrs = cleanHeaders(r.headers)` 之后读取 `hdrs['x-openalgo-redirected']` 并从 `hdrs` 删除该内部标记头（保留或按需读取 `x-openalgo-final-path`），先构造 `const resp = new Response(...)`；当标记为真时用 `Object.defineProperty(resp, 'redirected', { value: true, configurable: true })` 与 `Object.defineProperty(resp, 'url', { value: String(w.app ? (r.headers['x-openalgo-final-path'] || '/') : '/'), configurable: true })`（`url` 设为解析自后端真实 origin 加最终路径的绝对 URL 字符串，可从 worker 一并返回完整 final URL 最简）覆盖实例属性，使 `response.ok || response.redirected` 与原生浏览器跟随 302 后的语义一致。
- 改点二（session cookie 与表单 `csrf_token` 同代一致）：
  - `worker.js` `storeCookies` / `sendNative`（cookie jar 写回处）：引入单调递增的 `session` cookie 代次计数（仅当 `session` cookie 值新增、变更或删除时递增），请求发出前在 `sendNative` 捕获 `reqSessionCookie = cookies.get('session')` 与发出代次；响应 `storeCookies(res)` 写回时，若当前 `session` 已与该请求发出时不同（说明请求在途期间会话已被新响应更新）且本响应的 `Set-Cookie` 正在覆盖或删除 `session`，则跳过该 `session` 项的写回（其余非 `session` cookie 照常写入），避免旧响应把新会话回滚；对主动发起的 `/auth/logout` 请求（以 `rawPath` 判定）允许其正常清理 `session` 并同步清空 `csrfCache`。
  - `worker.js` `sendNative`（及 `rewriteCsrfBody`）：当请求的 `content-type` 为 `application/x-www-form-urlencoded` 或 `multipart/form-data` 且 `body` 中带有 `csrf_token` 字段时，用本次 `makeHeaders` 注入的当前 `X-CSRFToken`（对应最新 `Cookie` session）重写 body 中的 `csrf_token` 字段值（form-urlencoded 用 `URLSearchParams` 替换后序列化；multipart 按 boundary 用正则替换 `name="csrf_token"` part 的值字节并转回 Buffer），并在 body 被重写时删除 `content-length` 交由运行时重算，保证表单 `csrf_token`、`X-CSRFToken` 与 `Cookie` 三者同代。CSRF 自动重试仅匹配非 GET/HEAD/OPTIONS 请求的 HTTP 403 或 HTTP 400 且响应体含 `csrf`，每次调用最多一次：重试前清空 `csrfCache` 并递归调用 `sendNative(method, rawPath, preparedBody, baseHeaders, params, true, deadline)`，递归内 `makeHeaders` 重新取新 token 写入 `X-CSRFToken`（`makeHeaders` 已剔除 `baseHeaders` 中的旧 `x-csrftoken`），每跳发送前 `rewriteCsrfBody` 再用该新 token 重写 `curBody` 的 `csrf_token`，不依赖 302 判 CSRF。

**`/apikey` 401 与原生取 key 链结论（属上游原生设计，无需改种子）**
- `blueprints/apikey.py` `manage_api_key()`（`GET/POST /apikey`）挂装饰器 `@check_session_validity`（`utils/session.py` `check_session_validity(f)` → `is_session_valid()`）。
- `utils/session.py` `is_session_valid()` 要求：`session.get("logged_in")` 为真、`"login_time" in session`、`not sign_in_revoked()` 且未过日切时间（`set_session_login_time()` 写 `login_time`）。`core.py` `setup()` 与 `blueprints/auth.py` `login()` 密码登录成功（只写 `session["user"]` 与 `mark_signed_in()`）都**不置 `logged_in=True`**；只有券商登录成功 `utils/auth_utils.py` `handle_auth_success(...)` 才写 `session["logged_in"] = True`、`session["user_session_key"]`、`session["broker"]` 并 `set_session_login_time()`。故未完成券商登录前访问 `/apikey` 被拦 401 是上游原生刻意设计（上游另有 `@check_signed_in` 仅校验密码登录态用于 `blueprints/broker_config.py` `save_broker` 等配置接口，但 `/apikey` 明确未采用）。
- 原生获取 API key 路径：`/setup` 建号时已自动 `upsert_api_key` 落库（key 已生成，无需依赖 `/apikey` 页面手动生成）→ `/login` 密码登录（建立 `session["user"]`）→ `/broker` 完成一次券商登录（C 修好后公共源即可完成，`logged_in=True`）→ `/apikey` 查看/复制。此外 `blueprints/auth.py` `get_session_status()`（`GET /auth/session-status`）在 `"user" in session` 时即返回 `api_key` 与 `logged_in: session.get("logged_in", False)`，供前端 `syncBrokerSession` 同步 `api_key` 给 `/api/v1/*` 使用，不受 `/apikey` 页面门禁影响。

### 8.2 未通项 B：MiniApp 壳层源码/许可链接硬编码简体的原生多语桥契约

**原生多语契约与种子消费方式**
- 宿主桥（`src/crates/contracts/product-domains/src/miniapp/bridge_builder.rs` `build_bridge_script`）：
  - 内部 `_locale` 初值 `'en-US'`，收到 `localeChange` 事件且 `payload.locale` 为字符串时先更新 `_locale = payload.locale` 与 `document.documentElement.lang`，再执行 `app._lifecycleHandlers.localeChange.forEach(f => f(_locale))` 与事件回调。
  - `window.app.t(table, fallback)` 查词顺序：`table[_locale]` → `_locale.startsWith('zh')` 时 `table['zh-CN']` → `table['en-US']` → `table['zh-CN']` → `Object.keys(table)[0]` 对应值 → `fallback != null ? fallback : ''`。
  - `window.app.onLocaleChange(fn)` 把 `fn` 推入 `_lifecycleHandlers.localeChange`，回调收到 locale id 字符串。
- 种子消费机制（`scripts/openalgo-miniapp-entry.tsx` 与 `scripts/openalgo-miniapp.mjs`）：
  - `locales.json`（`crates/seams/edge/assets/openalgo/locales.json`）键为英文原值字符串，值为 `{ "en-US": ..., "zh-CN": ..., "zh-TW": ... }`（现有 14,426 键）；构建期内联为虚拟/临时模块 `./.miniapp-locales-data`（`ROWS`）编进 `ui.js`，运行期不从释放目录读 `locales.json`。
  - `entry.tsx` 模块级已定义双参查词函数 `const t = (key: string, values?: Array<string | number>): string => { const row = (ROWS as Record<string, Record<string, string>>)[key]; const text = w.app?.t ? w.app.t(row, key) : (row?.['en-US'] ?? key); if (!values) return text; return text.replace(/\{(\d+)\}/g, (m: string, d: string) => { const i = Number(d); return i < values.length ? String(values[i]) : m; }); };`（单次正则替换 `{0}`/`{1}` 等数字占位，不做循环 `split`/`join` 二次替换）。`Host` 订阅 `w.app?.onLocaleChange?.(...)` 更新 `locale` state 并提供包裹 `<App />` 与 `<DocsLauncher />` 的 `<LocaleContext.Provider value={locale}>`（`LocaleContext` 从 `virtual:openalgo-i18n` 导入）。
  - 业务组件由 `miniappI18nPlugin` 注入 `useT()`（内部调 `useContext(LocaleContext)` 触发订阅组件重渲染并返回 `t`）；`virtual:openalgo-i18n` 的 `load(id)` 同时导出 `LocaleContext`、普通查词函数 `t(key, values)` 与 `useT()` 三者，对象展示字段 getter 与非组件 `toast`/`alert` 使用普通 `t`。

**事实与种子侧处理**
- 壳层文档与许可链接已完成原生多语消费（属种子侧第 1 类「投放原生资产」`locales.json` 词表键值与第 2 类「原生入口最小兼容转换」壳层展示位消费的落地结果，非待实施计划）：
  - `crates/seams/edge/assets/openalgo/locales.json` 已包含 `"Full source code (AGPL-3.0)"` 与 `"License"` 两个三语词条（全表 14,426 键，另含 `Open documentation`、`Disclaimer`、`User guide and documentation`、`Close documentation`、`Disclaimer`、`Getting started`、`Agent and MCP`、`Strategy and indicators`、`Disclaimer and licenses`、`Remote access and operations` 等壳层词条）。
  - `scripts/openalgo-miniapp-entry.tsx` 顶部已 `import { useContext } from 'react'` 与 `import { LocaleContext } from 'virtual:openalgo-i18n'`，模块级共享普通查词函数 `t(key, values?)`。
  - `DocsOverlay` 与 `DocsLauncher` 两个函数组件函数体首行均调用 `useContext(LocaleContext)` 订阅语言上下文（`Host` 渲染树中 `<App />` 与 `<DocsLauncher />` 均位于 `<LocaleContext.Provider value={locale}>` 内部，`<DocsLauncher />` 在 Provider 内 `<App />` 之后，挂载顺序与 fixed 定位不变）：`DocsOverlay` 顶栏链接文本为 `{t('Full source code (AGPL-3.0)')}`，关闭按钮为 `{t('Close documentation')}`，标题为 `{t('User guide and documentation')}`，侧栏分类标题经 `t(cat.key)` 取词；`DocsLauncher` 右下角按钮为 `{t('Open documentation')}` 与 `{t('Disclaimer')}`，两个链接文本分别为 `{t('Full source code (AGPL-3.0)')}` 与 `{t('License')}`。语言切换时 `Host` 的 `LocaleContext.Provider` value 更新触发两组件原地重渲染，重算 `t(...)`。链接 `href`、`onClick` 与 `openExternalUrl` 目标地址保持不变。
- URL 与 `DISCLAIMER.md` 一致性结论：**一致，无 commit 失配**。
  - `entry.tsx` 链接 URL 为 `https://github.com/1688mengdie/openlvpa` 与 `https://github.com/1688mengdie/openlvpa/blob/main/LICENSE-AGPL-3.0`，经 `openExternalUrl` → `w.app.system.openExternal` 原址打开；种子根 `DISCLAIMER.md` 第 3 节（中英文对应条）列出的源码仓库 URL、许可 URL 完全一致，版本标识写 `0.0.1` 与 tag `v0.0.1`（对齐发行契约与 `scripts/absorbed-sources.json`），未硬编码会过期的 commit SHA。界面入口标签随当前语言显示（zh-CN 为「完整源码 (AGPL-3.0)」、en-US 为 `Full source code (AGPL-3.0)`），URL 保持一致。

### 8.3 未通项 C：公共源 broker login commit 被拒的 `broker_keys` 根因与最小放行

**上游 `broker_keys` 与登录 commit 原生契约**
- `utils/broker_keys.py` `@dataclass(frozen=True) class BrokerKeys` 字段签名：`broker: str`、`source: str`、`api_key: str`、`api_secret: str`、`api_key_market: str`、`api_secret_market: str`、`redirect_url: str`。上游 `source` 取值 `"env"` 或 `"saved"`（种子补丁另引入 `"public"`）。
- 上游关键函数行为（按 `E:/lvpa-baselines/openalgo` 正读）：
  - `env_broker(values=None)`：仅当 `env_file_values()`（读 `.env`）中 `BROKER_API_KEY` 非空、且 `redirect_url` 能映射出券商 id 时返回该 broker id，否则返回 `None`。
  - `resolve(broker)`：当 `broker and broker == env_broker(env)` 返回 `BrokerKeys(broker=broker, source="env", **env)`；否则调 `database.broker_keys_db.get_broker_keys(broker)` 取 `stored`，**若 `stored is None or not stored.api_key` 返回 `None`**；仅当 `stored.api_key` 非空才返回 `source="saved"` 的 `BrokerKeys`。
  - `_resolve_or_refuse(broker)`：调 `keys = resolve(broker)`，为 `None` 时抛 `BrokerKeysRefused`，否则返回 `keys`。
  - `stage_broker_keys(broker)`：执行 `keys = _resolve_or_refuse(broker)`，返回 `(keys, _staged.set(_Stage(values=_values_of(keys), kind="login")))`（只写 ContextVar `_staged` 暂存值，不写 `.env` 文件；`_values_of(keys)` 将 4 个 key 字段映射为环境变量名→值，空串转为 `None`）。
  - `pin_keys_for(broker)`：跨请求/跨券商 pin 凭据一致性检查；在对应跨券商分支内执行 `keys = resolve(broker)`，上游 `if keys is None: return False`。
  - `keys_digest(keys)`：仅对 4 个 key 字段（`api_key`、`api_secret`、`api_key_market`、`api_secret_market`，带长度前缀）计算 sha256，**不含 `source` 与 `redirect_url`**。因此只要这 4 个字段值相同（例如全为空字符串），不同 `source` 或 `redirect_url` 的 `BrokerKeys` 的 digest 完全相等。
  - `publish_broker_keys(keys, if_generation=None)` → `_apply_unlocked(keys)`：登录 commit 时把 `keys` 的 4 个 key 值发布到**进程内 `os.environ`**（空值对应清除/置空进程内变量），**不回写磁盘 `.env`**。因此只要 `.env` 文件 `BROKER_API_KEY` 保持空串，后续 `env_file_values()` 里的 `env_broker` 仍返回 `None`。
- 登录全链与 commit 校验链：
  1. `frontend/src/pages/BrokerSelect.tsx` `startSignIn` → `startBrokerLogin`（`POST /auth/broker/login`）→ `blueprints/auth.py` `start_broker_login()`：调 `keys_for_login(broker)`（内部经 `_resolve_or_refuse`）→ `utils/broker_login.py` `start_broker_login(keys)` 写 `session["broker_login"]` nonce（10 分钟一次性窗口），由 `login_url(keys, _open_login(keys.broker))` 生成 URL；7 个自建源不在 `CALLBACK_START_BROKERS` 时兜底生成 `/<broker>/callback` 相对路径。
  2. 种子 `scripts/openalgo-miniapp.mjs` `locationRewrites` 把 `BrokerSelect.tsx` 中 `window.location.href = started.url` 改写为 `globalThis.__openalgoBrokerLoginUrl(started.url)`，由 `entry.tsx` 桥接处理：相对路径/同源地址经桥 `fetch` 请求 `blueprints/brlogin.py` `broker_callback(broker, para=None)` → `_broker_callback(broker, para=None)`。
  3. `_broker_callback` 校验 pending login（`has_pending_login`）后调 `_begin_login_request(broker)`：`utils/auth_utils.py` `begin_broker_login(broker, exclusive=False)` 内部执行 `hold_login_slot` 与 `stage_broker_keys(broker)`，并把本次返回的 `keys` 写入请求全局 `g.broker_login_keys`（同时 ContextVar `_staged` 已设）。
  4. `_broker_callback` 调插件 `broker_auth_functions["<broker>_auth"]`：7 自建源走通用 `else` 分支调 `authenticate_broker(code=None)`（种子 `crates/seams/edge/assets/openalgo/brokers/<b>/api/auth_api.py`：`cnhistory`/`cnquotes` 经 `fetch_snapshots` 握手成功返回 `("public-no-auth", None)`；`binance`/`okx`/`bybit` 请求公共 `/time` 成功返回 `("public-no-auth", None)`；均不读 `BROKER_API_KEY` 也不接受/要求用户填密钥；`cngm` 优先用 GM Token，缺省回退 `gm_session.local_token()`）。插件源码中不存在「原生参数跳过 key 校验」的开关——上游跳过 key 的唯一原生条件就是 `resolve()` 本身返回非 `None`。
  5. 随后 `_complete_login(auth_token, username, broker, feed_token=None, user_id=None)` → `_claim_login` → `utils/auth_utils.py` `handle_auth_success(auth_token, user_session_key, broker, feed_token=None, user_id=None)`：在写 `auth` token 表与 `session["logged_in"]` 之前先调 `_commit_refusal(username, broker)`。
  6. `_commit_refusal` 关键语句：`staged = g.get("broker_login_keys")`；若 `staged is not None`，执行 `current = resolve(broker)`，当 `current is None or keys_digest(current) != keys_digest(staged)` 时返回 `("login_failed", "Your ... keys changed while this login was in progress. Nothing was stored. Log in again.")`。此外 `_commit_refusal` 还检查登录槽 `login_slot_held(holder)`、登出/改密撤销状态（`sign_in_revoked` 类检查）与 `utils/broker_switch.py` `refusal_for_login`（Live 自动化运行中拒绝切换券商）。被拒时 `_refused_login(refused, broker)` 写日志并按请求类型返回 HTTP 409 JSON 或重定向错误页。

**根因结论（属于种子补丁自身分裂造成的缺口，非上游原生缺陷）**
- 种子 `scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes` 当前第 21 项只补丁了 `_resolve_or_refuse`（在 `resolve(broker)` 为 `None` 且 `broker` 属于 6 免密钥源 `("cngm", "cnhistory", "cnquotes", "binance", "okx", "bybit")` 时返回合成 `BrokerKeys(..., source="public", api_key="", api_secret="", api_key_market="", api_secret_market="", redirect_url=default_redirect_url(broker))`，名单不含 `cntqsdk`）；第 22 项只补丁了 `pin_keys_for`（`resolve` 为 `None` 时对该 6 源返回 `True`）。**但 `resolve(broker)` 本体未改**。
- 交互结果：`stage_broker_keys`（经 `_resolve_or_refuse`）拿到非 `None` 的合成 public `BrokerKeys` 并放入 `g.broker_login_keys`；到 `_commit_refusal` 执行 `current = resolve(broker)` 时，因公共源无 DB 保存 key 且 `.env` `BROKER_API_KEY` 为空，原生 `resolve` 仍返回 `None`，命中 `current is None` 分支 **100% 拒绝 commit**。即便后续 patch 使 `resolve` 对 6 源返回对象，也必须保证与 staged keys 的 4 个 key 字段完全一致（都是空串），digest 才会相等。
- `server.log` 实证（只读引用）：`Broker callback initiated for: cnhistory` → `Successfully connected broker: cnhistory` → 紧接 `Login to cnhistory not stored: Your CNHistory keys changed while this login was in progress. Nothing was stored. Log in again.`（时间戳 `06:06:14` 前后段）。结果 `session["logged_in"]` 永不置 True，`upsert_auth` 也不落库该源 token。
- 连带门禁边界（源码正读确认，不误扩大）：
  - `blueprints/custom_indicators.py` `index()`（`GET /custom-indicators/index.json`）与 `module(filename)`（`GET /custom-indicators/<path:filename>`）均挂 `@check_session_validity`，`logged_in=False` 时被门禁拦截（401/重定向），导致指标面板列表与指标模块源码无法经 `/custom-indicators/*` 获取。指标文件物理目录为 `_module_dir()`（`Path("strategies") / "indicators"`，相对后端 cwd `<释放根>/app`），文件名受 `_SAFE_NAME`（`^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\.js$`）限制。
  - `/charts` HTML 壳路由 `blueprints/react_app.py` `react_charts()` 本身无装饰器返回 200 HTML；但前端 `frontend/src/App.tsx` `<Route path="/charts" element={<Trading />} />`（`frontend/src/pages/Trading.tsx`）挂载后需请求 `/api/websocket/apikey`（`blueprints/websocket_example.py`）与 `/custom-indicators/*` 并同步会话状态，`logged_in=False` 时指标面板与实时行情链受阻，而 `/charts` 页面 HTML 本身不是被 401 拦截。
  - `/api/v1/*` 走 `apikey` 且蓝图 `csrf.exempt(api_v1_bp)`，不直接依赖 `session["logged_in"]`；但 `services/` 层 `get_auth_token_broker` 要求 DB 中有该用户有效 `auth_token`（由 commit 成功 `upsert_auth` 写入），commit 被拒时无有效券商 token，行情接口层会返回 403 `Invalid openalgo apikey`（另有 D 的 500 叠加）。
  - `app.py` `check_session_expiry` 在 `session.get("logged_in")` 为假时不按过期逻辑清 session，所以密码登录写入的 `session["user"]` 与 `get_session_status` 返回 `api_key` 的能力仍在，被卡的只是 `@check_session_validity` 保护的券商会话态接口。

**为什么不能用原生 UI 保存占位 key 或 `.env` 绕开（不改本体 .py 前提）**
- `blueprints/broker_config.py` `save_broker`（`PUT /credentials/<broker>`）计算 `used = {f["key"] for f in entry["fields"]}`：种子 `GUIDES` 补丁已把 5 公共源设为 `fields: ()`（`cngm` 有 `required: False` 的 GM Token/Account ID 字段，`cntqsdk` 为必填账号密码），故 5 公共源的 `used` 为空集，提交的任何 key 都被过滤为 `""`，随后因无有效内容返回 400；`database/broker_keys_db.py` `save_broker_keys(broker, values, redirect_url=None)` 同样拒绝空 `api_key` 落库。上游 `key_format_error(broker, api_key)` 对空 `api_key` 虽不报错，但无法越过空 `used` 与 DB 非空约束。因此「在原生设置页填占位 apikey」在当前合成配置下走不通，强行改 `.env` 假 key 更不合适（见下）。
- `.env` 写 `BROKER_API_KEY`：该变量是**全局唯一**共享 key，`env_broker` 会要求 `REDIRECT_URL` 指向某一家券商才生效，然后把这同一个假 key 应用到该券商 `BrokerKeys(source="env")` 并在 `_apply_unlocked` 时写进进程级环境变量，污染其它真正读取 `BROKER_API_KEY` 环境的券商模块，违背免 key 源的真实契约，不应采用。

**官方文档契约佐证**
- `https://docs.openalgo.in/connect-brokers/broker-configuration.md`（`curl.exe -sSL --max-time 15 -A "Mozilla/5.0"` 实测 HTTP 200）明确：
  - `.env` 与 DB key 优先级：「When `REDIRECT_URL` names a broker and `BROKER_API_KEY` is set in `.env`, that broker uses the `.env` keys first. Saved database keys serve the other brokers, and all brokers when `.env` selects none.」
  - 登录必须由 Select Broker 卡片服务端发起（10 分钟窗口）；`Sessions and Reconnection` 明确「Application sign-in and broker-token validity are separate」，并规定「A login begun before logout, password change or a change to its broker keys cannot complete afterward.」
  - 由此佐证：`_commit_refusal` 对「登录期间 keys 变更」的拒绝是上游安全契约本体，不能删除或短路；根因在种子让 staged keys 与 `resolve(broker)` 走了两套来源。

**种子侧最小改点锚点与合法归类（C）**
- 归类：**〈附录〉一合法改动第 3 类「硬编码冲突最小放行」**（上游 `resolve()` 中 `not stored.api_key` 即判无 key 的硬校验与免密钥公共/本地终端行情源冲突；符合〈附录〉四「原生 broker 链放行……在合成阶段处理，使原生 `/api/v1/*` 直接放行」）。种子侧四原则归类：转换承接中的最小硬编码放行（只作用于合成阶段展开副本的补丁脚本，不改吸收树、不改 OpenAlgo 本体构建链与 `requirements.txt`）。同时符合「同一值/状态只有一处推导」原则。
- 最小改点（种子 `scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes(app)` 内）：
  1. **把 6 免密钥源的公共兜底前移到 `resolve(broker)` 的 `stored` 为空分支**（合并或改写现有第 21 项 `replaceOnce`）：
     - 语义锚（OpenAlgo `utils/broker_keys.py`）：`resolve(broker)` 函数内 `stored = get_broker_keys(broker)` 之后的 `if stored is None or not stored.api_key:` 分支（原生体为 `return None`）。
     - 合成替换逻辑：在该 `if` 分支内先判断 `if broker in ("cngm", "cnhistory", "cnquotes", "binance", "okx", "bybit"):`，返回 `BrokerKeys(broker=broker, source="public", api_key="", api_secret="", api_key_market="", api_secret_market="", redirect_url=default_redirect_url(broker))`；不在名单内才 `return None`（原生 `stored.api_key` 非空返回 `source="saved"` 与 `.env` `env` 优先分支保持上游原样不动）。
     - 该 `BrokerKeys` 是纯确定性的（每次调用字段值完全相同），无随机数、无假凭据；`stage_broker_keys`、`_commit_refusal` 的 `resolve`/`keys_digest`、以及 `pin_keys_for` 读到的都是同一个非 `None` 且 digest 相同的对象。
  2. **回归 `_resolve_or_refuse` 与 `pin_keys_for` 的上游原文**：
     - 删除第 21 项对 `_resolve_or_refuse` 里 `if keys is None and broker in (...)` 的局部特判（改为在 `resolve` 内兜底后，`_resolve_or_refuse` 原生 `keys = resolve(broker)` 已不会为 6 源返回 `None`，原 `if keys is None: raise BrokerKeysRefused(...)` 对其它券商原样保留）。
     - 第 22 项 `pin_keys_for` 中的 `return broker in (...)` 特判可**删除（冗余删除）**：因 `resolve(broker)` 对 6 源已直接返回非 `None` 的 `BrokerKeys`，原生 `pin_keys_for` 拿到非空 keys 后自然沿后续正常分支返回 True；删掉特判后逻辑更短且无重复名单。
     - 保留第 23 项 `BrokerSelect.tsx` 按钮启用条件补丁（按钮 `configured` 仍由上游元数据决定，与 `resolve` 解耦）。
  3. 不需要改 `_commit_refusal`、`keys_digest`、`handle_auth_success`、`.env` 或 `broker_keys_db.py`；`publish_broker_keys` 对全空 key 字段在进程内只把已存在的 `BROKER_API_KEY` 等变量清掉（公共源插件本身不读这些变量），不写 `.env` 文件，因此不会反过来触发 `env_broker` 或污染其它券商 DB key 读取（DB `saved` 分支在 `broker != env_broker(env)` 时照旧读各券商自己的 DB 记录）。

### 8.4 未通项 D：`POST /api/v1/history` 500 根因与自定义指标原生取数链

**上游 `/api/v1/history` 鉴权分支与签名契约**
- `restx_api/data_schemas.py` `HistorySchema`：上游原生 7 字段为 `apikey = fields.Str(required=True, validate=validate.Length(min=1, max=256))`（**必填非空**）、`symbol`、`exchange`（`OneOf(VALID_EXCHANGES)`）、`interval`（`OneOf(SUPPORTED_INTERVALS)`，23 项周期，不含 `aggTrades`）、`start_date`/`end_date`（`fields.Date`）、`source`（默认 `"api"`，`OneOf(["api", "db"])`）。上游原生未声明 `data_type`（种子第 24 项合成补丁才加入可选 `data_type = fields.Str(required=False, validate=validate.OneOf(["bars", "aggTrades"]))`）。
- `restx_api/history.py` `History.post`：`history_schema.load(request.json)` 校验失败 `ValidationError` 返回 HTTP 400；成功提取参数后调用 `services/history_service.py` `get_history`；外层 `except Exception` 捕获未处理异常记 `logger.error("Unexpected error in history endpoint: ...")` 并返回 HTTP 500 `{"status": "error", "message": "An unexpected error occurred"}`。
- 上游 `services/history_service.py`：
  - 模块顶部已有全局导入 `from database.auth_db import get_auth_token_broker`。
  - 原生函数签名：`get_history(symbol, exchange, interval, start_date, end_date, api_key=None, auth_token=None, feed_token=None, broker=None, source="api", background=False)`（原生无 `data_type` 参数；种子第 27 项在末尾追加 `data_type: str | None = None`）。
  - 分支结构（种子插入的 `if data_type == "aggTrades":` 块位于 `source` 合法性检查之前）：先校验 `source` 属于 `{"api", "db"}`；`source == "db"` 提前走 `get_history_from_db(...)` 读本地 Historify/DuckDB 库，无数据返回 404 且**绝不自动回退券商 API**；`source == "api"` 下：
    - Case 1（`api_key` 提供且未同时直传 `auth_token`+`broker`，即 HTTP 外部调用唯一走法）：调 `get_auth_token_broker(api_key, include_feed_token=True)` 得 `(AUTH_TOKEN, FEED_TOKEN, broker_name)`，`AUTH_TOKEN is None` 返回 403 `"Invalid openalgo apikey"`。
    - Case 2（内部调用直接传 `auth_token and broker`，不经 HTTP `apikey`）：直接用该 `auth_token`/`broker`，不调 `get_auth_token_broker`。

**根因定性：不是上游原生缺陷，是种子第 28 项补丁字符串自造的 Python 局部变量遮蔽**
- `scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes` 第 28 项 `replaceOnce` 在 `services/history_service.py` `get_history` 中插入 `if data_type == "aggTrades":` 代码块，其替换字符串包含 `'        from database.auth_db import get_auth_token_broker\n' +` 这一行。
- Python 编译期作用域规则把函数体内任何位置的 `from ... import get_auth_token_broker` 编译为该函数的**局部变量绑定指令**，使 `get_auth_token_broker` 在整个 `get_history` 函数体内都成为局部变量（遮蔽模块顶部同名全局导入）。当普通 K 线请求（未传 `data_type` 或 `data_type == "bars"`）跳过该 `if` 块进入 Case 1 时，局部变量 `get_auth_token_broker` 尚未赋值，执行即抛 `UnboundLocalError: cannot access local variable 'get_auth_token_broker' where it is not associated with a value`，被 `History.post` 兜底转为 500。
- `server.log` 实证：`06:10:22` 及 `06:28:01` 起连续多次记录 `ERROR in history: Unexpected error in history endpoint: cannot access local variable 'get_auth_token_broker' where it is not associated with a value`（堆栈末端为 `UnboundLocalError`），时间上与指标面板自动重试拉 K 线吻合。

**原生参数/路径绕开排查结论（确认无法从请求侧绕开）**
- HTTP 请求侧：因 `HistorySchema` 强制 `apikey` 必填且长度 ≥1，HTTP 普通 K 线请求 100% 以非空 `api_key` 进入 Case 1，必然触发未赋值的局部变量引用，**不存在任何 body/query 参数可绕开该 `UnboundLocalError`**。
- `source="db"` 参数：虽在 Case 1 之前返回（且 `data_type` 不为 `"aggTrades"` 时不抛错），但它只查本地 Historify DuckDB，空库/未预下载区间直接返回 404，不会调用券商或 `cnhistory` 数据插件，不满足实时/历史行情与指标取数需求。
- Case 2（`auth_token`+`broker` 内部直传）：仅 Python 内部服务直接调 `get_history` 且不带 `api_key` 时可达，HTTP `/api/v1/history` 端点无此传参路径。
- 因此必须在合成补丁源头去掉局部遮蔽，不能靠改调用参数规避。

**自定义指标原生加载与取数链对 D、C、密码登录的依赖核对**
- 指标加载链（继承原生）：种子 `scripts/openalgo-miniapp.mjs` `customIndicatorPlugin` 把上游前端自定义指标模块加载处的动态 `import(urlOf(mod))` 替换为 `globalThis.__oaLoadCustomModule(urlOf(mod))`；`scripts/openalgo-miniapp-entry.tsx` 的 `w.__oaLoadCustomModule` 用桥 `fetch(url)` 拉取指标 JS 文本、转为 `Blob` URL 后动态 `import()`（宿主 `build_bridge_script` 编译 CSP `script-src` 含 `blob:`）。指标列表与源码 URL 分别指向 `/custom-indicators/index.json` 与 `/custom-indicators/<filename>`，由 `blueprints/custom_indicators.py` 从 `_module_dir()`（后端 cwd 下 `strategies/indicators/`）读取——种子指标经内置释放同步落位到该目录的机制本身成立，但这两个 HTTP 端点受 `@check_session_validity` 保护，要求 `logged_in=True`（依赖 C 完成券商登录 commit）。
- 指标取数链（走原生 `/api/v1/history`）：`crates/seams/edge/assets/openalgo/indicators/sixiang.js` 与 `qiankun.js` 内部 `fetchHistory` 先从 `/auth/session-status` 读取 `api_key` 缓存，再 POST `/api/v1/history`（body 带 `apikey`（有才带）、`symbol`、`exchange`、`interval`（`1d` 映射为 `D`）、`start_date`、`end_date`，**不传 `data_type`，默认 `source="api"`**）。
- 因此四象/乾坤与自定义指标面板完整走通同时依赖三件事：①用户已密码登录使 `/auth/session-status` 能返回 `api_key`（满足 `HistorySchema` 必填 `apikey`）；②C 修复且完成公共源/券商登录（`logged_in=True` 解开 `/custom-indicators/*` 的 `@check_session_validity`，且 DB 中存在该源有效 `auth_token` 使 `get_auth_token_broker` 通过校验）；③D 修复（去掉局部 `import` 使 Case 1 正常调用全局 `get_auth_token_broker` 不再 500）。三者同属一条链的不同层，缺一不可；`sixiang.js`/`qiankun.js` 源码与公式语义本身属保护面无需改动。

**最小改点与归类（D）**
- 归类：修正种子既有**第 3 类放行/定制合成补丁**中的错误插入语句（删除多余的一行局部 import 字符串，使既有定制分支复用模块顶部原生全局导入）；种子侧归类为**冗余删除 + 最小放行补丁修正**，不新增任何机制、不改 OpenAlgo 吸收树与本体构建链。
- 最小改点锚点：`scripts/openalgo-payload.mjs` → 函数 `patchOpenAlgoNativeDataRoutes(app)` → 目标文件 `'services/history_service.py'`、目标函数 `get_history`、插入 `if data_type == "aggTrades":` 分支的那一处 `replaceOnce`（7.2.1 表第 28 项）→ **删除替换字符串中 `'        from database.auth_db import get_auth_token_broker\n' +` 这一行拼接**（保留其下一行 `if not api_key or get_auth_token_broker(api_key)[0] is None:` 不变，此时它自然绑定模块顶部全局函数）。
- 上游 `services/history_service.py` 的模块顶部全局导入与 Case 1 原代码一字不改，其他调用 `get_history` 的原生模块（Historify、内部服务）也不受影响。

### 8.5 加密源可达性、环境 `SSL_CERT_FILE` 污染与后台同步边界

**现场证据与代码事实**
- 本机 shell 实测环境变量：`OPENSSL_DIR=C:\Program Files\PostgreSQL\17`、`OPENSSL_STATIC=1`、`SSL_CERT_FILE=C:\Program Files\LLVM\bin\steamtools-ca.pem`（非 Python/OpenSSL 默认 CA 束的外部注入路径）；隔离现场 `handoff.json` `launch_notes` 也记录外部启动器需先移除 `SSL_CERT_FILE` 等变量再启动 `openbitfun-desktop.exe`。
- `SSL_CERT_FILE` 影响已被隔离证据交叉印证：`evidence/history-cnhistory-direct.json` 在带该环境变量的进程环境中直连拉取出现 `ConnectError: [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: unable to get local issuer certificate (_ssl.c:1011)`；而在干净环境下 `evidence/cnhistory-native-probe.json` 真实拿到 `cnhistory` 行情（`000001.SH` `ltp` 3610.97、`600000.SH` `ltp` 11.58、`RB0.SHFE` `ltp` 2946.0 且 `oi` 为 1860104.0，`SH:600000:D` 返回真实 OHLCV bar）。`evidence/cnhistory-recent.json` 的报错是 `ValueError: Incomplete cnhistory history for ...`（`broker/cnhistory/api/data.py` `_covers_window` 严格区间覆盖保护抛错，不是 TLS 或鉴权错误，且请求日期窗口含未来/未收盘端点属请求区间与覆盖语义边界）。
- 种子启动脚本现有的环境清理（已存在）：
  - `crates/seams/edge/assets/openalgo/openalgo_start.py` `_clean_child_env(env)` 剔除 `SSL_CERT_FILE`、`SSL_CERT_DIR`、`REQUESTS_CA_BUNDLE`、`CURL_CA_BUNDLE`、`OPENSSL_DIR`、`OPENSSL_STATIC` 共 6 个变量：`supervise(port, host_pid, job_full_name, inst_token)` 传给子进程 `Popen` 的 `env` 经 `_clean_child_env` 处理，`run_child(port)` 入口也已对 `os.environ` 执行同一清洗（`cleaned_env = _clean_child_env(os.environ)` 后原地覆盖 `os.environ`），直跑 `--child` 入口同样不会继承外部 CA/OpenSSL 污染变量。`scripts/run-chain.mjs` `runChain` 的 `cleanHost` 环境清理中已剔除 `SSL_CERT_FILE`，覆盖构建链进程。
- 境外加密源在隔离现场的真实报错形态：`server.log` 记录 `Binance UM endpoint /fapi/v1/klines unreachable (timed out)`、`Bybit kline fallback failed: timed out`、`fapi.binance.com` 报 `[WinError 10061]` 积极拒绝、`api.bybit.com` 报 `[WinError 10061]`、`api.github.com` 报 `[SSL: UNEXPECTED_EOF_WHILE_READING]`。这些是 TCP 连接拒绝、网络层超时与连接中途 EOF（非 CA 证书链校验失败 `_ssl.c:1011 unable to get local issuer certificate`），指向本机到境外交易所 API 的网络出口被阻断/重置。

**原生备源机制与缺数据纪律（上游/种子已有，无需另建）**
- 种子 `_shared/binance_um.py` 已有内建回退：K 线/盘口/24hr 行情与 OI 实时快照在 `_is_source_outage` 且 `allow_fallback=True` 时按 Bybit（`BYBIT_BASES` 依次尝试 `https://api.bybit.com`、`https://api.bytick.com`）再备 OKX（OI 快照）回退并标注 `data_source`；`fetch_oi_history` 在 Binance REST 与官方 metrics 归档均不可用时经 `_fallback_oi_history` **整段窗口切单一备源 OI**（Bybit 优先、OKX 备），不拼接部分 Binance OI、不跨源差分、不补零。
- 本地 1m 库 OI 严格同源保护：`cnhistory/hist1m/sync_1m.py` 中本地历史库与快照写库的 `fetch_oi_history` / `_fapi_get("/fapi/v1/openInterest", ...)` 固定 `allow_fallback=False`（校验 `data_source` 为 `None` 或 `"binance"` 才写库），源不可达时只记 warning、桶 OI 保持 `NULL` 或原值，绝不把 Bybit/OKX OI 混入本地 Binance 序列制造假 `OI` 跳变。
- `cnhistory`/`cnquotes` 国内公共源本身在干净 TLS 环境下已实测可用（东财→腾讯/新浪回退链），C 修复完成原生登录 commit 后即可承接 `/api/v1/history` 原生行情与指标主链；境外加密源全部备源均不可达时如实抛 `RuntimeError`/返回失败，严禁伪造数据、补零或私改全局 hosts/代理。

**定性与种子侧最小方向**
- 境外源网络超时 / `WinError 10061`：**属本机网络/出口条件，非种子代码缺口**（本机条件），验收记录如实写明原因并在网络可达环境复测；种子回退链已经覆盖「主源不可达切可达官方备源」的需求设计，不能为了在本机强行出数而手搓数据源或伪造。
- `SSL_CERT_FILE`（及 `OPENSSL_DIR`/`OPENSSL_STATIC`）污染：现有 `_clean_child_env` 已在 `supervise` 子进程环境与 `run_child(port)` 入口双重剔除 6 个 CA/OpenSSL 变量，属已落地的种子「〈附录〉一第 2 类「原生入口最小兼容转换」/转换」保护，不触碰网络可达性事实，也不修改 OpenAlgo 本体源码。
- 附带事实：`openalgo_start.py` `run_child(port)` 在 `flask_app.db_ready.wait()` 后无条件调 `broker.cnhistory.hist1m.sync_1m.start_background()` 启动 1m/OI/aggTrades 后台归档；境外源不可达时该后台任务会持续按周期产生超时 warning 日志（属于种子自有启动脚本行为，不阻塞 Flask 请求线程，非 A–D 根因；后续如需减少不可达网络空转可另行按配置裁剪默认同步 symbol，不在本任务最小改点内）。

### 8.6 Windows 用户技能释放目录 `dirs::data_dir()` 与内置技能 hash 同步隔离契约

**原生源码契约（`openbitfun` 上游，commit `3dab058`）**
- 路径解析符号：`src/crates/assembly/core/src/infrastructure/app_paths/path_manager.rs` 的 `PathManager::user_skills_dir(&self) -> PathBuf`。
  - 非 ohos 且 `cfg!(target_os = "windows")` 分支执行 `dirs::data_dir().unwrap_or_else(|| PathBuf::from("C:\\ProgramData")).join(data_namespace()).join("skills")`（`data_namespace()` 即产品命名空间目录名 `openbitfun`）。
  - `dirs::data_dir()` 在 Windows 底层走系统 Known Folder API `SHGetKnownFolderPath(FOLDERID_RoamingAppData)`，返回真实 Windows 用户 Profile 的 Roaming AppData 目录（本机为 `C:\Users\Administrator\AppData\Roaming`），**不读取进程环境变量 `APPDATA`**，也**不受 OpenBitFun 自定义环境变量 `OPENBITFUN_USER_ROOT` / `OPENBITFUN_HOME` 影响**。
  - 对比 `PathManager::user_data_dir(&self)`（`self.user_root.join("data")`）与 `PathManager::miniapp_dir(&self, app_id: &str)`（`self.miniapps_dir().join(app_id)`，落在 `user_data_dir()` 下）：MiniApp 释放目录 `<user_root>/data/miniapps/openalgo` 随 `user_root`（可被 `OPENBITFUN_USER_ROOT` 重定向）变化，因此 `OPENBITFUN_USER_ROOT` 能隔离 MiniApp 释放与 `config/app.json`，但**隔离不了 Windows 用户技能目录 `user_skills_dir()`**。
- 内置技能同步符号：`src/crates/assembly/core/src/agentic/tools/implementations/skills/builtin.rs`（由同 crate 技能注册表 `skills/registry.rs` 调用）：
  - `pub fn builtin_skills_bundle_hash() -> &'static str { BUILTIN_SKILLS_BUNDLE_HASH }`：返回编译期 `build.rs` 依据内嵌 `BUILTIN_SKILLS_DIR` 目录内容生成的哈希常量 `BUILTIN_SKILLS_BUNDLE_HASH`。
  - `pub async fn ensure_builtin_skills_installed() -> OpenBitFunResult<()>`：取全局 `PathManager` 后调用私有 `ensure_builtin_skills_installed_at(&pm.user_skills_dir()).await`。
  - `async fn ensure_builtin_skills_installed_at(user_skills_root: &Path) -> OpenBitFunResult<()>`：目标为 `dest_root = user_skills_root.join(".system")`；先 `create_dir_all(user_skills_root)` 再 `acquire_install_lock(user_skills_root).await?` 加安装锁，读 manifest（`read_installed_manifest`，文件名为内置 manifest 常量名 `.manifest.json`），**仅当 `manifest.bundle_hash == builtin_skills_bundle_hash()` 成立时直接 `Ok(())` 提前返回**，否则走暂存安装并原子替换 `.system`。
  - 替换函数：`install_builtin_skills_to_staging(staging_root: &Path)` 把内嵌 `BUILTIN_SKILLS_DIR` 同步进独立 staging 目录并 `write_installed_manifest(staging_root)`；`publish_staged_skills(staging_root, dest_root)` 先把旧 `dest_root` 改名为同卷 `.previous` 备份目录再 rename 新目录落位，仅校验 `dest_root`（`.system` 自身）不得为 symlink（`metadata.file_type().is_symlink()` 时报 validation error），**不拦截父目录 `skills` 或上层目录为 junction/目录联接**（路径穿透正常发生）。

**首轮隔离实测事实与定性**
- 首轮隔离启动宿主时已设进程环境 `APPDATA=E:\lvpa-iso-45\appdata`、`OPENBITFUN_USER_ROOT=E:\lvpa-iso-45\user`，但日志仍在 `05:59:15` 记录向真实用户技能目录 `C:\Users\Administrator\AppData\Roaming\openbitfun\skills\.system`（经目录联接落在 `G:\C_Link\...`）执行内置技能同步（`installed=224, updated=0`）；对比执行前快照 `evidence/l0-system-before.txt`（`05:55:30` 快照）有 42 个文件内容/路径变化、9 个旧英文 `.md` 被中文 `.zh-CN.md` 替代、`.manifest.json` 重写。根因是种子内置中文技能包内容哈希与真实用户根原先安装的上游英文技能包哈希不同，触发了上游原生「hash 不一致即整包替换 `.system`」逻辑，而 `user_skills_dir()` 又无视 `APPDATA`/`OPENBITFUN_USER_ROOT` 直指真实用户目录。
- 定性：**上游原生路径解析与原生 hash 同步机制的行为 + 隔离环境仅设环境变量不足以隔离 Known Folder 的事实**，不是种子可以用「自写技能路径/自写加载器」绕过的缺口（自写技能加载器违反〈附录〉一原生接原生铁律）。本席与后续核对席均不得为「抹掉痕迹」去回滚或修改 L0 `.system` 目录。

**隔离验收与正式使用要点**
1. 隔离实跑要防写真实用户 `.system`，仅靠设置 `APPDATA` 与 `OPENBITFUN_USER_ROOT` 环境变量**无效**；应在隔离方案上避免触发 `ensure_builtin_skills_installed`（如不触发会调 `get_skill_configs({ forceRefresh: true })` 的原生技能刷新动作——注意种子 `crates/wiring/seams.json` 给 About 页加的本地资料入口 `openLocalGuideFolder` 内部会调用 `get_skill_configs({ forceRefresh: true })`，隔离验收中不要点击该入口，不打开触发强制刷新的技能管理页，不执行技能强制刷新命令）。若验收链路必经技能 registry 初始化且 bundle hash 未变则不会重复写；若 hash 不同则只能靠「接受其原生同步行为并如实披露」或调整隔离运行身份（专用 Windows 用户 Profile 才使 `SHGetKnownFolderPath` 真正落到独立用户根，但不可用普通环境变量模拟），不得手搓补丁改写 `dirs::data_dir()` 或跳过原生技能链。
2. 文档与验收报告提及「技能释放目录」时必须区分两类路径：MiniApp 与 `config/app.json` 在 `<user_root>/data/...` 与 `<user_root>/config/...`（随 `OPENBITFUN_USER_ROOT` 隔离）；内置技能释放根 `user_skills_dir()` 在 Windows 恒为 `dirs::data_dir()/openbitfun/skills`（不随 `APPDATA`/`OPENBITFUN_USER_ROOT` 隔离）。

### 8.7 合成落点、内嵌资产与重释放生效粒度汇总（供执行席选择构建方式）

以下基于 `scripts/sync-upstream.mjs` `expand()`/`compose()`、`scripts/absorbed-sources.mjs` `landAdapters()`、`scripts/openalgo-payload.mjs` `buildOpenAlgoRuntime()`/`inlineOpenAlgoMiniAppBundle()` 与 `crates/wiring/seams.json` 对 `src/miniapp/builtin.rs`、`src/miniapp/builtin/mod.rs` 及桌面打包输入补丁的正读（本席未执行任何构建、展开或脚本）：

1. **资产落盘与内嵌链**：
   - `expand()` 每次先删除并重建 `.lvpa`（`productRoot()`），`landAdapters()` 把种子 `crates/seams/edge/assets/openalgo/` 整体复制为内置 MiniApp 源资产目录 `.lvpa/src/crates/contracts/product-domains/src/miniapp/builtin/assets/openalgo`（含 `worker.js`、`locales.json`、`meta.json`、`openalgo_start.py`、`openalgo_stop.py`、`indicators/` 等）。
   - `landPayload()` 调 `buildOpenAlgoRuntime`：把 OpenAlgo 源码展开复制为 `.lvpa/resources/miniapps/openalgo/app` → 写入 `mergeEnvText` 后的 `.env` 与许可文件 → 拷入种子 `brokers/` → 执行 `patchOpenAlgoNativeDataRoutes(app)` 修改副本 `.py` → 在 `app/frontend` 内 `npm ci` 与 `npm run build` 生成 `frontend/dist` 并调用 `buildOpenAlgoMiniAppBundle` 生成 `miniapp-dist/ui.js` 与 `app.css`（`finally` 中**删除 `app/frontend/node_modules`**）→ 向 `frontend/dist/index.html` 注入静态简中 `agplTag`（这是浏览器直接访问后端网页时的标签，与 MiniApp 壳层 `ui.js` 无关）→ `landMiniAppDocs`。
   - `landSeams()` 末尾 `inlineOpenAlgoMiniAppBundle()` 把 `miniapp-dist/ui.js` 写入内置资产 `assets/openalgo/ui.js`、把 `app.css` 追加进 `style.css`，**随后删除 `miniapp-dist` 目录**，并调内部 `writeSeedStamp` 对内置 `assets/openalgo`（`bundle-assets`）与 `resources/miniapps/openalgo/app` 全树内容计算 sha256 写入 `assets/openalgo/seed-stamp.json`。
   - `seams.json` 对 `src/miniapp/builtin.rs` 的补丁：`BUILTIN_APPS` 中的 `meta_json`、`html`、`css`、`ui_js`、`worker_js` 全部由 `include_str!`/`include_bytes!` 在**编译 Rust 二进制时**内嵌；`builtin_content_hash` 对 `openalgo` 额外混入编译期 `include_str!` 的 `seed-stamp.json`。
2. **安装后重释放触发链**：
   - `seams.json` 对 `src/miniapp/builtin/mod.rs` 的补丁在 `ensure_runtime_synced` / `seed_bundle` 流程中（位于 `installed_marker` 跳过判断之前，每次确保内置应用就绪时均会执行）调用 `seed_openalgo_runtime(app_dir)`。
   - `seed_openalgo_runtime` 从宿主可执行文件旁 `<exe>/resources/miniapps/openalgo`（或 `../resources/miniapps/openalgo`；debug 构建下按 `CARGO_MANIFEST_DIR` 相对路径）读取随安装包分发的运行时源目录，与内置编译期 `seed-stamp.json` 及已释放目录的 `seed-stamp.json` 比对；不一致时经 `openalgo_sync_tree` 同步 `python/` 与 `app/`（跳过 `openalgo_user_path` 命中的用户数据：`.env*`、`db`/`data`/`log`/`logs`/`keys`/`strategies` 目录、`*.db` 与 WAL/日志等，且从不删除目标多余文件），并用编译期 `include_str!` 重写 `openalgo_start.py`/`openalgo_stop.py` 与指标 `sixiang.js`/`qiankun.js`、写入新 `seed-stamp.json`；MiniApp 的 `ui.js`/`worker.js` 则由原生内置 bundle 内容哈希变化触发重新释放 `source/` 与页面重载（`worker.js` 运行期由 `worker_host.js` 从释放的 `<app_dir>/source/worker.js` 加载）。
   - 桌面打包补丁已把 `.lvpa/resources/miniapps` 映射进安装包 `resources/miniapps`。
3. **对本任务 A/B/C/D 与 `openalgo_start.py` 改动的生效粒度结论**：
   - **A（`worker.js` + `entry.tsx`）与 B（`locales.json` + `entry.tsx`）**：`entry.tsx` 必须先经 Vite 打包成 `ui.js` 并内联到内置资产，`worker.js` 与 `ui.js` 均为 `include_str!` 编译进 Rust 可执行文件，且 `ui.js` 与 `worker.js` 所在目录参与 `seed-stamp.json` 哈希。**因此正常可交付链路必须重新生成内置资产与 `seed-stamp.json`、重新编译 Rust 桌面端并重新出安装包（重装后由原生哈希/stamp 机制触发重释放与前端刷新）**。仅在已展开的 `.lvpa/` 目录里手改 `entry.tsx` 或内置目录散文件、不重跑前端打包与 Rust 编译，改动不会进入已安装程序。
   - **C（`patchOpenAlgoNativeDataRoutes` 的 `broker_keys.py` 补丁）与 D（`patchOpenAlgoNativeDataRoutes` 的 `history_service.py` 补丁）**：只改变 `resources/miniapps/openalgo/app/` 下的 `.py` 副本，不改变 `ui.js`/`worker.js`，但同样改变 `writeSeedStamp` 对 `app` 树算出的 `seed-stamp.json`（`seed-stamp.json` 又参与 Rust `include_str!` 内嵌与 `builtin_content_hash`），且安装包携带的 `resources/miniapps/openalgo/app` 也随构建更新。因此走标准可交付链路同样是**重出安装包并重装**，重装后由 `seed_openalgo_runtime` 自动把新 `.py` 同步进已释放目录且保留用户 DB、`.env` 与策略。若改动 `openalgo_start.py` 本身，种子内置 `openalgo_start.py` 已由 `seed_openalgo_runtime` 用编译期 `include_str!` 同步，同样随重出安装包生效。
   - **不存在省事且合规的「零重出安装包、只替换 `.lvpa` 散文件」持久生效路径**：
     - `buildOpenAlgoRuntime` 结束时已删除 `app/frontend/node_modules`，`inlineOpenAlgoMiniAppBundle` 结束时已删除 `app/frontend/miniapp-dist`，`compose()` 结束时 `sweepWork()` 已删除 `.work` 取料源树；且 `patchOpenAlgoNativeDataRoutes`、`buildOpenAlgoMiniAppBundle`、`writeSeedStamp` 均未作为公开 CLI 导出。
     - 即便手工把补丁后的两个 `.py` 直接覆盖到已释放目录 `user/data/miniapps/openalgo/app/`（且仅在 seed-stamp 不变、不触发原生同步覆盖时才暂时存活），那也只是违反〈附录〉「任何席不在 `.lvpa`/释放目录就地改，重展开后仍存在的改动才是种子」原则的一次性手改，本任务亦明令禁止改动隔离现场。
     - 给后续收口上级（`LH-010`）的建议：实现席（`LH-105`）改完种子后，本路验收若要覆盖到安装包内嵌 `ui.js`/`worker.js` 与 `resources/miniapps` 资产，须由上级重跑标准链 `pnpm run expand` 后执行 `pnpm run desktop:build` 出安装包再做隔离重装验证（不存在跳过整链仍能同时更新 Rust 内嵌字符串与 `seed-stamp.json` 的合规 `.lvpa` 散文件替换法）；本侦察席按纪律未运行 `expand`/`desktop:build`/`desktop:dev`。
