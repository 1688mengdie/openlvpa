# 券商与数据源全景：选择、登录与合约搜索

OpenLVPA 的券商与行情源统一走 OpenAlgo 原生机制：自建定制插件位于合成后 `<MiniApp根>\app\broker\<名称>\`（种子内目录 `crates/seams/edge/assets/openalgo/brokers/<名称>` 在合成时拷入 `app/broker/`），与上游原生继承券商并存，通过原生 `/broker` 页面登录、原生会话分发与 `/api/v1/*` 接口对外服务。行情与历史请求严格按当前登录会话的券商分发到 `broker.<名称>.api.*` 插件契约，**不存在私有 HTTP 服务、私有数据源路由，也不存在已拆除的 `/api/v1/orderflow` 旁路**。

种子在合成阶段只做最小原生兼容转换：扩展 `utils/constants.py` 的 `VALID_EXCHANGES`（加入 `SH`、`SZ`、`BJ`、`SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX` 国内 9 所）与 `SUPPORTED_INTERVALS`（加入 `aggTrades` 供逐笔归档查询通过 schema 周期校验）；向 `VALID_BROKERS` 合并 7 家自建券商并清理旧模板残留的 `baostock`、`pytdx`、`tushare`、`stooq`、`finnhub`、`twelvedata`、`yfinance`、`moex`；前端交易所下拉（`FNO_CODES`、`FALLBACK_EXCHANGES`）补齐国内 9 所；为免 API Key 的 6 家公共/终端源补齐原生 `broker_keys` 免 key 放行、卡片 `configured` 状态、`GUIDES` 条目、`CALLBACK_START_BROKERS` 回调入口与 `brlogin` 回调分支，使全部 7 家点击原生 `Login with ...` 按钮即可进入原生回调完成登录。

## 1. 选择全景表（7 家自建定制源）

### 1.1 自建国内期货主力源

| 标识（broker） | 名称与定位 | 支持交易所 | 登录与凭据来源 | 关键依赖与特点 |
|:--|:--|:--|:--|:--|
| `cngm`（CNGM 掘金） | 掘金量化（Goldminer）行情与交易 | `SH`, `SZ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `INE`, `GFEX` | **免填 Key 直接登录**：自动读取本机掘金终端 `gmterm-serv` 的 `local_token()`；也可在 Broker Configuration 可选保存 GM Token（`api_key`）与资金账号 `account_id`（`api_secret`） | **依赖本机掘金终端 `gmterm-serv` 已运行并登录**；行情免 `account_id`，调用下单接口需已保存 `account_id`；主连与普通合约历史带真实 `oi`（缺值给 `null` 不补 0） |
| `cntqsdk`（TqSdk 天勤） | 天勤量化 TqSdk 期货交易（快期模拟或实盘） | `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE`（纯期货，不含沪深股票） | 在原生 Broker Configuration 页填 `TqSdk Account`（`api_key`）与 `TqSdk Password`（`api_secret`）后点登录 | 账号密码独立经 `TqAuth` 登录，**不需要掘金终端**；`.env` 中 `TQ_BROKER_ID`/`TQ_ACCOUNT_ID`/`TQ_ACCOUNT_PASSWORD` 三项齐全时走 `TqAccount` 实盘，否则走 `TqKq` 模拟；`delta` 采用实时盘口价差法估算并明确标注 |

### 1.2 国内公共行情源（免 key、只读）

| 标识（broker） | 定位与真实能力 | 支持交易所 | 登录方式 | 可用性边界 |
|:--|:--|:--|:--|:--|
| `cnhistory` | 中国 A 股与期货历史 K 线 + 本地缓存，兼加密 1m 历史库后台同步与 `aggTrades` 归档查询 | `SH`, `SZ`, `BJ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE`（及 `CRYPTO` 的 `aggTrades` 与本地加密 K 线） | **免 key**：直接点击 `Login with CNHistory`，登录时请求公共指数快照（如 `000001.SH`）做真实可用性握手 | 非交易柜台；公共行情缺失的 `oi` 给 `null` 不补 0；本地历史缓存独立存于 `app/db/cnhistory_klines.db` |
| `cnquotes` | 中国 A 股与期货免费实时行情与历史 K 线 | `SH`, `SZ`, `BJ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE` | **免 key**：直接点击 `Login with CNQuotes` 完成登录 | 免费公共行情源，盘中频率、限频与字段完整性以公共源为准；本地缓存独立存于 `app/db/cnquotes_klines.db`，不与 `cnhistory` 混写 |

### 1.3 加密公共行情源（`binance`、`okx`、`bybit`）

- 交易所代码统一为 `CRYPTO`。三家均为**公共只读行情源**：登录时请求各自公开服务器时间接口（Binance `/fapi/v1/time`、OKX `/api/v5/public/time`、Bybit `/v5/market/time`）确认可达，**不需要交易所 API Key/Secret，也不执行下单**（下单接口返回不支持错误，绝不伪造成功）。
- 原生数据通路走标准 `/api/v1/history`、`/api/v1/quotes` 等，由当前登录券商直接分发到对应插件 `BrokerData`：
  - **K 线历史与最新报价**：传标准周期（如 `1m`、`5m`、`15m`、`1h`、`4h`、`D`）。Binance 还会经后台 1m 同步把增量 1m 与 OI 持续落入本地 `crypto_1m.db`。
  - **持仓量 `OI` 历史与实时快照**：三家原生历史 OI 端点最小粒度均为 `5m`（没有原生 `1m` OI 端点），与实时快照来自同一交易所官方接口体系（如 Binance `/futures/data/openInterestHist` 与 `/fapi/v1/openInterest`），**严禁跨所拼接差分**。查询 `1m` K 线时，插件取**本交易所同源 `5m` OI** 序列，用 `bisect` 取不晚于每根 `1m` K 线时间的最近一条真实 OI 观测做步进对齐，并设 **30 分钟（1800 秒）陈旧上界**：早于首个真实观测或距最近观测超过 30 分钟的 K 线返回 `null`（`None`），**不插值、不补零、不跨周期硬凑**。合并后的真实非空 OI 会回写本地 `feed_klines` 供后续读取（冲突更新不把已有非空 OI 覆盖为 NULL）；写库前检查 `disk_ok` 磁盘安全闸（可用空间低于 `OPENALGO_MIN_FREE_GB`，默认 20 GiB，时跳过落盘但仍返回真实查询结果）。
  - **按需逐笔 `aggTrades` 归档**：以 `cnhistory` 券商会话调用 `POST /api/v1/history`，传 `"exchange": "CRYPTO"`、`"interval": "aggTrades"` 与起止日期，插件归档并查询本地 `agg_trades` 表；非 `CRYPTO` 传此周期会明确报错。归档受 `disk_ok` 磁盘安全闸（默认至少保留 20 GiB，可用 `OPENALGO_MIN_FREE_GB` 调整）保护。
  - **外网可达性**：Binance U 本位 REST 依次尝试 `https://fapi.binance.com` → `https://www.binance.com`；若当前所选加密源域名完全不可达，接口如实返回连接错误，由用户切到可达的加密源重新登录，**不会跨源偷换数据，也不生成假行情、假 OI 或假成交**。

### 1.4 上游原生继承券商

成品完整继承 OpenAlgo 上游原生券商插件目录（与上述 7 家定制插件并存于 `app/broker/`），常见的包括：`zerodha`、`upstox`、`angel`、`fyers`、`dhan`、`kotak`、`flattrade`、`shoonya`、`groww`、`aliceblue`、`coindcx`、`deltaexchange` 等。非附录点名的 8 个补充行情目录（`baostock`、`pytdx`、`tushare`、`stooq`、`finnhub`、`twelvedata`、`yfinance`、`moex`）已不在种子交付范围内。

> **统一边界声明**：以上上游原生继承插件保持上游原始代码与登录流程不变，**以各券商官方接口政策、开发者凭据与行情订阅权限可用性为准，本发行未逐一实测**。上游部分印度券商面向 `NSE`/`NFO`/`MCX` 等印度交易所代码；国内期货请优先使用 `cngm`、`cntqsdk`、`cnhistory`、`cnquotes`。

## 2. 三个核心国内期货源详解

### 2.1 掘金 `cngm`

1. **前置条件**：在 Windows 本机启动掘金终端，确认服务进程 `gmterm-serv` 正在运行且已登录掘金账号。
2. **免 key 一键登录**：卡片直接点击 `Login with CNGM 掘金`（或进入 `/broker/config` 为可选字段填写值）。未填 API Key 时 `_credentials()` 通过桥接调用 `local_token()` 读取本机终端真实 Token；显式保存的非空 Token 优先。
3. **死桥复用修复与 `account_id` 边界**：`gm_session.py` 识别桥接断连特征并重建会话。行情、K 线与 `oi` 查询不要求 `account_id`；原生下单需要明确资金账号，若未在 API Secret 字段保存 `account_id` 会返回明确的 400 提示，不会向空账户发单。
4. **真实持仓量与映射**：普通合约（如 `rb2410` → `SHFE.rb2410`）与主连（`RB0` ↔ `SHFE.RB0`）映射一致；历史与报价 `oi` 来自掘金真实返回，缺失时为 `null`。
5. **未启动掘金终端时的表现**：`authenticate_broker` 明确返回取 token 失败错误，**不会假登录成功**。排查顺序：先启动掘金终端并登录 → 检查 `gmterm-serv` 进程存在 → 回到 `/broker` 重新发起登录。

### 2.2 天勤 `cntqsdk`

1. **原生凭据保存与登录**：在 `/broker` 卡片或 `/broker/config` 找到 `TqSdk 天勤`，在 `TqSdk Account` 填天勤/快期用户名、`TqSdk Password` 填密码并 Save，再点 `Login with TqSdk 天勤`。登录时优先使用本次请求暂存的凭据（`BROKER_API_KEY`/`BROKER_API_SECRET`），未传时回退读取数据库中 `cntqsdk` 已保存的账号密码，传给 `TqAuth(username, password)` 鉴权，**完全不依赖掘金终端**。
2. **`TqKq` 模拟 vs `TqAccount` 实盘（关键配置在 `.env`）**：决定用模拟户还是实盘期货户的是 `app/.env` 中的三项环境变量：

   ```ini
   TQ_BROKER_ID=期货公司名称或经纪商ID
   TQ_ACCOUNT_ID=期货实盘资金账号
   TQ_ACCOUNT_PASSWORD=期货实盘交易密码
   ```

   - **三项都非空**：创建 `TqAccount(broker_id, account_id, account_password)`（**实盘账户**）。
   - **未全部填写（留空）**：创建 `TqKq()`，走**快期模拟账户**。
   - 修改 `app/.env` 后需重启 OpenAlgo MiniApp 后端使会话按新模式重建。新手务必先确认处于 `TqKq simulation` 且开启 Analyzer 再测试下单。
3. **合约主表与真实历史**：合约表来自官方 `tqsdk` 会话的 `query_quotes` 与 `query_symbol_info`（取真实 `volume_multiple`、`price_tick` 写入乘数与最小价位），不猜候选代码、不写死 `lotsize=1`、不清空全表，仅按 `(symbol, exchange)` upsert。历史 K 线时区按 `+08:00` 对齐 epoch；取数使用 tqsdk 底层 `set_chart`（单页 `view_width <= 10000`，配合 `focus_datetime`/`focus_position` 时间游标）逐页向更早历史翻页，游标严格递减，遇到空页、游标停滞或超时即停，不依赖专业版 `tq_dl` 的 `DataDownloader`/`get_kline_data_series`；免费版权限或服务端不再提供更早区间时如实返回已有真实区间，不补造数据。
4. **主动买卖 `delta` 的盘口价差估算**：上游 `tqsdk` 原生不提供全市场逐笔 `delta`/`side`，插件在 `_shared/delta_est.py` 按成交价与买一/卖一价差估算主动买卖方向，写入独立 WAL SQLite 库 `cn_delta_est.db`（默认 `<MiniApp根>\app\db\history_1m\cn_delta_est.db`），满足买卖量与成交量守恒（`delta = buy - sell`），并在结果中标注 `delta_source="quote_rule_estimated"`。**只累积在线会话之后的实时数据**，未在线时段 `delta` 为 `null`，绝不伪造更早历史或补 0。

### 2.3 `cnhistory` 与 `cnquotes` 的分工

- 两家均按原生当前登录券商直接分发，无跨券商强制路由。用户登录哪家，行情请求就调用哪家的 `BrokerData`。
- 两家支持查询具体月份合约（如 `rb2410`）与主连代码；针对 7 家自建源，合成转换让原生 `history`/`quotes`/`depth` service 仅校验 `exchange` 在 `VALID_EXCHANGES` 内而跳过全局 `SymToken` 必须先有合约行的前置拒绝（找不到合约仍由插件 `BrokerData` 返回真实错误），避免用户未先下载合约表时查不到具体合约，也避免多家共写 `SymToken` 互相覆盖串源。
- `cnhistory` 与 `cnquotes` 分别使用 `cnhistory_klines.db` 与 `cnquotes_klines.db` 独立缓存库（含来源命名空间键），新表 `oi` 列允许 `NULL` 且无 `DEFAULT 0`。

## 3. 本地 1m 历史库与磁盘契约

- 后台同步由 `openalgo_start.py` 直接调用 `broker.cnhistory.hist1m.sync_1m.start_background()` 启动 daemon 线程：启动后先 sleep **5 秒**跑首轮，之后每轮结束 sleep **60 秒**再跑下一轮。币安 U 本位官方 REST 客户端与 OI 历史接口公共函数统一在 `broker/_shared/binance_um.py`，不跨插件目录互相 import 私有模块。
- 落点目录由 `store.py` 的 `default_dir()` 决定：优先取环境变量 `OPENALGO_1M_DIR`；否则由 `DATABASE_URL`（默认 `sqlite:///db/openalgo.db`）推导出 `db/history_1m`，实际路径为 `<MiniApp根>\app\db\history_1m\`。
- 目录内两个主库文件：`crypto_1m.db`（加密 1m 数据）与 `cn_futures_1m.db`（国内期货 1m 数据）。表 `bars` 含 `open, high, low, close, volume, taker_buy_volume, open_interest` 字段，另有 `meta` 与 `agg_trades` 表，全部开启 WAL。天勤估算库 `cn_delta_est.db` 也在同一默认目录下。
- **重释放保留**：`app/db/` 在内置释放 `KEEP` 白名单中，升级重释放不会删除上述 1m 历史库与估算库。
- **手动补历史命令**：需切到 `app` 目录运行托管 Python：

  ```powershell
  cd "<MiniApp根>\app"
  & "<MiniApp根>\python\python.exe" -m broker.cnhistory.hist1m.download
  ```

## 4. 登录操作步骤（原生界面 + 会话机制）

1. **进入 Select Broker**：在 OpenAlgo 界面点 **Broker**（路径 `/broker`）。
2. **按需保存凭据**：7 家自建源中 6 家（`cngm`、`cnhistory`、`cnquotes`、`binance`、`okx`、`bybit`）免 key，可跳过本步直接点登录；只有 `cntqsdk` 必须在卡片或 `/broker/config` 填写 `TqSdk Account` 与 `TqSdk Password` 并 **Save**（`cngm` 如需指定 GM Token 或下单 `account_id` 也可在此选填）。密钥在服务端数据库中加密存储（由 `app/.env` 的 `API_KEY_PEPPER` 与 `FERNET_SALT` 派生 Fernet key 加密）。
3. **发起原生登录**：在 `/broker` 搜索插件名（如 `TqSdk` 或 `cntqsdk`），点击 **Login with ...** 主按钮。卡片对 7 家自建源均显示可登录主按钮而非强制 Configure 拦截；前端向 `/auth/broker/login` 发起请求后跳转本机 `/<broker>/callback`，回调分支调用插件 `authenticate_broker(None)`，经原生 `handle_auth_success` 加密入库并建立会话。
   - MiniApp `srcdoc` 桥内回调通过 fetch 完成，完成后桥默认导航回 `/broker`（券商卡片已同步显示已连接状态）；此时若再次点击该券商 `Login with ...`，原生接口直接返回 `{"url":"/dashboard"}`，即可正常进入 Dashboard。会话建立与鉴权数据均已在回调中原生写入，不受影响。
4. **10 分钟安全窗口**：OpenAlgo 服务端一次性登录状态必须在 **10 分钟内**消费；超时或重复打开旧链接报 `BrokerLoginRefused` 时，回 `/broker` 重新点一次登录即可。
5. **合约主表与查询**：登录成功后上游原生 `start_master_contract_for_login` 会在后台线程拉取该券商合约表（失败只记录下载状态，不影响已建立的会话）。同时 7 家自建源支持未下载完合约表时直接查询具体合约代码。

> **单会话与切换规则**：一个 OpenAlgo 实例同一时刻只维持**一个活跃券商会话**（凭据可保存多套）。切换到另一券商前，先停止相关实盘策略/自动化任务；切换失败时旧连接保持有效。

## 5. 合约搜索方法

- **界面入口**：在 `/charts` 顶部工具栏点击合约名称打开符号搜索框，或在 Watchlist 添加符号搜索。合约表就绪前也可按插件 `symbol` 格式直接输入代码与对应交易所（如 `SHFE` + `rb2410`、`CRYPTO` + `BTCUSDT`）。
- **MCP 工具（供 Agent 调用）**：`search_instruments`、`get_symbol_info`、`get_available_intervals`、`get_quote`/`get_multi_quotes`。确保 MCP 读取的 `openalgo-runtime.json` `port` 与当前运行实例一致，且当前会话已登录目标券商。

## 常见卡点与下一步

- 掘金登录报取本地 token 失败：启动掘金终端并登录，确认 `gmterm-serv` 在运行后重试，或在 `/broker/config` 显式粘贴有效 GM Token。
- 天勤提示未配置凭据：在 `/broker/config` 给 `TqSdk 天勤` 保存 `TqSdk Account` 与 `TqSdk Password` 后再登录；想切回模拟但仍在实盘模式时，检查 `app/.env` 是否残留 `TQ_BROKER_ID`/`TQ_ACCOUNT_ID`/`TQ_ACCOUNT_PASSWORD` 三行，清空后重启 MiniApp。
- 保证金接口返回「不支持」：7 家自建定制源均未提供原生 `calculate_margin_api` 柜台保证金试算实现，`/api/v1/margin` 会按上游契约返回明确的 501 不支持错误，不会伪造保证金数值。
- 下一步：登录好数据源后，阅读 [指标与图表](indicators-and-charts.md) 加载 K 线、四象与乾坤指标；或阅读 [模拟盘与 Analyzer](paper-trading-and-analyzer.md) 练习模拟下单。

- [免责声明](../../DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
