# Action Center 审批模式与安全设置面板（`/logs/security`）

> - 来源：`docs/userguide/09-api-key-management/README.md`、`docs/userguide/27-security-settings/README.md` 与 `docs/api/analyzer-services/analyzertoggle.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/27-security-settings/README.md`、`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/09-api-key-management/README.md`、`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/api/analyzer-services/analyzertoggle.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 一、Action Center（操作中心）与订单模式配合

上游的 Action Center（在 OpenAlgo 界面菜单/侧边栏进入 Action Center 页）负责存放等待人工批准的操作请求。它与 API Key 页面的订单模式（Order Mode）联动：

### 1. `auto` 与 `semi_auto` 对各类操作的真实处理

| 操作类别 | `auto` 模式 | `semi_auto` 模式（非 Analyzer 实盘状态下） |
|---|---|---|
| 只读查询（行情、资金、持仓、合约） | 立即执行 | **立即执行，不进审批队列** |
| 普通下单 `placeorder` | 立即发往当前生效链路（Live 或 Analyze） | **进入 Action Center 待人工批准**（若在 Analyze 模拟模式下，按当前模式沙箱链路处理） |
| 智能单 / 篮子单 / 拆单 | 立即执行 | 进入审批；批准后批量执行，**保留各子单 ID** |
| 期权 / 多腿期权单 | 立即执行 | 进入审批 |
| GTT 挂单（`placegttorder`） | 立即执行（受券商能力门限制，仅部分券商支持） | 可进审批；批准后保留 GTT 触发 ID |
| **平仓 close、撤单 cancel、全部撤单 cancel-all、改单 modify、改/撤 GTT** | 按接口规则执行 | **被服务端直接拦截（拒绝），不排队！** |

为什么最后一条很重要：
- 很多新手（甚至写代码的 AI）以为「`semi_auto` 就是所有操作都进队列等人点同意」，于是写了个自动止损平仓脚本，发现调用 `closeposition` 或撤单返回 4xx 错误就懵了。
- 上游设计是：**在 `semi_auto` 实盘模式下，平仓、撤单、改单等变更既有委托/持仓的危险操作由服务直接 block**。所以这些操作需要用户在 OpenAlgo 界面（持仓页、订单簿）手动执行。
- 在 **Analyzer 模拟模式**开启时，`semi_auto` 的拦截口径不同（Analyzer 下很多操作走沙箱，模式切换本身由 UI 控制）。实测行为时先看返回的 HTTP 状态码与 `mode` 字段。

### 2. 审批结果不是成交结果

当请求被批准执行后：
- 普通单拿到 `orderid`，仍然只是**券商受理**，需再去订单簿和成交簿确认是否成交。
- 多腿（篮子、拆单、多期权）批准执行后可能部分腿成功、部分失败，返回的子订单 ID 要逐条核对。
- 待审批期间如果你改变了主意，去 Action Center 拒绝或忽略即可，未批准的单子不会发往券商。
- 策略 Python 托管或 Agent 重复提交相同订单前，先查 Action Center 是否已经有对应的 `pending_order_id` 在排队。

## 二、Security 安全仪表盘（`/logs/security`）

OpenAlgo 的安全体系由五层组成：管理员身份认证（密码 + 可选 TOTP）、哈希存储的 API Key、请求限频（rate limits）、IP 封禁中间件（IP-ban middleware）以及可选 TOTP。

登录后打开 **Logs > Security** 或直接访问 `/logs/security` 进入安全面板。注意：**它是管理滥用阈值和 IP 封禁的运维面板，不是通用防火墙，也没有 CIDR 白名单功能。**

### 面板能看到和操作什么

- 查看：当前活跃封禁列表、404 扫描尝试、无效 API Key 尝试、登录活动记录、当前活跃的应用会话（Web Session）以及汇总安全统计。
- 操作：
  - 手动封禁或解封一个合法的 IPv4 / IPv6 地址；
  - 解析最近观察到的主机名（host）并封禁匹配到的 IP 地址；
  - 清除某个 IP 的 404 追踪计数；
  - 修改自动封禁阈值参数；
  - 清除登录活动记录。
- 所有 `/security` 下的后台路由都要求**有效的 OpenAlgo 登录会话**且受限频保护（不是拿 API Key 就能改安全设置）。

### 自动封禁默认参数

阈值持久化保存在设置数据库中，上游当前默认值：

| 配置项 | 默认值 |
|---|---|
| Automatic banning（自动封禁开关） | **Off（关闭）** |
| 24 小时内 404 尝试次数阈值 | 100 次 |
| 404 封禁时长 | **0 小时（表示永久封禁）** |
| 24 小时内无效 API Key 尝试次数阈值 | 100 次 |
| 无效 API Key 封禁时长 | **0 小时（永久）** |
| 累犯上限（Repeat-offender limit） | 2 次封禁后永久封 |

规则细节：
- 开启自动封禁时，**localhost（本机回环地址）会被自动排除**，不会把自己本机封死。
- 封禁时长设 `0` 代表永久；累计被封达到「累犯上限」后，后续封禁也升级为永久。
- 无效 Key 追踪器存的是 Key 的哈希而不是原始 Key 明文；404 追踪器只保留有限数量的访问路径样本供事后排查。
- 新手开启自动封禁前建议先用非 0 的短封禁时长（如 1 小时）观察，确认阈值合理后再考虑永久封禁，避免误封自己或反向代理出口 IP。

## 三、客户端 IP 信任（`TRUST_PROXY_HEADERS`）与网络安全

- 默认情况下，OpenAlgo 把直连它的网络对端（immediate peer）当作客户端 IP。
- 只有当你前面架了一层**受控的唯一入口反向代理**（如自建的 nginx / Caddy）时，才把 `.env` 里的 `TRUST_PROXY_HEADERS=True` 打开。开启后它才会信任 `CF-Connecting-IP`、`True-Client-IP`、`X-Real-IP`、`X-Forwarded-For` 等头。
- **风险警告**：如果把 Flask 端口直接暴露到公网同时打开 `TRUST_PROXY_HEADERS=True`，攻击者可以伪造这些 HTTP 头来绕过限频和 IP 封禁（甚至嫁祸封禁别人的 IP）。
- 如果确实需要「只允许某些 IP 段访问」的 CIDR 白名单：OpenAlgo 中间件本身不提供，请用**系统防火墙、云安全组、VPN 或反向代理访问策略**来实现。

## 四、凭据与会话安全基线（逐条照做）

1. **使用独立强密码并开启 TOTP**：管理员密码不要复用任何券商/邮箱密码；在账户安全设置中启用 TOTP 双因素认证。
2. **保护 `.env`、数据库与备份文件**：
   - `.env` 含 `APP_KEY`、`API_KEY_PEPPER`、`FERNET_SALT`，界面保存的券商密钥与 token 都用这套密钥加密，**永远不要提交进 git 或发给他人**。
   - 密钥轮换（改 pepper/salt）时系统会同步重加密相关保存项，但若你手动覆盖 `.env` 又不走重加密流程，已存加密数据会报废。
   - 本地 Docker 部署时 `start.sh` 在数据库旁保存的安全密钥副本权限收紧为 `0600`（仅属主可读）。
3. **API Key 没有「只读勾选框」**：一把有效 OpenAlgo API Key 在 REST 层面可以调用所有公开接口（受模式与限频约束）。想限制 AI Agent 只能查数据、不能下单，**务必在 OpenBitFun 的 OpenAlgo MCP 环境变量里设 `OPENALGO_MCP_READ_ONLY=1`**，把只读边界收在 MCP 层；给外部不可信客户端的 Key 谨慎发放。
4. **券商登录的会话绑定**：券商登录只能从发起它的浏览器完成回调（或用券商返回的一次性 state，10 分钟内有效）。切换或登出账号时，未完成的券商登录会被取消。
5. **公网部署须终止 TLS**：上游服务器安装器会配 nginx 与 HTTPS 证书；在 OpenLVPA 个人桌面/本地 MiniApp 场景下后端绑定本机回环（`127.0.0.1`）即可，不要把 OpenAlgo 端口直接映射到公网裸奔。远控请走 OpenBitFun 原生远控会话链（NSH 手机 App/浏览器），而不是把 `127.0.0.1` 暴露出去。
6. **异常排查顺序**：发现莫名拒单或登录不上时，先看 Security 面板的「活跃封禁」「404 尝试」「无效 Key 尝试」以及 Traffic Logs（流量日志），确认是不是自己或某个旧脚本拿错 Key 在疯狂重试导致触发限频/封禁。
