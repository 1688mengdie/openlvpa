# 券商与数据源全景：选择、登录与合约搜索

OpenLVPA 的券商与行情源统一走 OpenAlgo 原生机制：自建定制插件位于合成后 `<MiniApp根>\app\broker\<名称>\`（种子内目录 `crates/seams/edge/assets/openalgo/brokers/<名称>` 在合成时拷入 `app/broker/`），与上游原生继承券商并存，通过原生 `/broker` 页面登录、原生会话分发与 `/api/v1/*` 接口对外服务。行情与历史请求严格按当前登录会话的券商分发到 `broker.<名称>.api.*` 插件契约，**不存在私有 HTTP 服务、私有数据源路由，也不存在已拆除的 `/api/v1/orderflow` 旁路**。

种子在合成阶段只做最小硬编码冲突转换（`scripts/openalgo-payload.mjs` `patchOpenAlgoNativeDataRoutes` 共 28 处精确替换，其余全部继承上游）：扩展 `utils/constants.py` 的 `VALID_EXCHANGES`（加入 `SH`、`SZ`、`BJ`、`SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX` 国内 9 所）与 `CRYPTO_BROKERS`（加入 `binance`、`okx`、`bybit`），并把国内期货交易所加入 `FNO_EXCHANGES`；`SUPPORTED_INTERVALS` 保持上游原生周期不变（不含 `aggTrades`，`/api/v1/history` 的 `interval` 只接受原生 K 线周期；另在 `HistorySchema` 增补可选 `data_type` 参数用于逐笔查询，见下文）；向 `app/.env` 合并 `VALID_BROKERS` 7 家自建券商（剔除 `.sample.env` 的 `FLASK_PORT`/`REDIRECT_URL` 占位行，把 4 个 `YOUR_BROKER_...` 占位值置为空字符串）；前端交易所下拉与合约类型映射（`FNO_CODES`、`FALLBACK_EXCHANGES`、期货 `F_AND_O_EXCHANGES`、`is_future`、`instrumenttype` 过滤等）补齐国内期货；`utils/broker_keys.py` 补齐 7 源显示名、`GUIDES` 配置向导与 4 个国内源 `_never_expires`，并对 6 个免 key 源（`cngm`、`cnhistory`、`cnquotes`、`binance`、`okx`、`bybit`）在 `resolve` 无保存密钥时允许进入本次登录上下文（`resolve` 函数本体不改），前端 `BrokerSelect.tsx` 同样对这精确 6 个 ID 在未 `configured` 时直接放行登录按钮。登录回调、会话表 `SymToken` 与 `/api/v1/*` 分发全部走原生机制，无 `mcpserver.py` 或私有接口补丁。

## 1. 选择全景表（7 家自建定制源）

7 家自建插件各自 `plugin.json` 声明的 `broker_type` 分两类，沿用上游 OpenAlgo 对该字段的产品类型语义（影响前端默认产品类型、合约表分类与持仓/保证金展示口径，不改变插件本身的接口路由）：

- `"IN_stock"`：`cngm`、`cntqsdk`、`cnhistory`、`cnquotes`（国内证券/期货柜台分类，与上游 A 股券商分类对齐；其中 `cntqsdk` 仅提供国内期货交易所，`cngm` 与公共源覆盖期货 6 所，部分含沪深现货）。
- `"crypto"`：`binance`、`okx`、`bybit`（加密货币交易所分类，对应交易所代码 `CRYPTO`）。


### 1.1 自建国内期货主力源

| 标识（broker） | 名称与定位 | 支持交易所 | 登录与凭据来源 | 关键依赖与特点 |
|:--|:--|:--|:--|:--|
| `cngm`（CNGM 掘金） | 掘金量化（Goldminer）行情与交易 | `SH`, `SZ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `INE`, `GFEX` | **免填 Key 直接登录**：自动读取本机掘金终端 `gmterm-serv` 的 `local_token()`；也可在 Broker Configuration 可选保存 GM Token（`api_key`）与资金账号 `account_id`（`api_secret`） | **依赖本机掘金终端 `gmterm-serv` 已运行并登录**；行情免 `account_id`，调用下单接口需已保存 `account_id`；主连与普通合约历史带真实 `oi`（缺值给 `null` 不补 0） |
| `cntqsdk`（TqSdk 天勤） | 天勤量化 TqSdk 期货交易（快期模拟或实盘） | `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE`（纯期货，不含沪深股票） | 在原生 Broker Configuration 页填 `TqSdk Account`（`api_key`）与 `TqSdk Password`（`api_secret`）后点登录 | 账号密码独立经 `TqAuth` 登录，**不需要掘金终端**；`.env` 中 `TQ_BROKER_ID`/`TQ_ACCOUNT_ID`/`TQ_ACCOUNT_PASSWORD` 三项齐全时走 `TqAccount` 实盘，否则走 `TqKq` 模拟；`delta` 采用实时盘口价差法估算并明确标注 |

### 1.2 国内公共行情源（免 key、只读）

| 标识（broker） | 定位与真实能力 | 支持交易所 | 登录方式 | 可用性边界 |
|:--|:--|:--|:--|:--|
| `cnhistory` | 中国 A 股与期货历史 K 线 + 本地缓存，兼加密 1m 历史库后台同步与本地 `agg_trades` 逐笔成交归档 | `SH`, `SZ`, `BJ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE`（另后台同步 `CRYPTO` 本地 1m K 线与逐笔成交归档供本地读取） | **免 key**：直接点击 `Login with CNHistory`，登录时请求公共指数快照（如 `000001.SH`）做真实可用性握手 | 非交易柜台；公共行情缺失的 `oi` 给 `null` 不补 0；本地历史缓存独立存于 `app/db/cnhistory_klines.db` |
| `cnquotes` | 中国 A 股与期货免费实时行情与历史 K 线 | `SH`, `SZ`, `BJ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE` | **免 key**：直接点击 `Login with CNQuotes` 完成登录 | 免费公共行情源，盘中频率、限频与字段完整性以公共源为准；本地缓存独立存于 `app/db/cnquotes_klines.db`，不与 `cnhistory` 混写 |

### 1.3 加密公共行情源（`binance`、`okx`、`bybit`）

- 交易所代码统一为 `CRYPTO`。三家均为**公共只读行情源**：登录时请求各自公开服务器时间接口（Binance `/api/v3/time`、OKX `/api/v5/public/time`、Bybit `/v5/market/time`）确认可达，握手通过后返回 `"public-no-auth"` 作为上游会话 `auth` 列非空兼容值，**不需要交易所 API Key/Secret，也不执行下单**（`cnhistory`/`cnquotes` 登录握手同样真实请求公共行情如 `000001.SH` 快照）（下单接口返回不支持错误，绝不伪造成功）。
- 原生数据通路走标准 `/api/v1/history`、`/api/v1/quotes` 等，由当前登录券商直接分发到对应插件 `BrokerData`：
  - **K 线历史与最新报价**：传标准周期（如 `1m`、`5m`、`15m`、`1h`、`4h`、`D`）。Binance 还会经后台 1m 同步把增量 1m 与 OI 持续落入本地 `crypto_1m.db`。
  - **持仓量 `OI` 历史与实时快照**：三家原生历史 OI 端点最小粒度均为 `5m`（没有原生 `1m` OI 端点），与实时快照来自同一交易所官方接口体系（如 Binance `/futures/data/openInterestHist` 与 `/fapi/v1/openInterest`），**严禁跨所拼接差分**。查询 `1m` K 线时，插件取**本交易所同源 `5m` OI** 序列，用 `bisect` 取不晚于每根 `1m` K 线时间的最近一条真实 OI 观测做步进对齐，并设 **30 分钟（1800 秒）陈旧上界**：早于首个真实观测或距最近观测超过 30 分钟的 K 线返回 `null`（`None`），**不插值、不补零、不跨周期强行填充**。合并后的真实非空 OI 会回写本地 `feed_klines` 供后续读取（冲突更新不把已有非空 OI 覆盖为 NULL）；写库前检查 `disk_ok` 磁盘安全闸（可用空间低于 `OPENALGO_MIN_FREE_GB`，默认 20 GiB，时跳过落盘但仍返回真实查询结果）。
  - **逐笔成交 `aggTrades` 归档与读取（非 K 线 `interval` 周期）**：`SUPPORTED_INTERVALS` 为上游原生 23 项周期，`POST /api/v1/history` **不接受 `interval="aggTrades"`**，但支持可选参数 `data_type="aggTrades"`（默认 `"bars"` 走原生 K 线逻辑）。逐笔成交由本地 Python 后台归档函数（`archive_agg_trades`/`archive_agg_trades_range`，受 `sync_1m` 调度与 `disk_ok` 磁盘安全闸保护，默认至少保留 20 GiB 可用空间，可用 `OPENALGO_MIN_FREE_GB` 调整）写入 `crypto_1m.db` 的 `agg_trades(symbol, trade_id, ts, price, qty, is_buyer_maker)` 表。HTTP 读取调用原生 `POST /api/v1/history`，请求体传有效 `apikey`、`symbol`、`exchange`（如 `CRYPTO`）、合法 `interval`（如 `"5m"`，须通过 `SUPPORTED_INTERVALS` 校验但不用于逐笔分桶）、`start_date`/`end_date`（`YYYY-MM-DD`，按 UTC 日界转毫秒区间）与 `"data_type": "aggTrades"`，后端先验 Key（无效 403）再调 `broker.cnhistory.hist1m.read.get_agg_trades` 按需归档后返回逐笔 records JSON。本地 Python 侧可用 `broker.cnhistory.hist1m.read.get_agg_trades(symbol, start_ms, end_ms, root=None)`（先 `archive_agg_trades_range` 归档再读）或 `query_agg_trades(symbol, start_ms=None, end_ms=None, root=None, limit=None)`（仅读已归档数据）：`symbol` 传 `"BTCUSDT"` 等交易所原生代码，`start_ms`/`end_ms` 为毫秒；返回 `timestamp` 秒级、OHLC 均为该笔成交价、`volume=qty`、`oi=None`、`side` 由 `is_buyer_maker` 推出 `buy`/`sell`，无归档时返回带列空 DataFrame。全程使用原生路由与本地模块函数，无私有 HTTP 旁路。
  - **外网可达性与备源回退**：Binance U 本位 REST 主域名 `FAPI_BASES` 仅为 `https://fapi.binance.com`，历史日 zip 归档镜像 `ARCHIVE_UM_MIRRORS` 为 `data.binance.vision` 及其官方 S3 镜像；HTTP 请求统一走全局共享 `utils.httpx_client.get_httpx_client()`，无独立 `requests.Session`。当 Binance UM 接口发生连接异常、超时或 HTTP 401/403/429/451/5xx 源故障时，`_shared/binance_um.py` `fapi_get` 自动回退 Bybit 公共端点（`api.bybit.com`→`api.bytick.com`）：K 线取 `/v5/market/kline`（主动买量未知置 `None` 不伪造）、24h 行情取 `/v5/market/tickers`、盘口取 `/v5/market/orderbook`、OI 快照先 Bybit `/v5/market/open-interest` 再备 OKX `/api/v5/public/open-interest`（响应带 `data_source` 标明来源）；普通参数 4xx 错误不回退直接抛错，全部备源失败抛 `RuntimeError`。OI 历史 `fetch_oi_history` 在 Binance REST 与官方 metrics 归档数据不足时**整段窗口一次性切单一备源 OI**（Bybit `/v5/market/open-interest` 优先，OKX `/api/v5/rubik/stat/contracts/open-interest-history` 备），不与部分 Binance OI 拼接、不跨源差分、不补零。合约表 `sync_crypto_perp_contracts` 在 Binance `exchangeInfo` 失败或为空时依次回退 Bybit `instruments-info` 与 OKX `instruments`（回退来源标记各自 `brexchange` 且 `prune_crypto=False` 保护 Binance 存量）。独立 `okx`/`bybit` 插件自身域名仍固定为 `https://www.okx.com` 与 `https://api.bybit.com`，仅 Binance 共享取数层发生上述故障时触发备源承接，绝不伪造行情、OI 或成交。

### 1.4 上游原生继承券商

成品完整继承 OpenAlgo 上游原生券商插件目录（与上述 7 家定制插件并存于 `app/broker/`），常见的包括：`zerodha`、`upstox`、`angel`、`fyers`、`dhan`、`kotak`、`flattrade`、`shoonya`、`groww`、`aliceblue`、`coindcx`、`deltaexchange` 等。非附录点名的 8 个补充行情目录（`baostock`、`pytdx`、`tushare`、`stooq`、`finnhub`、`twelvedata`、`yfinance`、`moex`）已不在种子交付范围内。

> **统一边界声明**：以上上游原生继承插件保持上游原始代码与登录流程不变，**以各券商官方接口政策、开发者凭据与行情订阅权限可用性为准，本发行未逐一实测**。上游部分印度券商面向 `NSE`/`NFO`/`MCX` 等印度交易所代码；国内期货请优先使用 `cngm`、`cntqsdk`、`cnhistory`、`cnquotes`。

## 2. 三个核心国内期货源详解

### 2.1 掘金 `cngm`

1. **前置条件**：在 Windows 本机启动掘金终端，确认服务进程 `gmterm-serv` 正在运行且已登录掘金账号。
2. **免 Key 直接登录与凭据优先级**：`GUIDES` 中 `cngm` 的 `api_key`（标签 `GM Token`）与 `api_secret`（标签 `GM Account ID`）均 `required: False`，卡片可直接点击登录。`cngm/api/auth_api.py` `_credentials()` 先读环境变量与数据库 `api_key`/`api_secret`：已保存非空 GM Token 优先使用（`api_secret` 存 `account_id`）；未填 `api_key` 时自动通过 `gm_session.local_token()` 读取本机掘金终端 Token；`api_secret` 为空或为 `"market-only"` 时按纯行情会话处理（`account_id=None`）。
3. **死桥复用修复与 `account_id` 边界**：`gm_session.py` 识别桥接断连特征并重建会话。行情、K 线与 `oi` 查询不要求 `account_id`；原生下单需要明确资金账号，若未在 API Secret 字段保存 `account_id` 会返回明确的 400 提示，不会向空账户发单。
4. **真实持仓量与映射**：普通合约（如 `rb2410` → `SHFE.rb2410`）与主连（`RB0` ↔ `SHFE.RB0`）映射一致；历史与报价 `oi` 来自掘金真实返回，缺失时为 `null`。
5. **未启动掘金终端时的表现**：`authenticate_broker` 明确返回取 token 失败错误，**不会假登录成功**。排查顺序：先启动掘金终端并登录 → 检查 `gmterm-serv` 进程存在 → 回到 `/broker` 重新发起登录。

### 2.2 天勤 `cntqsdk`

1. **原生凭据保存与登录（`cntqsdk` 不在免 key 名单）**：`cntqsdk` 的 `GUIDES` 中 `api_key` 标签为 `TqSdk Account`（`required: True`）、`api_secret` 标签为 `TqSdk Password`（`required: True`），`sign_in` 为 `"saved_keys"`。必须先在 **Broker Configuration** 页（`/broker/config` 或卡片配置入口）把天勤/快期账号填入 `api_key`（上游 `save_broker_keys` 要求 `api_key` 非空）、密码填入 `api_secret` 并 **Save** 保存，再点登录按钮。登录时 `auth_api.py` `_credentials()` 优先读取环境变量/请求传入的 `BROKER_API_KEY`/`BROKER_API_SECRET`，未传时读取数据库中 `cntqsdk` 已保存的 `api_key`/`api_secret`，传给 `TqAuth(username, password)` 鉴权，**完全不依赖掘金终端**。
2. **`TqKq` 模拟 vs `TqAccount` 实盘（关键配置在 `.env`）**：决定用模拟户还是实盘期货户的是 `app/.env` 中的三项环境变量：

   ```ini
   TQ_BROKER_ID=期货公司名称或经纪商ID
   TQ_ACCOUNT_ID=期货实盘资金账号
   TQ_ACCOUNT_PASSWORD=期货实盘交易密码
   ```

   - **三项都非空**：创建 `TqAccount(broker_id, account_id, account_password)`（**实盘账户**）。
   - **未全部填写（留空）**：创建 `TqKq()`，走**快期模拟账户**。
   - 修改 `app/.env` 后需重启 OpenAlgo MiniApp 后端使会话按新模式重建。新手务必先确认处于 `TqKq simulation` 且开启 Analyzer 再测试下单。
3. **合约主表与真实历史**：合约表来自官方 `tqsdk` 会话的 `query_quotes` 与 `query_symbol_info`（取真实 `volume_multiple`、`price_tick` 写入乘数与最小价位），不推测候选代码、不写死 `lotsize=1`、不清空全表，仅按 `(symbol, exchange)` upsert。历史 K 线时区按 `+08:00` 对齐 epoch；取数使用 tqsdk 底层 `set_chart`（单页 `view_width <= 10000`，配合 `focus_datetime`/`focus_position` 时间游标）逐页向更早历史翻页，游标严格递减，遇到空页、游标停滞或超时即停，不依赖专业版 `tq_dl` 的 `DataDownloader`/`get_kline_data_series`；免费版权限或服务端不再提供更早区间时如实返回已有真实区间，不补造数据。
4. **主动买卖 `delta` 的盘口价差估算**：上游 `tqsdk` 原生不提供全市场逐笔 `delta`/`side`，插件在 `_shared/delta_est.py` 按成交价与买一/卖一价差估算主动买卖方向，写入独立 WAL SQLite 库 `cn_delta_est.db`（默认 `<MiniApp根>\app\db\history_1m\cn_delta_est.db`），满足买卖量与成交量守恒（`delta = buy - sell`），并在结果中标注 `delta_source="quote_rule_estimated"`。**只累积在线会话之后的实时数据**，未在线时段 `delta` 为 `null`，绝不伪造更早历史或补 0。

### 2.3 `cnhistory` 与 `cnquotes` 的分工

- 两家均按原生当前登录券商直接分发，无跨券商强制路由。用户登录哪家，行情请求就调用哪家的 `BrokerData`。
- 两家共享的基础取数与合约实现收敛在 `app/broker/_shared/cn_common.py`（`from broker._shared.cn_common import ...`），通过参数 `db_name` 分别指定 `cnhistory_klines.db` 与 `cnquotes_klines.db` 保持两库隔离。
- 两家支持具体月份期货合约与主连代码；**原生合约表校验 `validate_symbol_exchange` 正常生效（未做任何跳过补丁）**：该函数只对 `exchange` 做 `upper()` 转换，对 `symbol` **大小写敏感**。请先下载主合约表，并严格按合约表中的 `symbol` 原样传参（例如 CZCE 为 3 位年月大写合约如 `CF601`，其它期货所为小写品种加 4 位年月如 `rb2606`，不要自行改成大写 `RB2606`）。
- `cnhistory` 与 `cnquotes` 分别使用 `cnhistory_klines.db` 与 `cnquotes_klines.db` 独立缓存库（含来源命名空间键），新表 `oi` 列允许 `NULL` 且无 `DEFAULT 0`。

## 3. 主合约下载、本地 1m 历史库与磁盘契约

- **主合约表补全与入库**：`master_contract_download` 在原生产物基础上补齐具体月份期货合约（CZCE 3 位年月如 `CF601`、其它所小写品种+4 位年月如 `rb2606`），统一调用 `upsert_contracts(rows, prune_crypto=False)` 入库并 `clear_cache()`；国内合约入库永不删除 `CRYPTO` 行。`cnhistory` 额外执行 `sync_crypto_perp_contracts` 同步 Binance UM USDT 永续 `PERPFUT` 合约行：**仅当成功拉到非空 exchangeInfo 时**才以 `prune_crypto=True` 清理已下架的 `PERPFUT` 行；外网不可达导致拉取失败只记 warning，不影响国内主合约下载结果。


- 后台同步由 `openalgo_start.py` 直接调用 `broker.cnhistory.hist1m.sync_1m.start_background()` 启动 daemon 线程：启动后先 sleep **5 秒**跑首轮，之后每轮结束 sleep **60 秒**再跑下一轮。币安 U 本位官方 REST 客户端与 OI 历史接口公共函数统一在 `broker/_shared/binance_um.py`，不跨插件目录互相 import 私有模块。
- 落点目录由 `store.py` 的 `default_dir()` 决定：优先取环境变量 `OPENALGO_1M_DIR`；否则由 `DATABASE_URL`（默认 `sqlite:///db/openalgo.db`）推导出 `db/history_1m`，实际路径为 `<MiniApp根>\app\db\history_1m\`。
- 目录内两个主库文件：`crypto_1m.db`（加密 1m 数据）与 `cn_futures_1m.db`（国内期货 1m 数据）。表 `bars` 含 `open, high, low, close, volume, taker_buy_volume, open_interest` 字段，另有 `meta` 与 `agg_trades` 表，全部开启 WAL。天勤估算库 `cn_delta_est.db` 也在同一默认目录下。
- **重释放保留**：`app/db/` 在内置释放 `KEEP` 白名单中，升级重释放不会删除上述 1m 历史库与估算库。
- **手动补历史命令**：需切到 `app` 目录运行托管 Python：

  ```powershell
  cd "<MiniApp根>\app"
  & "<MiniApp根>\python\python.exe" -m broker.cnhistory.hist1m.download
  ```

## 4. 登录操作步骤与外部 OAuth 闭环（原生界面 + 会话机制）

7 家自建源均调用上游原生 `/auth/broker/login`（前端 `startSignIn`/`startBrokerLogin`）并走原生 `blueprints/brlogin.py` `_broker_callback` 的通用分支（7 家 `authenticate_broker(code=None)` 均返回 `(auth_token, error_message)` 二元组；回调要求 OpenAlgo `session["user"]` 与 pending login nonce，`login_url` 缺省回退 `/<broker>/callback`），认证成功后经原生 `handle_auth_success`/`upsert_auth` 把 token 加密写入数据库。

### 4.1 7 家自建源按登录方式分三组

1. **6 家免 Key 直接登录源（`cngm`、`cnhistory`、`cnquotes`、`binance`、`okx`、`bybit`）**
   - 前端 `BrokerSelect.tsx` 对精确这 6 个 ID 判断 `broker.configured || [...6个ID].includes(broker.id)`，即使尚未保存 `api_key` 也显示可点击的登录主按钮；后端 `utils/broker_keys.py` `_resolve_or_refuse` 与 `pin_keys_for` 在这 6 个源 `resolve` 不到已保存密钥时返回空 `BrokerKeys` 仅作本次登录上下文放行（`resolve` 函数本体未改，`pin_keys_for` 的跨券商 pin 仍按原生规则拒绝）。
   - 在 `/broker`（**Broker**）页点对应 **Login with ...** 按钮即可发起登录。注意单次登录请求必须在 **10 分钟**有效期内完成回调；超时或重复打开旧链接报 `BrokerLoginRefused` 时，回 `/broker` 重新点一次登录。
2. **`cntqsdk` 天勤（需先保存账号密码，`sign_in: "saved_keys"`）**
   - 在 `/broker` 搜索 `TqSdk` 或打开 **Broker Configuration**（`/broker/config`），在 `TqSdk Account` 填天勤/快期账号、`TqSdk Password` 填密码并点 **Save**（上游 `save_broker_keys` 要求 `api_key` 非空，数据库中以 `.env` 的 `API_KEY_PEPPER`/`FERNET_SALT` 派生密钥加密保存）。
   - 保存后回 `/broker` 点 `Login with ...`：页面通过桥向 `/auth/broker/login` 提交，后端从数据库读取保存的 `api_key`/`api_secret` 完成 `TqAuth` 登录并回调建立会话。
3. **5 个公共行情源的握手语义**：`cnhistory`、`cnquotes` 登录时请求公共指数行情快照，`binance`/`okx`/`bybit` 请求各自官方服务器时间接口；真实可达握手通过后才返回 `"public-no-auth"` 占位凭据完成会话建立，不可达时如实返回连接错误，不伪造已连接。

### 4.2 外部 OAuth 券商在 MiniApp 与系统浏览器中的完整操作步骤

部分上游继承券商或外部 OAuth 模式会返回跳往券商授权服务器的跨源 `https://...` `Location`。由于上游 `brlogin.py` `_broker_callback` 强制要求**同一 Cookie 容器**内同时具备 OpenAlgo 登录态（`"user" in session`）和发起登录时写入的 `broker_login` nonce，MiniApp 对这类跨源 OAuth 跳转采用「系统浏览器原生页闭环」而不是把外部授权 URL 直接嵌入 `srcdoc`（否则换到系统浏览器打开时 Cookie 不同会导致 403 或重定向循环）：

1. **在 MiniApp 内发起**：在 OpenAlgo 界面 `/broker` 找到该 OAuth 券商，点击登录。上游 `startSignIn` 返回 `started.url` 后，`BrokerSelect.tsx` 处的跳转已被 `locationRewrites` 转为调用 `globalThis.__openalgoBrokerLoginUrl(started.url)`（由 `entry.tsx` 的 `OpenAlgoNavBridge` 绑定到 `__openalgoOpenBrokerLogin`）。
2. **相对/回环与跨源分流**：`__openalgoOpenBrokerLogin` 对相对路径或回环 URL 直接通过桥 `fetch`（带 worker Cookie 与 CSRF）承接 JSON/表单/TOTP；若收到跨源外部 OAuth `Location` 或目标非 loopback，则通过 `window.app.call('backendInfo')` 向 `worker.js` 取得真实 `{ baseUrl: "http://127.0.0.1:<port>" }`，并调用 `window.app.system.openExternal(baseUrl + "/broker")` **在系统默认浏览器顶层打开后端原生 React `/broker` 页面**（路由 `blueprints/react_app.py` `react_broker`）。
3. **在系统浏览器内完成登录与授权**：
   - 若该系统浏览器尚未登录 OpenAlgo，会进入原生登录页——输入在 `/setup` 创建的管理员用户名与密码登录；
   - 进入系统浏览器的 `/broker` 页面后，再次点击该券商的登录按钮：这次 OAuth 授权 URL 的 `state`/`broker_login` nonce 写入的是系统浏览器 Cookie，OpenAlgo 登录 session 也在系统浏览器 Cookie 中，券商授权后回调 `/<broker>/callback` 回到系统浏览器同一 Cookie 容器，校验通过并入库 token；
   - 看到回调成功/跳转 Dashboard 后即可关闭该授权标签页。
4. **回到 MiniApp 后自动/引导同步会话**：
   - `entry.tsx` 通过模块级 `bindActivateOnce` 单次注册宿主桥 `app.onActivate`，并监听窗口 `focus`/`visibilitychange`（≥30 秒节流，无 `setInterval` 轮询），切回 MiniApp 窗口即触发恢复函数 `resumeBrokerAfterReturn`；
   - 若 MiniApp 桥会话已经登录（`/auth/session-status` 返回已认证），直接调用 `syncBrokerSession()` 从 session 拉取 `api_key` 与券商信息更新 `useAuthStore`；
   - 若 MiniApp 桥会话尚未登录（`!authenticated`），界面弹出可关闭的轻提示引导用户点击「登录以同步」：在 MiniApp 内原生 `/login` 页用 OpenAlgo 用户名密码登录一次即可（上游 `blueprints/auth.py` `login()` 成功时会自动调用 `_try_resume_broker_session(username)` 从数据库把该用户的券商 token 恢复到 session）；
   - 壳层回窗同步只做 `/auth/session-status` 检查与 `syncBrokerSession()`（或引导 `/login`），不自动调用 `POST /auth/broker/resume`；在 MiniApp `/broker` 原生页面内由上游前端自身流程同步会话。

### 4.3 远控（手机 App / 远端浏览器）下做外部 OAuth 的边界

`system.openExternal` 在**运行当前界面客户端的设备本机**执行：桌面 WebView 下打开 `http://127.0.0.1:<port>/broker` 能直达桌面本机后端；但在手机上，`openExternal` 调起的是**手机自己的系统浏览器**，访问 `127.0.0.1` 指向手机自身而非桌面电脑，且外部 OAuth 回调若配 `127.0.0.1` 也回不到桌面。因此：

- **推荐桌面完成 OAuth、远控恢复会话**：先在桌面 MiniApp 中按 4.2 节步骤完成系统浏览器 OAuth 授权（token 已写入同一后端数据库），再到手机端打开同一个 OpenAlgo MiniApp 触发窗口激活恢复（若提示则点「登录以同步」在 `/login` 登录一次），即可通过 `/auth/session-status` + `syncBrokerSession()` 或在 MiniApp `/login` 的 `_try_resume_broker_session` 拿到已入库 token。
- **需在手机端浏览器直接完成 OAuth 跳转的前提**：将后端监听地址（`app/.env` 的 `FLASK_HOST_IP`）与 `HOST_SERVER` 配成手机网络可达的局域网 IP 或域名（如 `http://192.168.1.50:<port>`），并确保券商侧登记的回调地址也使用该可达地址。`openalgo_start.py` `align_host_env(port)` 每次启动时会把 `HOST_SERVER` 端口修正为真实 `port` 但**保留非 loopback 的自定义 hostname**；若用户显式配置了非 loopback 且端口匹配的 `REDIRECT_URL` 会予以保留，否则由上游 `default_redirect_url(broker)` 按 `HOST_SERVER` 推导。仅 loopback 可达环境下代码不伪造远控 OAuth 闭环，可直接用桌面授权或站内账号密码/`saved_keys`/终端 token 直连方式。详细网络与安全纪律见 [远控与多端访问](../remote-i18n-ops/remote-access.md)。

> **单会话与切换规则**：一个 OpenAlgo 实例同一时刻只维持**一个活跃券商会话**（凭据可保存多套）。切换到另一券商前，先停止相关实盘策略/自动化任务；切换失败时旧连接保持有效。登录后上游 `start_master_contract_for_login` 会在后台线程拉取合约表，下载进度只影响合约搜索与原生 `validate_symbol_exchange` 校验，不影响已建立的登录会话。

## 5. 合约搜索方法

- **界面入口**：在 `/charts` 顶部工具栏点击合约名称打开符号搜索框，或在 Watchlist 添加符号搜索。建议先执行一次主合约下载待合约表入库后再搜索；手动输入代码时按合约表 `symbol` 精确大小写填写（如 `CZCE` + `CF601`、`SHFE` + `rb2606`、`CRYPTO` + `BTCUSDT`），`exchange` 传大写标准代码。
- **MCP 工具（供 Agent 调用）**：`search_instruments`、`get_symbol_info`、`get_available_intervals`、`get_quote`/`get_multi_quotes`。确保 MCP 读取的 `openalgo-runtime.json` `port` 与当前运行实例一致，且当前会话已登录目标券商。

## 常见问题与后续步骤

- 掘金登录报取本地 token 失败：启动掘金终端并登录，确认 `gmterm-serv` 在运行后重试，或在 `/broker/config` 显式粘贴有效 GM Token。
- 天勤提示未配置凭据：在 `/broker/config` 给 `TqSdk 天勤` 保存 `TqSdk Account` 与 `TqSdk Password` 后再登录；想切回模拟但仍在实盘模式时，检查 `app/.env` 是否残留 `TQ_BROKER_ID`/`TQ_ACCOUNT_ID`/`TQ_ACCOUNT_PASSWORD` 三行，清空后重启 MiniApp。
- 资金与保证金查询：`cngm` 与 `cntqsdk` 的 `get_margin_data` 均返回上游标准 5 个两位小数字符串键 `availablecash`、`collateral`、`m2mrealized`、`m2munrealized`、`utiliseddebits`（`cngm` 从真实 `get_cash`/`get_position` 字段映射，缺少对应字段的 `collateral` 等给 `"0.00"`，无 `account_id` 或 `get_cash` 失败时明确报错不伪造资金；`cntqsdk` 取账户真实 `available`/`margin`/`float_profit`/`close_profit` 等字段）。`cngm` 的 `modify_order` 因掘金 SDK 无原地改单接口而按上游二元组契约返回 `(error_dict, 400)` 提示先撤后挂；`cancel_all_orders_api` 返回 `(canceled_orderids: list[str], failed: list)` 与上游 `cancel_all_order_service` 契约一致。
- 下一步：登录好数据源后，阅读 [指标与图表](indicators-and-charts.md) 加载 K 线、四象与乾坤指标；或阅读 [模拟盘与 Analyzer](paper-trading-and-analyzer.md) 练习模拟下单。

- [免责声明](../../DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
