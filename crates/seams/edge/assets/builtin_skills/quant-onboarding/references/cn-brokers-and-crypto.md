# OpenLVPA 国内与加密数据源实操指南（cngm / cntqsdk / cnhistory / cnquotes / CRYPTO）

> - 来源：OpenLVPA 自有券商插件整理稿（`crates/seams/edge/assets/openalgo/brokers/`；上游 `docs/userguide/06-broker-connection/README.md` 框架参考）
> - 来源 URL：`https://github.com/1688mengdie/openlvpa/tree/main/crates/seams/edge/assets/openalgo/brokers`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 许可：`AGPL-3.0-only`（OpenLVPA 自有券商插件整理稿，许可随插件）
> - 声明：本篇含 OpenLVPA 整合包定制数据源的核实口径（非上游原版单篇文档），供中文新手直接使用；所有数据源统一走 OpenAlgo 原生 `/api/v1/*`、原生 `broker.<name>.api.*` 插件契约与原生登录回调链，无私有 HTTP 旁路、无跨券商强制路由。

## 1. 全景速查表

在 OpenAlgo MiniApp 的 Select Broker（`/broker`）与 Broker Configuration（`/broker/config`）中选择和配置。合成后插件落在 `<MiniApp根>\app\broker\<名称>\`。种子只交付以下 7 家自建定制源（与上游原生继承券商并存）：

| broker 标识（卡片显示名） | 定位 | 支持交易所 | 登录凭据来源 | 关键前置条件与边界 |
|---|---|---|---|---|
| `cngm`（CNGM 掘金） | 掘金量化（行情与交易） | `SH`, `SZ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `INE`, `GFEX` | **免填 Key**：自动读取本机掘金终端 `gmterm-serv` 本地 token；可选保存 GM Token（API Key）与 `account_id`（API Secret） | **本机掘金终端 `gmterm-serv` 必须运行并已登录**；行情不需 `account_id`，下单需已配置 `account_id` |
| `cntqsdk`（TqSdk 天勤） | 天勤量化 TqSdk（期货模拟或实盘） | `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE`（纯期货） | 原生配置页填 `TqSdk Account`（账号）与 `TqSdk Password`（密码）后保存登录 | 不需掘金终端；`.env` 中 `TQ_BROKER_ID`/`TQ_ACCOUNT_ID`/`TQ_ACCOUNT_PASSWORD` 三项齐全走 `TqAccount` 实盘，否则走 `TqKq` 模拟 |
| `cnhistory`（CNHistory） | A 股与期货历史 K 线 + 本地缓存，兼加密 1m/aggTrades 本地库查询 | `SH`, `SZ`, `BJ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE` | **免 key** 一键登录（握手检测公共指数快照可用性） | 只读非交易柜台；缓存库 `app/db/cnhistory_klines.db`；缺 `oi` 给 `null` 不补 0 |
| `cnquotes`（CNQuotes） | A 股与期货免费实时行情与历史 | 同 `cnhistory` 国内 9 所 | **免 key** 一键登录 | 只读非交易柜台；独立缓存库 `app/db/cnquotes_klines.db`，不与 `cnhistory` 混写 |
| `binance`（Binance） | 币安 U 本位永续公共行情 | `CRYPTO` | **免 key** 一键登录（握手公开服务器时间） | **只读行情，不下单**；OI 历史与实时同源，逐笔 `aggTrades` 查询走 `cnhistory` |
| `okx`（OKX） | OKX 永续互换公共行情 | `CRYPTO` | **免 key** 一键登录（握手公开服务器时间） | **只读行情，不下单**；合约表与行情均为 `SWAP` 永续，缺 OI 时报价仍返回、OI 为 `null` |
| `bybit`（Bybit） | Bybit 线性永续公共行情 | `CRYPTO` | **免 key** 一键登录（握手公开服务器时间） | **只读行情，不下单** |

上游原生继承的券商插件（如 `zerodha`、`upstox`、`angel` 等）也保留在 `app/broker/` 下，但多面向印度 `NSE`/`NFO`/`MCX` 等市场，**国内期货请优先用上面的国内源**。

非附录点名的 `baostock`、`pytdx`、`tushare`、`stooq`、`finnhub`、`twelvedata`、`yfinance`、`moex` 8 个目录未收入种子；`mergeEnvText` 合成 `.env` 时也会把这几个名字从旧 `VALID_BROKERS` 模板值中过滤掉。

交易所代码白名单（`VALID_EXCHANGES`）在合成阶段加入 `SH`、`SZ`、`BJ`、`SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX` 国内 9 所（含 `CRYPTO`），前端交易所下拉 `FNO_CODES`/`FALLBACK_EXCHANGES` 与后端 schema 同步放行；`/broker` 卡片上的交易所列表以各券商 `plugin.json` 的 `supported_exchanges` 为准。

## 2. 掘金 `cngm`：先启动终端，再一键登录

1. **启动并登录掘金终端**：在 Windows 本机打开掘金量化终端并登录账号，确认后台服务进程 `gmterm-serv` 正在运行。
2. **直接点卡片主按钮**：免 key 白名单使卡片无需先填凭据即可点击 `Login with CNGM 掘金`。未保存 API Key 时插件自动调用 `gm_session.local_token()` 读取本机终端 token；若显式保存了 GM Token（`api_key`）则优先使用。
3. **下单 `account_id` 边界**：`api_secret` 字段可保存掘金资金账号 `account_id`。行情与持仓查询不依赖它；下单接口在未配置 `account_id` 时明确报错拒绝，不会向空账户发单。
4. **死桥自动重连与真实 `oi`**：桥接断连后自动重建；普通合约（如 `rb2410`）与主连（`RB0` ↔ `SHFE.RB0`）双向映射一致；`oi` 取终端真实持仓量，缺值返回 `null` 不补 0。
5. **典型报错与处理**：
   - 本地 token 获取失败 → 先启动并登录掘金终端，确认 `gmterm-serv` 在运行，或在 `/broker/config` 手填有效 GM Token。
   - 提示下单需要 `account_id` → 在 `cngm` 的 API Secret 字段保存掘金资金账号后再下单。

## 3. 天勤 `cntqsdk`：原生填账号密码与模拟/实盘判别

1. **原生凭据页保存**：在 `TqSdk 天勤` 的 `TqSdk Account` 与 `TqSdk Password` 两个字段填入天勤快期用户名与密码并 Save，再点 `Login with TqSdk 天勤`。代码用 `TqAuth(username, password)` 认证（回调请求暂存的凭据优先，未暂存时回退读数据库已保存的 `cntqsdk` 凭据），**完全不依赖掘金终端**。
2. **真正决定模拟还是实盘的是 `app/.env`（即 `<MiniApp根>\app\.env`）中的三项**：

   ```ini
   TQ_BROKER_ID=期货公司名称或经纪商ID
   TQ_ACCOUNT_ID=期货实盘资金账号
   TQ_ACCOUNT_PASSWORD=期货实盘交易密码
   ```

   - **三项全部非空**：创建 `TqAccount(broker_id, account_id, account_password)`，会话标记为 `TqAccount live (...)`，即**真实期货实盘账户**。
   - **任意一项为空**：创建 `TqKq()`，会话标记为 `TqKq simulation`，即**快期模拟账户**。
   - 改完 `.env` 后**必须重启 OpenAlgo MiniApp 后端**才生效。新手务必确认处于 `TqKq simulation` 并同时开启 Analyzer 再练下单。

3. **合约表与历史数据真实性**：
   - 合约表由官方 `tqsdk` 会话 `query_quotes` + `query_symbol_info` 拉取真实合约乘数与最小变动价位，不猜新浪代码、不清空 `SymToken` 全表，只按 `(symbol, exchange)` 更新。
   - 历史起止日期按东八区（`+08:00`）解析；插件用 tqsdk 底层 `set_chart`（单页 `view_width<=10000` + `focus_datetime`/`focus_position` 时间游标）逐页向更早翻页，游标严格递减、空页/停滞/超时即停，不依赖专业版 `DataDownloader`/`get_kline_data_series`。服务端不再提供更早区间时如实返回已有真实区间，不拿其他源假数据顶替。

4. **主动买卖 `delta` 的口径（必须如实告诉用户）**：
   - 上游 `tqsdk` 原生不提供全市场逐笔主动买卖 `delta`/`side`。
   - 插件用**实时盘口价差法**估算：最新成交价 `ltp >= 卖一价 ask` 记主动买，`ltp <= 买一价 bid` 记主动卖（盘口缺失或异常不计入）。
   - 估算按分钟桶写入独立 WAL SQLite 库 `<MiniApp根>\app\db\history_1m\cn_delta_est.db`（若设 `OPENALGO_1M_DIR` 则在其目录下），满足 `delta = buy - sell` 与买卖量守恒，并返回 `delta_source="quote_rule_estimated"` 标注估算来源。
   - **只累积会话在线后的实时数据**：之前未在线时段的 `delta` 返回 `null` 是正常事实，绝不补 0 或伪造历史。

## 4. 国内公共源 `cnhistory` 与 `cnquotes`（无强制路由）

- 所有行情/历史请求经原生 `/api/v1/history`、`/api/v1/quotes`、`/api/v1/depth` 按**当前登录券商**分发到对应插件，不存在旧版 `services/lvpa_data_route.py` 跨券商自动切换。
- 两家登录时用公共指数快照（如 `000001.SH`）做真实握手确认公共源可达，无需账号密码或 API Key。
- 对 7 家自建源，上游 service 的合成转换仅校验 `exchange` 在 `VALID_EXCHANGES` 中，跳过全局 `SymToken` 必须先存在合约行的前置拦截（具体标的能否取到仍由插件 `BrokerData` 如实返回），因此可直接查 `rb2410` 等具体月份合约。
- `cnhistory` 的缓存库为 `app/db/cnhistory_klines.db`，`cnquotes` 为独立的 `app/db/cnquotes_klines.db`（表内另带来源命名空间键）。新表 `oi` 列允许 `NULL` 且无 `DEFAULT 0`，公共源没有持仓量的股票/现货行情返回 `oi: null`。
- 本地 1m 历史库后台同步线程由 MiniApp 启动脚本拉起：启动后先等 5 秒跑首轮，之后每轮间隔 60 秒，把增量 1m K 线写入本地 SQLite 缓存目录（可用环境变量 `OPENALGO_1M_DIR` 指定位置，默认 `app/db/history_1m`）。

## 5. 加密公共只读源 `binance` / `okx` / `bybit`

- 交易所代码统一用 `CRYPTO`。
- **公开行情免 Key、只读不下单**：三个插件用公开服务器时间接口握手（Binance `/fapi/v1/time`、OKX `/api/v5/public/time`、Bybit `/v5/market/time`）建立行情会话。会话 token 采用稳定字符串 `"public-no-auth"`——这是上游 `auth` 表非空列所需的公开源占位标识，**不是交易所签发的凭证，也不被任何行情或下单请求用作密钥**；这三家插件的下单接口均返回不支持错误，不会发单到交易所。
- **原生数据通路**：
  - K 线历史与实时报价：`POST /api/v1/history` 传 `"exchange": "CRYPTO"` 与标准周期（如 `1m`、`5m`、`15m`、`1h`、`4h`、`D`），按当前登录的 `binance`/`okx`/`bybit` 分发。起止日期统一按 UTC 零点解析，避免本地时区偏移。
  - 合约表与标的对齐：`okx` 合约表拉取 `instType="SWAP"` 且 `s` 归一为 `BTCUSDT` 形式（与 `inst_id()` 拼出的 `BTC-USDT-SWAP` 对应）；`bybit` 合约表保留合约张数单位并记录 `tick_size` 价格步长，不伪造整手 `qtyStep`。OKX 实时报价若暂时取不到 OI，报价本身照常返回且 `oi` 为 `null`。
  - 持仓量 `OI` 历史与实时快照：三家原生历史 OI 端点最小粒度均为 `5m`（无原生 `1m` 端点），历史与实时来自同一交易所官方接口（如 Binance `openInterestHist` 与 `/fapi/v1/openInterest`）。对 `1m` K 线用同所 `5m` OI 最近真实观测在 30 分钟陈旧上界内步进对齐（`bisect` 取不晚于该 bar 时间的观测，不插值、不补 0、不跨所），早于首个真实观测或超 30 分钟处给 `null`。合并后的非空 OI 回写本地 `feed_klines`（不把已有非空覆盖成 NULL），写库前检查磁盘安全闸 `OPENALGO_MIN_FREE_GB`（默认 20 GiB，不足时跳过落盘仍返回真实数据）。
  - 按需逐笔 `aggTrades` 归档与读取：调用原生 `POST /api/v1/history`，请求体携带有效 `apikey`、`symbol`（如 `"BTCUSDT"`）、`"exchange": "CRYPTO"`、合法 K 线周期 `"interval": "5m"`（`interval` 仍受 `SUPPORTED_INTERVALS` `OneOf` 校验，`aggTrades` 不是合法 `interval`；此处 `interval` 不用于逐笔分桶）、`"start_date"`/`"end_date"`（`YYYY-MM-DD`，按 UTC 日界转换为当日 00:00:00.000 至 23:59:59.999 毫秒区间）以及 `"data_type": "aggTrades"`。`HistorySchema` 的 `data_type` 只接受 `"bars"`（默认）或 `"aggTrades"`；该分支在 `services/history_service.py` 内先校验 `apikey`（无效返回 HTTP 403），不经 broker K 线路由分发，直接调用 `broker.cnhistory.hist1m.read.get_agg_trades` 按需归档（REST `/fapi/v1/aggTrades` 游标拉取，失败回退币安官方 UM 日 zip 归档）并读取本地 `agg_trades` 表，成功返回 HTTP 200 `{"status": "success", "data_type": "aggTrades", "data_source": "cnhistory_agg_trades", "data": [...逐笔记录...]}`。归档与读取全程受 `disk_ok` 磁盘安全闸（默认至少空闲 20 GiB，`OPENALGO_MIN_FREE_GB` 可调）保护。
- **外网不可达处理**：币安 U 本位 REST 主源 `FAPI_BASES` 仅为 `https://fapi.binance.com`（不含 `www.binance.com`），历史 zip 归档镜像 `ARCHIVE_UM_MIRRORS` 为 `https://data.binance.vision/data/futures/um` 与官方 S3 镜像 `https://s3.ap-northeast-1.amazonaws.com/data.binance.vision/data/futures/um`（共用取数层位于 `broker/_shared/binance_um.py`）。当 Binance UM 出现连接异常、超时或 HTTP 401/403/429/451/5xx 源故障时，`fapi_get` 自动回退 Bybit 公共端点（`https://api.bybit.com` → `https://api.bytick.com`，OI 快照再备 OKX `https://www.okx.com`）承接公开行情与 OI；全部备源不可达时原生接口如实返回错误，请在 `/broker` 改登另一家可达加密源；**不生成假 K 线、假 OI 或假成交**。

## 6. 给新手的安全起步组合

- 只想先学看盘与指标：`cnhistory` 或 `cnquotes`（国内）/ `binance`（加密公共只读）一键登录 → 加载 K 线与四象/乾坤指标，全程只读。
- 想练国内期货下单：先用 `cntqsdk` 保存天勤账号密码（确认 `.env` 三项留空走 `TqKq`）→ 开启 Analyzer → 下一手测试合约 → 核对模拟成交后再逐步熟悉流程。保证金试算 `/api/v1/margin` 在 7 家自建源上按上游契约返回 501 不支持，属如实报错而非假数据。实盘切换 `TqAccount` 前再次检查风控与 `OPENALGO_MCP_READ_ONLY` 设置。
