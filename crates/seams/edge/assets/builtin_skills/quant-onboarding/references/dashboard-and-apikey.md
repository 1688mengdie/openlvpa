# 仪表盘总览与 API Key 管理

> - 来源：`docs/userguide/07-dashboard-overview/README.md` 与 `docs/userguide/09-api-key-management/README.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/07-dashboard-overview/README.md`、`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/09-api-key-management/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 一、Dashboard（`/dashboard`）怎么看

登录后从侧边栏或顶栏进入 Dashboard（手机窄屏在底部导航栏）。它显示**当前执行模式**下的资金概览和合约主表下载状态。

### 五张账户卡片

| 卡片 | 含义 |
|---|---|
| Available Balance（可用余额） | 资金服务返回的可用现金 |
| Collateral（抵押品/担保价值） | 资金服务返回的抵押价值 |
| Unrealized P&L（浮动盈亏） | 当前持仓按市值计价（mark-to-market）的未实现盈亏 |
| Realized P&L（已实现盈亏） | 已平仓入账的盈亏 |
| Utilised Margin（已用保证金） | 当前持仓占用的保证金 |

- **数值取决于当前模式**：处于 **Analyze**（Analyzer）模式时，这些卡片用的是本地模拟账本（sandbox）资金；切到 **Live** 才是当前券商账户资金。它们也不等同于整个投资组合的总资产估值（不含券商未归一化返回的理财、冻结等其他资产）。
- **刷新时机**：页面打开时加载，并在相关订单事件、模式切换后刷新。上游明确说明：Dashboard 不承诺固定每 30 秒刷新资金，也不承诺实时流式推送持仓盈亏；盯持仓盈亏请去 Positions（`/positions`）页或 PnL Tracker 页。
- **顶栏重要徽标**：
  - 券商徽标：当前登录的是哪家券商。
  - **Live / Analyze 徽标与切换开关**：这是全局单实例开关。把它关掉（从 Analyze 切回 Live），后续符合条件的下单请求会**直接发往真实券商**！切换前先确认正在运行的策略与已有持仓。
  - 主题切换与个人菜单（Profile，含 API Key 入口）。

### 合约主表状态（Master Contract）

| 状态 | 含义与动作 |
|---|---|
| Checking | 每 5 秒检查一次状态中，稍候 |
| Downloading | 正在下载/更新合约主表，等完成 |
| Ready（附合约数） | 主表就绪，可以搜索合约、启动依赖代码映射的策略 |
| Error | 下载失败：检查券商连接与应用日志（侧边栏 Master Contract 页有详情） |

**合约搜不到时，第一件事就是看 Master Contract 是否 Ready。**

### 数据加载不出来时的排查

- 券商会话过期：去 Select Broker（`/broker`）重新登录券商（OpenAlgo 网页登录态可能还有效，两层会话独立）。
- OpenAlgo 登录态过期：重新输入管理员用户名密码登录。
- 资金接口报错：先读报错信息与应用日志，**不要看到余额显示 0 就当连接正常下单**。
- 合约缺失：等主表完成或处理主表报错。

## 二、API Key 管理（`/apikey`）

### 生成规则与存储

- 每个用户只有**一条当前有效**的 OpenAlgo API Key 记录。
- 服务端生成 32 字节随机数并做 hex 编码，得到 **64 位十六进制字符串**。
- 数据库保存用于验证的 Argon2 哈希以及供已认证界面/集成使用的加密副本（与 `.env` 中 `API_KEY_PEPPER`/`FERNET_SALT` 等密钥体系配合）。

### 安全纪律

- 把 Key 当交易密码对待：存进密码管理器或环境变量（如 `OPENALGO_API_KEY`）。
- 绝不提交进 git、贴到公开 Issue/群聊/截图里，也不要写进给 AI 的公开提示词模板。
- 怀疑泄露立即在 `/apikey` 点重新生成。**重新生成立即作废旧 Key，没有宽限期、也不支持一个用户同时挂多把有效 Key**。
- 轮换后必须同步更新外部客户端与 Webhook、Python 策略、SDK 客户端、Excel 配置中的 Key。OpenBitFun 预置的 OpenAlgo MCP `args` 为 `[<释放目录>/openalgo_start.py, "--mcp", "<释放目录>/app/mcp/mcpserver.py"]`（不含 Key），Key 由 `run_mcp` 从 MCP 配置 `env.OPENALGO_API_KEY` 读取；轮换后必须把新 Key 更新到 MCP 设置 JSON 的 `mcpServers.openalgo.env.OPENALGO_API_KEY`，再在原生 MCP 设置界面重连生效。验证顺序：先调只读接口，再在 Analyzer 模式测下单行为。

### 怎么用 Key 调接口

大多数 `/api/v1/*` 接口要求把 `apikey` 放在 **JSON 请求体**里，不要想当然用 `Authorization: Bearer` 头（仅少数 Telegram/WhatsApp 服务端点明确接受 `X-API-KEY` 头，以各接口文档为准）：

```json
{
  "apikey": "<你的64位Key>",
  "strategy": "MyStrategy",
  "symbol": "SBIN",
  "exchange": "NSE",
  "action": "BUY",
  "quantity": 1,
  "pricetype": "MARKET",
  "product": "MIS"
}
```

在 OpenLVPA 的 MiniApp 页面内，`worker.js` 桥接层负责维护会话 Cookie 与 CSRF Token，不会自动补 `apikey`；`apikey` 由前端各 API 调用点从 `useAuthStore.apiKey` 显式携带，外部 Python 脚本与 curl 调用也必须自己带。

Python 官方 SDK（`openalgo` 包）示例（**注意 host 端口要换成你实例 `openalgo-runtime.json` 里的实际 `port`，不要照抄 5000**）：

```python
import os
from openalgo import api

client = api(
    api_key=os.environ["OPENALGO_API_KEY"],
    host="http://127.0.0.1:<实际port>",  # 上游独立默认 5000；OpenLVPA 读 openalgo-runtime.json 的 port
)
```

### Order Mode（订单模式）：`auto` 与 `semi_auto`

`/apikey` 页面还能设置当前账户的订单模式（存在服务端，对该用户 API Key 发起的下单生效）：

| 模式 | 行为 |
|---|---|
| `auto`（自动） | 支持的下单请求立即进入当前生效的 Live 或 Analyzer 链路执行 |
| `semi_auto`（半自动） | 符合条件的实盘下单类型先进入 **Action Center（操作中心）** 排队，等人工点击批准后才发往券商 |

`semi_auto` 细节（上游核实）：

- 进入审批队列的下单类型：普通单、智能单、篮子单、拆单、期权/多腿期权、`placegtt` 等。多腿单批准执行后保留各子单 ID，GTT 保留触发 ID。
- **在 `semi_auto` 实盘模式下被服务直接拦截（不排队）的危险操作**：平仓（close）、撤单（cancel）、全部撤单（cancel-all）、改单（modify）、改 GTT、撤 GTT 等破坏性/变更类操作会被服务端拒绝（需用户到界面手动做）。
- **只读调用**（查资金、查行情、查持仓）不进审批队列，直接返回。
- GTT 挂单目前上游只在 Dhan 和 Zerodha 开放能力门（不支持券商返回 HTTP 501）。国内数据源场景请以对应插件实际支持为准，不要默认 GTT 可用。
- **读不出订单模式时的安全兜底**：如果数据库繁忙/故障或存储的模式缺失导致读不出 `auto`/`semi_auto`，系统**不会默认按 `auto` 放行**，而是拒绝下单并提示「OpenAlgo could not read whether this account needs your approval... Nothing was sent」。此时既未发往券商也未入审批队列，稍候重试是安全的。
- **Analyzer 切换限制**：`semi_auto` 模式下 API（含 `/api/v1/analyzer/toggle`）不能切换 Analyzer 开关，必须由用户在已登录界面顶栏手动切换。

### API Key 的边界

- Key 绑定的是当前用户的活跃券商会话：券商未登录时，即使 Key 正确也会报 `Broker session not found`。
- 没有按 Key 细分的操作勾选框；约束来自请求 schema、Analyzer 状态、Action Center 模式、服务层限制与 `.env` 限频配置。
- Key 不能用来登录网页管理路由、改管理员密码或改券商密钥。
- 报错速查：
  - `Invalid API key`：检查是否复制了多余空格、是否在重新生成后仍在用旧 Key。
  - `Validation error`：核对字段名（是 `pricetype` 不是 `price_type` 给 REST，注意官方 Python SDK 方法签名用 `price_type=` 而底层 JSON 转为 `pricetype`）。
  - 订单一直挂着不动：看是不是 `semi_auto` 在 Action Center 等人批准。
  - 限频响应：查看 `.env` 中该端点的限频配置，降低调用频率。
