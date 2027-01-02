# 通用券商连接机制：密钥来源、登录会话与切换规则

> - 来源：`docs/userguide/06-broker-connection/README.md` 与 `docs/broker-integration-guide.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/06-broker-connection/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 1. 插件化券商框架

OpenAlgo 从 `broker/<名称>/` 目录加载券商适配器，插件目录就是可用券商的权威清单。上游自带 40 个券商插件目录（如 `zerodha`、`upstox`、`angel`、`fyers`、`dhan`、`kotak`、`coindcx`、`deltaexchange` 等）；OpenLVPA 在此基础上合入国内与公共数据源插件（如 `cngm`、`cntqsdk`、`cnhistory`、`cnquotes` 等）。

每个插件根目录有 `plugin.json`，声明支持的交易所代码列表、券商类型、是否支持杠杆配置等能力。应用启动时缓存这些能力，前端据此显示可选项。

一个标准插件内部职责划分（供理解报错发生在哪一层）：

- `api/auth_api.py`：登录认证，返回券商 token。
- `blueprints/brlogin.py`：接收 `/broker` 发起的登录请求与 `/<broker>/callback` 回调，登录成功由 `handle_auth_success()` 把 token 写入加密存储与当前会话。
- `api/order_api.py`：下单、改单、撤单、查单等执行接口。
- `api/data.py`：历史 K 线、行情快照等数据接口。
- `api/funds.py`：资金/保证金查询。
- `mapping/`：合约代码与交易所符号映射。
- `database/master_contract_db.py`：合约主表下载与本地库构建（登录后异步下载）。
- WebSocket 流模块：实时行情订阅。

## 2. 凭据从哪里来：`.env` 优先于界面保存

OpenAlgo 从两个地方读券商密钥，优先级明确：

1. **`.env` 文件优先**：当 `.env` 中 `REDIRECT_URL` 指向某券商且 `BROKER_API_KEY` 已设置时，该券商始终用 `.env` 里的密钥登录。在 Broker Configuration 界面给这个「已在 `.env` 指定的券商」保存密钥，实际会写回 `.env`，界面上的「Forget this broker（移除密钥）」对它无效——要去 `.env` 删除对应行。
2. **OpenAlgo 界面加密保存**：打开 **Broker Configuration**（Select Broker 顶栏按钮、券商卡片上的 Configure/Edit keys，或 Profile > Broker），选择券商填入字段保存。密钥加密入库、与券商及字段绑定，保存后页面只显示 API Key 的前几个字符和「是否已存 Secret」，不再完整回显；保存立即生效，无需重启后端。

`.env` 常见变量对照：

| `.env` 变量 | Broker Configuration 对应项 | 说明 |
|---|---|---|
| `BROKER_API_KEY` | 券商 API Key 字段（页面用各券商自己的叫法） | 各适配器格式不同（例如有的要 Token、有的是 App ID） |
| `BROKER_API_SECRET` | Secret 字段 | 密钥或口令；部分国内源可填 account_id 或密码 |
| `BROKER_API_KEY_MARKET` / `BROKER_API_SECRET_MARKET` | 行情专用 Key / Secret | 部分 XTS 架构券商的行情授权 |
| `REDIRECT_URL` | Redirect URL（回调地址） | 需要跳转回调的券商：默认用服务地址拼 `/<broker>/callback` |
| `VALID_BROKERS` | （不在页面显示） | 允许在列表中出现的券商标识，逗号分隔 |

- 部分券商还需要额外 `.env` 项（如特定 client_id 或 vendor_code），按其卡片提示和官方开发者后台说明填写。
- 5paisa、Flattrade、Dhan 等保存时会检查特定分隔格式（如 `:::` 布局），格式不对会在保存时报错。
- 若要改用界面管理密钥：备份 `.env` 中的密钥后，把 `REDIRECT_URL`、`BROKER_API_KEY`、`BROKER_API_SECRET` 清空并重启后端，再到界面保存。OpenLVPA 中修改 `app/.env` 后需重启 MiniApp 后端生效。

## 3. 发起登录与 10 分钟窗口

1. 先登录 OpenAlgo 管理员账户。
2. 打开 **Select Broker**（`/broker`），搜索券商卡片。未配密钥的卡片显示 **Configure**，先填密钥；已配密钥显示 **Login with \<broker\>**。
3. 按券商类型完成验证：跳转券商官方授权页、在 OpenAlgo 内填动态口令/二次验证表单，或用已存密钥一键登录（如天勤账号密码）。
4. 成功后回到 Dashboard，等合约主表（Master Contract）状态变为 **Ready** 再开始合约搜索或跑策略。

**回调安全与时效规则**（上游原文核实）：

- 券商登录由服务端发起，回调只接受**发起登录的那个浏览器**带来的结果，或券商返回的一次性 state；state **只能用一次且在 10 分钟内有效**。
- 因此在 OpenLVPA 中，请在当前打开的 MiniApp 窗口里点登录并走完流程；不要把回调链接复制到另一台设备或另一个浏览器里打开。超时或被拦截就回 `/broker` 重新点登录。
- 另一个券商正在登录中时，当前已登录券商继续保有自己的密钥与会话，新密钥只有在新登录完整成功后才切换生效。

## 4. 单券商会话与多设备规则

- **同一时刻只有一个活跃券商交易会话**：你可以保存多家券商的密钥，但同一 OpenLVPA/OpenAlgo 实例只有一个当前交易券商。
- **切换券商**：登录新券商成功后，原券商交易会话被替换（行情路由对历史 K 线等可能有公共源回退，但下单只发往当前活跃券商）。切换前务必确认旧券商侧无未处理委托和需要管理的持仓。
- **登出与改密连带清理**：登出 OpenAlgo、修改密码或重置密码会终止所有设备上的 OpenAlgo 登录会话，并取消所有尚未完成的券商登录流程。
- **重启后**：token 存于加密 token 存储中，部分券商会话可跨重启复用，部分券商（或有日切规则的券商）要求每天重新登录。

## 5. 会话过期与排错顺序

遇到「Session expired / Token invalid / Broker session not found」：

1. 打开 `/broker`（Select Broker），在对应券商卡片重新发起登录。
2. 检查是否需要先做平台侧验证（如掘金需本机 `gmterm-serv` 运行；天勤需检查快期账户状态）。
3. 登录后确认 Dashboard 资金卡有真实返回（**资金返回 0 不等于连接有效**，可能是接口异常或字段未映射，要看报错与日志）。
4. 确认合约主表 Ready 后再下单。合约找不到多半出在主表未就绪或交易所/代码写错，而不是下单接口本身。
