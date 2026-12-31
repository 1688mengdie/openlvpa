# 券商与数据源全景：选择、登录与合约搜索

OpenLVPA 的券商与行情源统一走 OpenAlgo 原生机制：插件位于合成后 `<MiniApp根>\app\broker\<名称>\`（种子内目录 `crates/seams/edge/assets/openalgo/brokers/<名称>` 在合成时拷入 `app/broker/`），通过原生 `/broker` 页面登录、原生会话分发与 `/api/v1/*` 接口对外服务。

种子在合成阶段扩展了 `utils/constants.py` 的 `VALID_EXCHANGES`（加入 `SH`、`SZ`、`BJ`、`SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX` 等国内交易所）、向 `VALID_BROKERS` 合并自建券商名单、合并前端交易所下拉支持列表，并在 `history_service.py` 等原生服务中注入数据源路由 `services/lvpa_data_route.py`。这些改动只发生在 OpenBitFun/种子合成侧，不修改 OpenAlgo 原料本体源码。所有原生 `/api/v1/history`、`/api/v1/quotes` 等接口直接可用，**不存在私有 HTTP 服务，也不存在已拆除的 `/api/v1/orderflow` 旁路**。

## 1. 选择全景表

### 1.1 自建国内期货主力源

| 标识（broker） | 名称与定位 | 支持交易所 | 凭据字段（Broker Configuration） | 关键依赖与特点 |
|:--|:--|:--|:--|:--|
| `cngm` | 掘金量化（Goldminer / 掘金 GM）行情与交易 | `SH`, `SZ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `INE`, `GFEX` | `api_key`（界面 API Key 字段）= GM Token；`api_secret` 可选填 `account_id`（留空则走资金/行情账户或 market-only） | **依赖本机掘金终端 `gmterm-serv` 已运行并登录**；支持自动取本地 token；修复死桥复用；主连与普通合约历史带真实持仓量 `oi` |
| `cntqsdk` | 天勤量化 TqSdk 期货交易（支持实盘或快期模拟） | `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE`（纯期货，不含沪深股票） | `api_key` = 天勤快期账户用户名（TqAuth 用户名）；`api_secret` = 天勤密码 | 账号密码独立登录，**不需要掘金终端**；可通过 `.env` 配置切换 `TqKq` 模拟或 `TqAccount` 实盘；主动买卖 `delta` 采用盘口价差法实时估算 |

### 1.2 国内公共、历史与补充行情源

| 标识（broker） | 定位与真实能力 | 支持交易所 | 登录凭据要求 | 可用性边界 |
|:--|:--|:--|:--|:--|
| `cnhistory` | 中国 A 股与期货历史 K 线 + 本地 SQLite 缓存，并承担加密数据路由承接与 1m 本地历史库后台同步 | `SH`, `SZ`, `BJ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE` | **免密**：登录时向公共源请求指数快照（如 `000001.SH`）做握手，返回快照成功即签发会话 token | 侧重历史与缓存数据；非实盘交易柜台，行情时间戳与深度受公共源时效限制 |
| `cnquotes` | 中国 A 股与期货免费实时行情与历史 K 线 | `SH`, `SZ`, `BJ`, `SHFE`, `DCE`, `CZCE`, `CFFEX`, `GFEX`, `INE` | 按公共源登录卡片提示直接登录（无需券商交易密码） | 免费公共行情源，盘中频率、限频与字段完整性以公共源为准，不保证逐笔与完整 `oi`/`delta` |

种子还内置以下补充数据源插件（均已合入 `VALID_BROKERS`）：

| 标识 | 定位 | 支持交易所 | 备注与可用性边界 |
|:--|:--|:--|:--|
| `baostock` | BaoStock A 股行情 | `SH`, `SZ`, `BJ` | 免费证券行情接口；以接口当前可用性与数据频率为准 |
| `pytdx` | 通达信（TDX）行情接口 | `SH`, `SZ` | 依赖可达的通达信行情服务器地址配置 |
| `tushare` | Tushare Pro 数据接口 | `SH`, `SZ` | 通常需在凭据或 `.env` 中提供 Tushare Token，受积分权限限制 |
| `yfinance` | Yahoo Finance 海外行情 | 以插件 `plugin.json` 为准 | 海外免费源，受地区网络与限频影响 |
| `stooq` / `finnhub` / `twelvedata` / `moex` | 海外/国际行情插件 | 以各自 `plugin.json` 为准 | 部分需要对应平台 API Key；属补充行情源，非国内期货交易柜台 |

### 1.3 加密数据源（`binance`、`okx`、`bybit`）

- 支持交易所代码：`CRYPTO`（或 `BINANCE`）。这三个插件的行情登录使用公开服务器时间接口握手（如 Binance `/api/v3/time`、OKX `/api/v5/public/time`、Bybit `/v5/market/time`），**拉公开行情不需要交易所 API Key**；下单交易则需要券商 API Key/Secret 等真实凭据。
- 原生数据通路在合成补丁 `patchOpenAlgoNativeDataRoutes` 中统一接到 `/api/v1/history` 等服务：
  - **1m 历史与最新 K 线**：`POST /api/v1/history` 传标准 K 线周期（如 `1m`、`5m` 等）；本地 1m 后台同步服务会把增量 K 线持续写入本地 SQLite。
  - **持仓量 `OI` 历史与实时快照**：OI 历史与快照来自同源连续接口（如 Binance `/futures/data/openInterestHist` 与 `/fapi/v1/openInterest`），严禁把不同交易所的 OI 拼成一条序列做差分，以免制造假的 `P` 跳变。
  - **按需逐笔 `aggTrades` 归档**：`POST /api/v1/history` 传 `"interval": "aggTrades"` 时，原生 `history_service` 强制路由到 `broker="cnhistory"` 读取本地 `agg_trades` 归档表（不支持非 `CRYPTO` 交易所的 `aggTrades`，会明确报错而非伪造）。同步线程在 `disk_ok` 磁盘安全闸通过时持续归档。
  - **外网不可达时的官方源承接**：Binance U 本位合约 REST 请求按 `https://fapi.binance.com` → `https://www.binance.com` 顺序尝试，并支持在 REST K 线不可达时回退币安官方 U 本位公开归档数据（UM archive）；若所选交易所网络完全不可达，原生路由按 `resolve_data_route` 切到可达承接源（如 `cnhistory` 的加密公共行情承接），**不生成假行情、不伪造 OI 或成交**。

### 1.4 上游原生继承券商

成品还完整继承 OpenAlgo 上游 40 个原生券商插件目录（合成后与 15 个定制插件并存于 `app/broker/`），常见的包括：`zerodha`、`upstox`、`angel`、`fyers`、`dhan`、`kotak`、`flattrade`、`shoonya`、`groww`、`aliceblue`、`coindcx`、`deltaexchange` 等。

> **统一边界声明**：以上上游原生继承插件保持上游原始代码与登录流程不变，**以各券商官方接口政策、开发者凭据与行情订阅权限可用性为准，本发行未逐一实测**。上游部分印度券商（如 `zerodha`、`upstox` 等）面向 `NSE`/`NFO`/`MCX` 等印度交易所代码；国内期货请优先使用 `cngm`、`cntqsdk`、`cnhistory`、`cnquotes`。

## 2. 三个核心国内期货源详解

### 2.1 掘金 `cngm`

1. **前置条件**：在 Windows 本机启动掘金终端，确认掘金终端服务进程 `gmterm-serv` 正在运行且已登录掘金账号。
2. **Token 获取**：
   - 可以直接在 `/broker/config` 给 `cngm` 的 API Key 字段填 GM Token（`api_secret` 可填 `account_id`，也可留空）。
   - 若留空 Token 而本机掘金终端已登录，`_credentials()` 会通过桥接进程调用 `local_token`（传入掘金服务地址 `serv_addr`）自动获取本地 Token。
3. **死桥复用修复**：`gm_session.py` 识别 `bridge process exited`、`connection refused`（如 `10061`）、`broken pipe`、`无法连接到终端服务` 等断连特征并重建桥接会话，避免复用已经死掉的桥接子进程。
4. **真实持仓量**：普通期货合约与主连合约的历史数据携带真实 `oi`（持仓量）字段，可直接供四象/乾坤与原生 OI 指标使用。
5. **未启动掘金终端时的表现**：若 Token 也未手填，`authenticate_broker` 会明确返回错误「请输入 GM Token（api_key）或启动并登录本机掘金终端后重试」，**不会假登录成功**。若只填了 Token 但 `gmterm-serv` 未启动，需要终端服务的接口会连接失败。排查顺序：先启动掘金终端并登录 → 检查 `gmterm-serv` 进程存在 → 重新从 `/broker` 发起登录。

### 2.2 天勤 `cntqsdk`

1. **独立登录**：凭据为天勤快期账户用户名与密码（填入 `BROKER_API_KEY` / `BROKER_API_SECRET` 对应的界面 API Key / Secret 字段），代码用 `TqAuth(username, password)` 鉴权。**完全不依赖掘金终端或 `gmterm-serv`**，也不受天勤免费版行情权限硬顶的旧描述限制（会话以账号实际权限为准）。
2. **`TqKq` 模拟 vs `TqAccount` 实盘（关键配置在 `.env`）**：
   - 在 Broker Configuration 界面只填天勤用户名与密码；决定用模拟户还是实盘期货户的是 `app/.env` 中的三项环境变量（见 `tq_session.py:120–130`）：

     ```ini
     TQ_BROKER_ID=期货公司名称或经纪商ID
     TQ_ACCOUNT_ID=期货实盘资金账号
     TQ_ACCOUNT_PASSWORD=期货实盘交易密码
     ```

   - **三项都非空**时：创建 `TqAccount(broker_id, account_id, account_password)`，会话模式标记为 `TqAccount live (...)`（**实盘账户**）。
   - **三项未全部填写（留空）**时：创建 `TqKq()`，会话模式标记为 `TqKq simulation`（**快期模拟账户**），只用快期账号的用户名密码做认证。
   - 修改 `app/.env` 后需重启 OpenAlgo MiniApp 后端（关闭后重开，或重启宿主）使会话按新模式重建。**新手务必确认自己处于 `TqKq simulation` 且开启 Analyzer，再测试下单流程。**
3. **主动买卖 `delta` 的盘口价差估算（必须理解的口径）**：
   - 上游 `tqsdk` 原生不提供全市场逐笔主动买卖 `delta`/`side` 字段。本插件在 `_shared/delta_est.py` 中用**实时盘口价差法**估算：成交价 `ltp ≥ 卖一价 ask` 记为主动买，成交价 `≤ 买一价 bid` 记为主动卖（盘口异常或缺失时不计入）。
   - 估算结果写入**独立 WAL SQLite 库 `cn_delta_est.db`**，落点与 1m 库同目录：默认 `<MiniApp根>\app\db\history_1m\cn_delta_est.db`（若设置了 `OPENALGO_1M_DIR` 则放在该目录下）。
   - 数据表中按分钟桶记录 `buy` 与 `sell`，满足**买卖量与成交量守恒**（`buy + sell` 对应区间成交量增量），并在返回/存储口径中标注为估算来源。
   - **只累积在线会话之后的实时数据，不伪造更早历史**：首次启动或之前未在线的时段没有盘口快照，对应历史 `delta` 可能为 `null` 或缺口，不会用后补猜测值填充。

### 2.3 `cnhistory` 与 `cnquotes` 的分工与自动路由

- 原生服务 `services/lvpa_data_route.py` 会在 `/api/v1/history`、行情和深度请求前按交易所路由数据源（仅对非显式自建券商请求生效）：
  - 国内期货交易所（`SHFE`/`DCE`/`CZCE`/`CFFEX`/`INE`/`GFEX`）：优先使用当前活跃的天勤会话（`cntqsdk`），其次使用已获取的掘金 Token（`cngm`），两者都没有时回退到 `cnhistory` 公共历史源。
  - A 股交易所（`SH`/`SZ`/`BJ`）且请求券商不是 `cngm`/`cntqsdk`/`cnhistory`/`cnquotes`：自动切到 `cnhistory`。
- 因此即便你当前登录的是其他 A 股插件，`SH`/`SZ`/`BJ` 的历史 K 线也能稳定走 `cnhistory` 与本地缓存承接。

## 3. 本地 1m 历史库与磁盘契约

- 后台同步由 `openalgo_start.py` 直接调用 `broker.cnhistory.hist1m.sync_1m.start_background()` 启动 daemon 线程：启动后先 sleep **5 秒**跑首轮，之后每轮结束 sleep **60 秒**再跑下一轮。
- 落点目录由 `store.py` 的 `default_dir()` 决定：
  1. 若设置了环境变量 `OPENALGO_1M_DIR`，使用该目录；
  2. 否则由 `DATABASE_URL`（默认 `sqlite:///db/openalgo.db`，写在 `app/.env`）推导出 `db/history_1m`，加上后端工作目录 `app/`，实际路径为：

     ```text
     <MiniApp根>\app\db\history_1m\
     ```

- 目录内两个主库文件：
  - `crypto_1m.db`：加密货币 1m 数据
  - `cn_futures_1m.db`：国内期货 1m 数据

  表 `bars` 含 `open, high, low, close, volume, taker_buy_volume, open_interest`（真实持仓量 `oi`）字段，另有 `meta` 与 `agg_trades` 表，全部开启 WAL。天勤估算库 `cn_delta_est.db` 也在同一默认目录下。
- **重释放保留**：`app/db/` 在内置释放 `KEEP` 白名单中，升级重释放不会删除上述 1m 历史库与估算库。
- **手动补历史命令**：如需在终端手动补数据，必须切到 `app` 目录运行托管 Python，并保证 `--root`（若指定）与运行时目录一致：

  ```powershell
  cd "<MiniApp根>\app"
  & "<MiniApp根>\python\python.exe" -m broker.cnhistory.hist1m.download
  ```

  不要下载到 `data/history_1m` 而后端实际读 `app/db/history_1m`。

## 4. 登录操作步骤（界面 + 会话机制）

1. **进入 Select Broker**：在 OpenAlgo 界面点侧边栏/导航 **Broker**（或 Dashboard 券商卡片），内部路径 `/broker`。
2. **配置凭据（首次必做）**：点券商卡片上的 **Configure**（或顶部 **Broker Configuration**，路径 `/broker/config`），按字段提示填入 Token / 用户名密码 / API Key 后点 **Save**。密钥在服务端数据库中加密存储（用 `app/.env` 的 `API_KEY_PEPPER` 与 `FERNET_SALT` 派生 Fernet key 加密），保存后立即生效、无需重启后端，页面只回显前缀与是否已设置。
   - `.env` 优先级说明：若 `app/.env` 同时设置了 `BROKER` 对应 `REDIRECT_URL` 且填了 `BROKER_API_KEY`，则该券商优先读 `.env`；平时推荐用界面 Broker Configuration 管理自建源凭据（注意 `BROKER=...` 单独一行不是券商选择器）。
3. **发起登录**：回到 `/broker`，在 **Search brokers** 输入插件标识（如 `cntqsdk`），点击 **Login with cntqsdk**（不同插件表单略有差异，公共源通常一键完成）。
4. **10 分钟安全窗口**：OpenAlgo 在服务端发起登录并生成一次性登录状态，回调或表单必须在 **10 分钟内**完成、且只被消费一次；若页面提示「This broker login was not started from OpenAlgo, or it took longer than 10 minutes」，重新从 `/broker` 点登录即可。
5. **登录后核对**：
   - 看顶部券商徽标是否变成目标券商；
   - Dashboard 是否能拉到资金/账户摘要（纯行情源显示对应行情状态）；
   - 到合约搜索或 `/charts` 搜一个国内期货合约（如螺纹钢、沪铜主力）确认合约主表已下载/就绪。

> **单会话与切换规则**：一个 OpenAlgo 实例同一时刻只维持**一个活跃券商会话**（账户密钥可保存多套）。切换到另一券商前，先停止相关实盘策略/自动化任务；切换失败时旧连接保持有效。券商 Token 每天过期或日切后，即使 OpenAlgo 网页登录还没掉线，也需要回到 `/broker` 重新登录券商。

## 5. 合约搜索方法

合约搜索与查询全部走原生机制：

- **界面入口**：在 `/charts` 顶部工具栏点击合约名称打开符号搜索框，输入品种代码或中文/拼音/名称片段（例如 `rb`、`cu2505`、`沪铜` 或合约别名）；或在 Watchlist（自选列表）点添加符号搜索。`cngm`/`cntqsdk` 等插件会在登录后从柜台拉取合约元数据写入本地合约主表（master contract database）。
- **MCP 工具（供 Agent 调用）**：
  - `search_instruments`：按关键词搜索可交易/可查询合约；
  - `get_symbol_info`：查询指定合约的乘数、最小变动价位、交易所等元数据；
  - `get_available_intervals`：查询该合约/数据源支持的 K 线周期；
  - `get_quote` / `get_multi_quotes`：获取实时报价与盘口。

  在 Agent 调用时确保 MCP 配置的后端 `port` 与当前运行实例一致、且该会话已登录目标券商，否则可能搜到上游默认 `NSE` 格式或不属于当前会话的合约表。

## 常见卡点与下一步

- 掘金登录报「请输入 GM Token 或启动并登录本机掘金终端」：启动掘金终端并登录后重试，或在 `/broker/config` 显式粘贴 GM Token。
- 天勤想切回模拟但仍在实盘模式：检查 `app/.env` 是否残留 `TQ_BROKER_ID`/`TQ_ACCOUNT_ID`/`TQ_ACCOUNT_PASSWORD` 三行，清空后重启 MiniApp；更多排查见 [故障排查与 FAQ](../remote-i18n-ops/troubleshooting-and-faq.md)。
- 下一步：登录好数据源后，阅读 [指标与图表](indicators-and-charts.md) 加载 K 线、四象与乾坤指标；或阅读 [模拟盘与 Analyzer](paper-trading-and-analyzer.md) 练习模拟下单。

- [免责声明](../../DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
