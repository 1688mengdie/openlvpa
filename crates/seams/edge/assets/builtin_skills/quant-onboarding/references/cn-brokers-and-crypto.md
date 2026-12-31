# OpenLVPA 国内与加密数据源实操指南（cngm / cntqsdk / cnhistory / cnquotes / CRYPTO）

> - 来源：OpenLVPA 整合包定制数据源说明与插件契约（`crates/seams/edge/assets/openalgo/brokers/`、合成补丁数据源路由；上游 `docs/userguide/06-broker-connection/README.md` 框架）
> - 来源 URL：`https://github.com/marketcalls/openalgo`（上游框架）；整合包定制部分见 `https://github.com/1688mengdie/openlvpa`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 抓取/整理日期：2026-12-31
> - 许可：`AGPL-3.0-only`
> - 声明：本篇含 OpenLVPA 整合包定制数据源的核实口径（非上游原版单篇文档），供中文新手直接使用；所有数据源统一走 OpenAlgo 原生 `/api/v1/*` 与原生登录链。

## 1. 全景速查表

在 OpenAlgo MiniApp 的 Select Broker（`/broker`）与 Broker Configuration（`/broker/config`）中选择和配置。合成后插件落在 `<MiniApp根>\app\broker\<名称>\`。

| broker 标识 | 定位 | 支持交易所 | 界面凭据字段 | 关键前置条件 |
|---|---|---|---|---|
| `cngm` | 掘金量化（行情与交易） | `SH`, `SZ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `INE`, `GFEX` | `api_key` = GM Token；`api_secret` 可选填 `account_id` | **本机掘金终端 `gmterm-serv` 必须运行并已登录** |
| `cntqsdk` | 天勤量化 TqSdk（期货模拟或实盘） | `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE`（纯期货，无沪深股票） | `api_key` = 快期账户用户名；`api_secret` = 天勤密码 | 不需掘金终端；`.env` 三项决定 `TqKq` 模拟或 `TqAccount` 实盘 |
| `cnhistory` | A 股与期货历史 K 线 + 本地 SQLite 缓存，兼加密历史路由承接 | `SH`, `SZ`, `BJ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE` | 免密（公共源快照握手） | 公共源网络可达；非交易柜台 |
| `cnquotes` | A 股与期货免费实时行情与历史 | 同上（含 `SH`/`SZ`/`BJ`） | 按卡片提示直接登录（免交易密码） | 公共源频率与字段完整性以其服务为准 |

补充行情源（均已入 `VALID_BROKERS`）：`baostock`（A 股历史）、`pytdx`（通达信行情服务器）、`tushare`（需 Token 与积分）、`yfinance`、`stooq`、`finnhub`、`twelvedata`、`moex` 等。上游原生继承的 40 个券商插件（如 `zerodha`、`upstox`、`angel` 等）也保留在 `app/broker/` 下，但多面向印度 `NSE`/`NFO`/`MCX` 等市场，**国内期货请优先用上面的国内源**。

交易所代码白名单（`VALID_EXCHANGES`）已扩展包含 `SH`、`SZ`、`BJ`、`SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX` 与 `CRYPTO` 等，前端交易所下拉与 schema 校验均同步放行，走原生接口直接可用。

## 2. 掘金 `cngm`：先启动终端，再登录

1. **启动并登录掘金终端**：在 Windows 本机打开掘金量化终端并登录账号，确认后台服务进程 `gmterm-serv` 正在运行。
2. **Token 两种方式**：
   - 在 `/broker/config` 给 `cngm` 的 API Key 填 GM Token（`api_secret` 可填期货资金 `account_id`，也可留空走行情/默认账户）。
   - Token 留空但本机终端已登录时，插件会通过桥接调用 `local_token`（传掘金服务地址 `serv_addr`）自动取本地 Token。
3. **死桥自动重连**：插件识别桥接进程退出、`connection refused`（如 10061）、`broken pipe` 等断连特征并重建桥接会话，不再复用死掉的子进程。
4. **真实 `oi`**：普通合约与主连合约（如 `RB0` 风格主连标识，具体以插件映射为准）的历史 K 线携带真实持仓量 `oi`，可直接供四象/乾坤等指标使用。
5. **典型报错与处理**：
   - 「请输入 GM Token（api_key）或启动并登录本机掘金终端后重试」→ 先启动并登录掘金终端，或手填有效 GM Token。
   - 填了 Token 但连不上终端服务 → 检查 `gmterm-serv` 进程是否存在、终端是否卡在登录/升级界面。

## 3. 天勤 `cntqsdk`：`TqKq` 模拟与 `TqAccount` 实盘判别（极易踩坑）

1. 界面只需填快期账户用户名（`api_key`）和密码（`api_secret`），代码用 `TqAuth(username, password)` 认证，**完全不依赖掘金终端**。
2. **真正决定模拟还是实盘的是 `app/.env`（即 `<MiniApp根>\app\.env`）中的三项**：

   ```ini
   TQ_BROKER_ID=期货公司名称或经纪商ID
   TQ_ACCOUNT_ID=期货实盘资金账号
   TQ_ACCOUNT_PASSWORD=期货实盘交易密码
   ```

   - **三项全部非空**：创建 `TqAccount(broker_id, account_id, account_password)`，会话标记为 `TqAccount live (...)`，即**真实期货实盘账户**！
   - **任意一项为空（未全部填写）**：创建 `TqKq()`，会话标记为 `TqKq simulation`，即**快期模拟账户**。
   - 改完 `.env` 后**必须重启 OpenAlgo MiniApp 后端**（关闭 MiniApp 后端后重开）才生效。新手请务必确认处于 `TqKq simulation` 并同时开启 Analyzer 再练下单。

3. **主动买卖 `delta` 的口径（必须如实告诉用户）**：
   - 上游 `tqsdk` 原生不提供全市场逐笔主动买卖 `delta`/`side`。
   - 插件用**实时盘口价差法**估算：最新成交价 `ltp >= 卖一价 ask` 记主动买，`ltp <= 买一价 bid` 记主动卖（盘口缺失或异常不计入）。
   - 估算按分钟桶写入独立 WAL SQLite 库 `<MiniApp根>\app\db\history_1m\cn_delta_est.db`（若设 `OPENALGO_1M_DIR` 则在其目录下），买卖量与成交量守恒，并标注为估算来源。
   - **只累积会话在线后的实时数据，不补伪造更早历史**：之前未在线时段的 `delta` 返回缺口/`null` 是正常事实。

## 4. 国内公共源分工与自动数据源路由

- 历史/行情请求进入原生 `/api/v1/history` 等接口前，合成补丁中的 `services/lvpa_data_route.py` 会按交易所做数据源路由（对非显式指定自建券商的请求生效）：
  - 国内期货（`SHFE`/`DCE`/`CZCE`/`CFFEX`/`INE`/`GFEX`）：优先当前活跃 `cntqsdk` 会话 → 其次已获取的掘金 Token（`cngm`）→ 都没有时回退 `cnhistory` 公共历史源。
  - A 股（`SH`/`SZ`/`BJ`）：非自建四源请求自动切到 `cnhistory`。
- `cnhistory` 登录时用公共指数快照（如 `000001.SH`）做握手，返回成功即签发会话 token，不需要账号密码。
- 本地 1m 历史库后台同步线程由 MiniApp 启动脚本拉起：启动后先等 5 秒跑首轮，之后每轮间隔 60 秒，把增量 1m K 线写入本地 SQLite 缓存目录（可用环境变量 `OPENALGO_1M_DIR` 指定位置，默认与历史库目录约定一致）。

## 5. 加密数据源 `binance` / `okx` / `bybit`

- 交易所代码统一用 `CRYPTO`（部分场景兼容 `BINANCE`）。
- **公开行情免 Key**：三个插件用公开服务器时间接口握手（Binance `/api/v3/time`、OKX `/api/v5/public/time`、Bybit `/v5/market/time`），拉公开 K 线、OI 不需要交易所 API Key；真实下单才需要填交易所 API Key/Secret。
- **原生数据通路**：
  - 1m 历史与最新 K 线：`POST /api/v1/history` 传 `"exchange": "CRYPTO"`、`"interval": "1m"`（或 `5m` 等标准周期），本地后台同步持续写入 SQLite。
  - 持仓量 `OI` 历史与实时快照：来自同一交易所同源连续接口（如 Binance `/futures/data/openInterestHist` 与 `/fapi/v1/openInterest`），**严禁跨所拼接 OI 做差分**制造假跳变。
  - 按需逐笔 `aggTrades` 归档：`POST /api/v1/history` 传 `"interval": "aggTrades"`，仅支持 `CRYPTO`（强制路由到 `cnhistory` 本地 `agg_trades` 归档表），非 `CRYPTO` 传此值会明确报错。归档线程受磁盘安全闸（`disk_ok`）保护，磁盘空间不足时暂停归档保护系统。
- **外网不可达处理**：币安 U 本位 REST 依次尝试 `https://fapi.binance.com` → `https://www.binance.com`，K 线不可达时回退币安官方 U 本位公开归档数据（UM archive）；整体不可达时原生路由切到可达承接源，**绝不生成假 K 线、假 OI 或假成交**。内网环境下若三家官方域名均不可达，行情缺失应如实显示缺口。

## 6. 给新手的安全起步组合

- 只想先学看盘与指标：`cnhistory` 或 `cnquotes`（国内）/ `binance` 公开行情（加密）登录 → 加载 K 线与四象/乾坤指标，全程只读。
- 想练国内期货下单：先用 `cntqsdk`（确认 `.env` 三项留空走 `TqKq`）→ 开启 Analyzer → 下一手测试合约 → 核对模拟成交后再逐步熟悉真实接口流程。实盘切换 `TqAccount` 前再次检查保证金与 `OPENALGO_MCP_READ_ONLY` 设置。
