# 故障排查与常见问题（FAQ）：登录、下单、行情与恢复

> - 来源：`docs/userguide/29-troubleshooting/README.md`（并结合 OpenLVPA MiniApp 运行事实作端口与日志位置校准）
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/29-troubleshooting/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。文中上游独立版命令（如 `uv run app.py`）在 OpenLVPA 中已由 MiniApp 托管，排错时以界面操作和实际端口为准。

## 1. 30 秒快速自检清单（遇到任何问题先过这 5 条）

在钻日志细节前，先按顺序回答这五个问题：

1. **OpenAlgo 后端在运行吗**：MiniApp 界面能否正常打开（而不是一直转圈或报启动失败）？`<MiniApp根>\openalgo-runtime.json` 是否已生成并包含 `port`？
2. **券商/数据源登录了吗**：Dashboard 上的券商徽标和资金数据正常吗？是不是显示未连接或会话过期？
3. **现在市场开市吗**：周末、节假日、午间休市、夜盘休市期间，行情不跳动和市价单不能成交往往只是因为休市。
4. **网络通吗**：本机能不能连上公共行情源、币安/OKX 等外网接口或券商服务器？
5. **有没有明确报错信息**：先看界面弹出的 message、Order Book 拒单原因和日志，别靠猜乱改配置。

## 2. 运行环境与端口问题

### Python 版本不对（仅外部独立部署场景）

- 症状：`Python 3.12+ required`。
- 处理：上游独立部署要求 Python ≥3.12（`python --version` 检查并升级）。
- OpenLVPA 用户自带内置 Python 在 `<MiniApp根>\python\python.exe`，不需要改系统 Python 版本；如果自写脚本在系统 Python 下跑不起来，注意脚本环境独立，与内置运行时无关。

### 缺模块 `ModuleNotFoundError: No module named 'xyz'`

- 上游独立环境用 `uv sync` 同步依赖，或 `uv add <包名>` 添加缺失包。
- 在 OpenLVPA 托管 Python 策略（`/python`）里遇到这个错：说明包没装进 MiniApp 的托管 Python 环境；先读日志确认模块名拼写，不要随手往生产环境乱装来路不明的包，必要时在托管 Python 下用 `-m pip install` 补齐并重启后端（注意重释放/升级可能恢复依赖基线，纯标准库实现最稳）。

### 端口被占用 `Address already in use`

- OpenLVPA MiniApp 启动时会调用动态空闲端口探测（`free_port()`），默认优先绑 `127.0.0.1` 上空闲端口，通常不会和别的软件死磕一个端口。
- 若日志提示绑定失败或旧进程未释放：先检查是否已有 MiniApp 后端进程在运行（旧进程没退干净）；当前真实端口以 `<MiniApp根>\openalgo-runtime.json` 的 **`port`** 字段为准，**不要照抄旧教程里的 `5000` 或私有代理端口去 curl 测试**。

### 数据库锁定 `database is locked`

1. 先关闭 OpenAlgo MiniApp 标签页，再显式运行 `<MiniApp根>/python/python.exe <MiniApp根>/openalgo_stop.py`（仅关标签页不会停后端），让后端进程完整退出并关闭数据库句柄。
2. 确认没有残留的后台 Python/行情子进程仍在写同一个库，再重新打开 MiniApp。
3. 若反复锁库，检查是否有外部程序（如你自己用 `sqlite3` 开着写事务没关、云同步软件锁文件）占用了 `<MiniApp根>\app\db\*.db`。

## 3. 券商连接问题

### 无法登录券商 `Cannot Login to Broker`

逐项打勾排查：
- [ ] API Key 和 Secret（或 Token、账号密码）填对了吗？有没有多粘了首尾空格？（对 5paisa/Flattrade/Dhan 等检查特定分隔格式）
- [ ] 在券商官网后台开通 API 权限了吗？接口服务状态正常吗？
- [ ] 券商要求固定 IP 白名单的话，你当前公网出口 IP 加进券商白名单了吗？
- [ ] **特定国内源前置检查**：
  - 用 `cngm`（掘金）时：本机掘金终端开了吗？已登录掘金账号吗？`gmterm-serv` 进程在跑吗？（Token 留空自动取 token 或终端连接都要求终端在线）
  - 用 `cntqsdk`（天勤）时：填的是快期账户用户名密码吗？检查 `app/.env` 的 `TQ_BROKER_ID` / `TQ_ACCOUNT_ID` / `TQ_ACCOUNT_PASSWORD` 三项——三项全满就是 `TqAccount` 实盘，若实盘账号密码错会登录失败；只想用快期模拟（`TqKq`）就把这三项留空并重启后端。

### 会话过期 `Session expired` 或 `Token invalid`

标准恢复流程：
1. 打开 **Select Broker**（`/broker`）。
2. 在对应券商卡片点 **Login with \<broker\>** 重新发起登录（在**10 分钟内**、且从发起它的那个窗口完成回调）。
3. 登录成功后**先核对资金、当前挂单和已有持仓**，确认无误再重启你的自动化策略（不要一上来就让策略以为还是空仓然后盲目补单）。

### 券商接口报错 `Broker API returned error`

| 报错原因 | 含义 | 正确处理 |
|---|---|---|
| 限频 `Rate limited` | 请求太密触发券商限频 | 降低请求频率，合并批量查询 |
| Token 无效 `Invalid token` | 会话过期 | 重新登录券商 |
| 服务不可用 / 网络中断 | 券商服务或网络暂时不可用 | **对于下单请求：先在券商核对订单、成交和持仓再决定是否重试——响应丢失不是订单被拒的证明** |
| 权限不足 `Permission denied` | API 权限范围不够 | 到券商开发者后台核对权限范围（如是否只开了行情没开交易权限） |

## 4. 下单与订单异常

### 订单被拒（Order Rejected）

去 **Order Book（订单簿）** 查看具体拒单原因（不要只看 toast 一闪而过）：

| 拒单原因 | 处理方法 |
|---|---|
| 保证金不足 `Insufficient margin` | 减小手数、释放已有占用保证金，或核对是否看错账户/杠杆 |
| 合约代码无效 `Invalid symbol` | 核对 symbol 格式与 exchange 配套，去合约主表搜索正确代码 |
| 休市 `Market closed` | 等交易所开市（注意期货夜盘与 A 股午休时段） |
| 价格超出涨跌停/保护范围 `Price out of range` | 检查限价单价格是否偏离现价太远或超出当日涨跌停板 |
| 数量无效 `Quantity invalid` | 检查是否整手（非加密须整数）、合约乘数 `lot size` 或冻结数量上限 |

### 合约找不到 `Symbol not found in master contract`

1. 核对代码写法（上游示例：股票 `SBIN` 不要写成 `sbin` 或 `NSE:SBIN`；期货期权要带到期/行权价完整段；国内按 `600519` + `SH` 或 `rb2510` + `SHFE` 等插件格式，不要带 `SHFE:` 前缀）。
2. 合约是否已到期摘牌（近月合约换月后老合约下架了）。
3. 打开侧边栏 **Master Contract**（`/master-contract`）检查主表状态，必要时重新下载更新。
4. 用合约搜索框搜名字片段找准确代码。

### 订单挂而不成交 `Order Not Executing`

检查四件事：
- [ ] 是不是限价单 `price` 离当前市价太远（想立即成交买价别低于卖一太多，或改用市价单前先评估滑点）？
- [ ] 合约流动性是否足够（冷门合约买一卖一价差大、盘口薄）？
- [ ] 数量是否超单笔限制？
- [ ] 可用保证金是否足够（挂单冻结资金后可能额度不够）？

### 重复下单（Duplicate Orders）——最危险的账户事故之一

常见三大成因：
1. TradingView/外部 Webhook 网络抖动把同一条警报发了多次；
2. 你的脚本写了「出错/超时自动 retry」，而第一次其实已发到券商；
3. 策略在实时每根 tick 上重复满足入场条件，没有加「已有持仓不再开」或「本根 bar 只触发一次」状态锁。

**预防与补救原则**：
- 策略和外部脚本实现**去重检测**（如记录已处理的信号 ID/bar 时间戳、持仓状态检查）。
- 补发或重发前**必须核对券商订单簿、成交记录和持仓**。
- **不要以为「智能单（placesmartorder）能替你自动去重」**：上游原文明确警告，智能单不会对不同提交的请求自动去重；而且当 `position_size=0` 且当前已空仓时，智能单反而会**按信号逻辑开出一笔新仓**（见 `smart-basket-split-orders.md`）！
- 检查 Webhook 平台设置里的重发次数与超时重试配置。

## 5. Webhook（外部警报推单）排错

> 注意 OpenLVPA MiniApp 网络形态：后端监听在 `127.0.0.1:<动态port>` 上，公网外部 TradingView 警报默认无法直接打进你本机回环，不要为此去乱开端口暴露实盘下单接口。本节主要适用于有公网受控部署的用户，或局域网/本机脚本发单排错。

- **收不到 Webhook**：
  - 检查目标地址是不是完整带了 `/api/v1/placeorder`（最常见错误是写成 `https://your-url/placeorder` 漏了 `/api/v1`）。
  - 健康检查用 `curl https://<地址>/health` 测连通性。
  - 核对 JSON 载荷字段齐全：`apikey`、`symbol`、`exchange`、`action`、`quantity`、`pricetype`、`product`。
- **Webhook 超时**：检查后端是否卡死或正被慢请求阻塞；去界面 Traffic Logs（流量日志）看收到请求的时间与处理耗时；外部推送端超时时间别设太短（或异步确认）。**超时后外部平台若重发，极易造成重复下单，优先用幂等检查**。
- **`Invalid API key`**：去 `/apikey` 重新复制最新 Key（不要在旧笔记里拿改前 Key）；检查 JSON 里有没有尾随空格或换行；确认 Key 没被重新生成过。

## 6. WebSocket 行情不更新

- **连不上 WebSocket**：
  - 上游独立部署的实时流服务常见默认端口为 `8765`（上游文档提示检查该端口与防火墙），**但在 OpenLVPA MiniApp 内，行情流由原生桥与 MiniApp 会话链路代理接入，不要自行去连写死的 `8765` 或改防火墙开端口**。MiniApp 图表不动先检查：页面是否处于登录态、券商/数据源实时行情订阅权限是否开通、合约是否正在交易时段。
  - 看浏览器控制台（桌面端开发者工具）是否有网络错误。
- **连上了但价格不跳动（Data Not Streaming）**：
  - 检查券商 WebSocket 连接状态与订阅标的代码是否正确（交易所+symbol 拼错会导致订阅了空气）。
  - 确认标的是否流动性太差长时间无成交（冷门远月合约几分钟没一笔成交很正常，看盘口 bid/ask 是否在变）。
  - 重启 MiniApp 后端（关闭 MiniApp 再打开）重建行情订阅会话。

## 7. 性能、内存与数据库变慢

- **下单/响应慢**：
  - 先看延迟监控（Latency Monitor）区分慢在哪一段：网络延迟（服务器离券商机房远）、本地处理慢（指标脚本太复杂/机器负载高）还是券商接口本身慢（高峰期券商网关拥堵）。
  - 网络慢考虑更靠近券商接入点的稳定网络；处理慢精简指标计算或降低查询范围；券商接口慢只能降频并关注券商公告。
- **内存占用越来越高**：
  - 检查是否有自定义指标在 `calc` 里无限累积数组、Python 策略里持有不断变大的列表或 DataFrame 不清理、挂载了过多窗格或订阅了海量合约行情。
  - 临时释放可重启 MiniApp 后端，并清理过旧的策略运行日志与无用历史缓存（清理数据库前先停后端并备份）。
- **数据库查询慢**：清理旧日志和过期分析缓存，或对历史数据进行归档；对 SQLite 可在**停服备份后**用 `sqlite3 db/openalgo.db "VACUUM;"` 回收空间（不要在运行中执行 VACUUM）。

## 8. 界面与登录问题

- **页面空白或报错加载不出**：
  - 在 MiniApp 内刷新界面（或重开 MiniApp 窗口）；
  - 确认后端 `openalgo-runtime.json` 端口可达、后端进程没有崩溃（看日志）；
  - 浏览器端打开按 Ctrl+Shift+R 强刷清缓存或试无痕窗口（排除旧缓存 Service Worker 干扰）。
- **登不上 OpenAlgo（管理员登录）**：
  - 检查大小写锁定（Caps Lock）是否开着；确认浏览器/内置视图启用了 Cookie。
  - 若开了 TOTP 双因素：检查手机时间与网络标准时间同步（TOTP 对时间漂移敏感）。
  - 忘记密码：上游提供 Forgot Password 流程（取决于是否配置了邮件服务；本地实例若无邮件服务，需按受控管理员重置流程处理，重置后所有会话与已发起券商登录全部失效）。
- **登录状态很快过期（Session Expiring Too Fast）**：
  - 上游会话过期时间由配置 `SESSION_EXPIRY_TIME` 控制（默认如 `03:00 IST`），注意它指的是**印度时间凌晨 3 点过期**这类固定/相对规则，不是「每 15 分钟不操作就踢你」。
  - **区分两种过期**：OpenAlgo 网页登录过期 vs 券商 Token 过期是两回事（界面可能还登着，但券商那边要你重登）。界面没有一个通用的「Settings > Security 超时滑块」或「记住我」勾选项，别在设置里找不存在的开关。

## 9. API 常见错误码与限频（429）

常见返回：

```json
{ "status": "error", "message": "Invalid API key" }
```

- `Invalid API key` → 核对 Key 准确且未重新生成。
- `Symbol not found` → 核对 `symbol` 格式和合约主表。
- `Insufficient margin` → 资金不足，补钱或减小数量。
- `Market closed` → 休市时段。
- `Rate limit exceeded` 或 HTTP **`429 Too Many Requests`** → 请求太频繁触发限频。

**遇到 429 怎么办**：
1. 立即降低调用频率（加 sleep、做本地缓存，行情快照别每秒无脑刷几十次）。
2. 在客户端实现**请求队列与退避重试（backoff）**，不要收到 429 立刻零延迟重试火上浇油。
3. 能用批量接口就别循环单条查（如一次 history/quote 批量拿多只，或用一次 optionchain 拿整链）。

## 10. 日志去哪看（OpenLVPA 位置校准）

- 上游独立版常见路径：`logs/openalgo.log`（用 `tail -f logs/openalgo.log` 跟踪，`grep -i error` 过滤错误），以及数据库错误日志 `log/errors.jsonl`、策略运行日志 `log/strategies/`。
- **OpenLVPA MiniApp 内的日志落点**（以真实文件为准）：
  - `<MiniApp根>\logs\server.log`（后端服务日志）
  - `<MiniApp根>\logs\supervisor.log`（MiniApp 后端启停看护日志）
  - `<MiniApp根>\app\log\strategies\` 或日志查看器里的策略托管日志（`/python` 与 OpenScript 各按部署 ID 查）
  - OpenAlgo 界面内的 **Live Logs**、**Traffic Logs** 与 **Logs > Security** 页面（查拒单、接口调用频率与异常请求最直观）。
- 典型日志含义对照：

```
[ERROR] Failed to place order: Symbol not found  -> 查 symbol/exchange 格式与合约主表
[ERROR] Broker API error: Session expired        -> 去 /broker 重新登录券商
[WARNING] Rate limit approaching                 -> 接近限频阈值，立刻降请求频率
[ERROR] Database locked                          -> 正常停服重启，排查外部占用数据库进程
```

## 11. 备份、恢复与「全量重置」红线

### 上游备份/恢复原理（供参考）

上游恢复流程是：先停止服务 → 备份当前 `db/` → 把备份文件拷回 `db/` → 重启。**恢复数据库时必须连同当时的 `.env`（含 `API_KEY_PEPPER`、`FERNET_SALT`、`APP_KEY`）一起还原**，否则加密券商 token 解不开。

### 上游「全量重置」（Clear databases）为什么危险

上游排错最后一步写着删除 `db/*.db` 再重启——**这会同时抹掉管理员账户、模拟账本、API Key 记录、策略配置和已保存的券商凭据**！
- 在 OpenLVPA 中**绝对不要**随手删 `app/db/openalgo.db`、`app/db/sandbox.db` 或改 `app/.env`：管理员密码、加密密钥配对和你的账本都在里面，删错且没备份会导致无法登录或券商凭据永久无法解密。
- 遇到疑难杂症需要清库重来时，务必先把整个 `app/db/` 与 `app/.env` 完整复制备份到别的目录，确认不再需要旧数据或已经导出 CSV 后再操作。

## 12. 向社区求助前准备什么（官方渠道）

OpenAlgo 是社区驱动项目（无厂商商业客服热线），求助前把下面信息整理齐能大幅提高别人帮到你的概率：

1. OpenLVPA / OpenAlgo 版本标识（安装包版本 `0.0.1`、MiniApp `meta.json` 版本及运行信息）。
2. **完整原始报错文字**（别只发一句「下不了单」）。
3. **可复现的最小步骤**（在哪一页、点了哪个按钮、传了什么参数——**把 apikey、券商密码、Token 全部打码再发**！）。
4. 相关日志片段与截图（同样检查截图右上角是否露了资金账号或 API Key）。
5. 当前数据源/券商名称、合约代码与交易所代码、当时模式（Live 还是 Analyze）。

官方支持渠道：

| 渠道 | 适合问题 | 链接（经 `system.openExternal` 打开） |
|---|---|---|
| GitHub Issues | 软件 Bug 报告、功能建议 | `https://github.com/marketcalls/openalgo/issues` |
| Discord 社区 | 使用答疑、与其他交易者交流 | `https://openalgo.in/discord` |
| 官方文档站 | 查最新英文文档与接口字段 | `https://docs.openalgo.in` |

（Agent 或网络不便直连境外站点时，先把本资料库 `references/` 对应主题的中文教程读一遍，80% 的新手问题都能在这里找到答案。）
