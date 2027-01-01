# 模拟盘与 Analyzer：下首笔模拟单

本篇说明 OpenAlgo Analyzer 模拟模式的真实边界、如何开启并核对模拟模式、从界面下首笔模拟单、查询委托/成交/持仓，以及 Analyzer 与人工审批、MCP 只读保护和超时纪律之间的关系。

## 1. Analyzer 模拟模式是什么

Analyzer 是 OpenAlgo 原生内置的执行沙箱：**开启后，支持的交易与账户操作被路由到本地模拟账户而不是实盘券商柜台**。

- **数据落点**：模拟委托、成交、持仓、资金与配置存在独立的 SQLite 数据库 `<MiniApp根>\app\db\sandbox.db`（源码路径 `db/sandbox.db`，进程 cwd 为 `app/`），与实盘券商账户完全隔离。
- **行情来源**：模拟撮合使用当前活跃券商行情服务的真实价格（WebSocket 行情可用时用实时流，不可用时回退轮询）。因此国内期货做模拟下单通常仍需要一个有行情权限的券商会话（例如已登录 `cntqsdk` 或 `cngm`），但**不会因为下单动作把单子发到实盘券商**。
- **撮合机制边界**：`MARKET` 市价单可按当前价格成交；`LIMIT`、`SL`、`SL-M` 限价/止损单在条件满足前会保持挂单（pending）。Analyzer 是执行沙箱，**不是交易所撮合模拟器或组合回测引擎**：本地风控只近似模拟 RMS、杠杆、强平与滑点，与真实券商的排队优先级、部分成交、限频和交易所微观结构会有差异。
- **全局生效**：Analyzer 模式对单用户实例是**应用级全局开关**，不是按 API Key 分开设置的。关掉 Analyzer 后，支持的下单流立即恢复走实盘券商链路。

## 2. 如何开启并确认 Analyzer

### 2.1 界面开启（首选）

1. 登录 OpenAlgo MiniApp 后，在顶部工具栏找到模式开关（在手机上点开 **Menu**，开关位于菜单顶部）。
2. 将开关切到 **Analyze**（关闭状态显示 **Live**）。
3. 下单前目视确认界面顶部/徽标显示 **`Analyze` 徽标**，并确认提示栏显示类似 `ANALYZER MODE ACTIVE` 的状态。若显示 `Live` 说明处于实盘模式。

### 2.2 `/sandbox` 模拟账户设置页

在界面导航到 `/sandbox`（沙箱设置页）可查看和调整模拟参数。全新数据库默认值如下（注意这是本地沙箱默认参数，不代表任何券商承诺）：

| 配置项 | 默认值 |
|:--|:--|
| 初始资金 | INR 10,000,000（1 千万，单位标签沿用上游 INR 显示；可按需重置） |
| 自动重置资金 | 关闭（Never）；开启后默认重置时间为 `00:00 IST` |
| 挂单检查间隔 / 持仓 MTM 更新间隔 | 5 秒 / 5 秒 |
| MIS 自动强平参考时间 | NSE/BSE/NFO/BFO `15:15 IST`；CDS/BCD `16:45 IST`；MCX `23:30 IST`；NCDEX `17:00 IST`（印度时区） |
| 默认杠杆倍数 | 股票 MIS 5x / CNC 1x、期货 10x、期权买 1x、期权卖 1x |

### 2.3 接口与 MCP 查询/切换

- 原生 REST 接口（JSON body 需带 `apikey`）：
  - `POST /api/v1/analyzer`（查询当前模式）
  - `POST /api/v1/analyzer/toggle`（切换模式，body 如 `{"apikey": "<key>", "mode": true}`）
- MCP 工具（位于 `mcpserver.py`）：
  - `analyzer_status`：查询当前是否处于 Analyzer 模式，归属 `account` 工具集，是**只读工具**，开启只读 MCP 也可用。
  - `analyzer_toggle`：切换 Analyzer 开关，源码归属 **`orders` 工具集且标记 `destructive=True`（写工具）**。因此：
    - 开启 `OPENALGO_MCP_READ_ONLY=1` 时，`analyzer_toggle` **不会出现在 `tools/list` 里**，属于正常的安全保护行为；
    - 开启 `semi_auto`（半自动人工审批）时，API 也不能切换 Analyzer，必须人工在已登录 UI 顶部切换。

## 3. 下首笔模拟单（界面操作步骤）

以下以图表下单或 API Playground 为例（国内期货示例字段请按实际合约调整）：

1. **前置核对**：
   - [ ] 已在 `/broker` 登录券商/行情源，Dashboard 正常显示；
   - [ ] 已在 `/apikey` 生成 API Key；
   - [ ] 顶部模式开关显示 **`Analyze`**（不是 `Live`）；
   - [ ] 已到 `/sandbox` 确认模拟资金充足（默认为 1 千万 INR 数值额度）。
2. **方式 A：图表终端下单面板（推荐）**
   - 打开 `/charts`，选好合约（如国内期货主力合约）；
   - 在顶部工具栏设置 **Product**（产品类型）与 **Quantity**（数量，不小于合约 `lotsize`/最小下单单位）；
   - 点击顶部或下单面板中的买/卖方向按钮提交模拟单。
3. **方式 B：API Playground 表单**

   从 Dashboard 进入 **API Playground**，在 **Place Order** 表单中填写：

   | 字段 | 示例值 | 说明 |
   |:--|:--|:--|
   | Symbol（合约代码） | 按券商合约格式填写（如 `rb2505` 或上游示例 `SBIN`） | 国内期货代码格式与 `cngm`/`cntqsdk` 合约映射一致；不确定时先用 MCP `search_instruments` 或合约搜索确认 |
   | Exchange（交易所） | 国内期货如 `SHFE`/`DCE`/`CZCE`（上游股票示例为 `NSE`） | 必须与合约所属交易所一致 |
   | Action（方向） | `BUY` 或 `SELL` | 开仓方向 |
   | Quantity（数量） | `1`（先下最小手数测试） | 按手/合约单位计 |
   | Price Type（价格类型） | `MARKET`（或 `LIMIT`） | 市价单通常更快成交以验证链路 |
   | Product（产品类型） | 默认常为 `MIS`（MCP 下单工具 `product` 默认也是 `"MIS"`） | 国内期货隔日/普通持仓通常需按券商支持改为 `NRML`（股票现金交割用 `CNC`），下单前确认当前券商支持哪些值 |
   | Strategy（策略标签） | 例如 `MyFirstOrder` | 界面自定义标签；MCP 下单工具默认 `strategy` 为 `"python mcp"` |

4. 点击 **Place Order**，记录返回的订单编号（`order_id`）。市价模拟单通常立即成交；限价单若未到价会在委托簿中显示 pending。

## 4. 查询委托簿、成交簿与持仓

在 `/charts` 底部 Dock 点击 **Orders（订单）**、**Positions（持仓）**、**Trades（成交）** 标签页，或在主导航打开 Orderbook / Positions 页面查看模拟结果。

通过 MCP 查询（全部是只读工具，默认 `account` 工具集，开启 `OPENALGO_MCP_READ_ONLY=1` 也可调用）：

| MCP 工具 | 用途 |
|:--|:--|
| `get_order_book` | 获取当前全部委托列表及状态（pending / complete / rejected / cancelled） |
| `get_trade_book` | 获取成交流水明细 |
| `get_position_book` | 获取持仓列表（区分当日/隔夜等口径） |
| `get_open_position` | 按合约查询单个未平仓位 |
| `get_order_status` | 按 `order_id` 精确查询某一笔委托最新状态 |
| `get_funds` / `get_holdings` | 查询账户资金与持仓资产（Analyzer 开启时读取沙箱资金） |
| `analyzer_status` | 再次确认当前仍处于 Analyzer 模式 |

Agent 读 MCP 返回结果时注意：业务数据位于返回 JSON 的 **`data`** 键下，旁边的 **`_openalgo_mcp_security`** 是来源风险与安全提示元数据（防提示注入信封），不是行情或持仓字段。

## 5. Analyzer、人工审批（Semi-Auto）与 MCP 风控的关系

这三层保护解决不同层面的风险，可以同时开启：

1. **Analyzer 模式（执行层隔离）**：决定订单进本地 `sandbox.db` 还是真实券商柜台。适合验证策略逻辑、流程与 MCP 工具链路。
2. **Semi-Auto 人工审批（审批层拦截）**：在 `/apikey` 页面把 Order Mode 设为 `semi_auto` 后，符合范围的实盘下单请求（普通、smart、basket、split、期权等多腿委托及 GTT 下单）会被放入 **Action Center（操作中心）** 队列，必须由用户本人在 Action Center 点击批准后才发出；只读查询不进审批队列。注意 `semi_auto` 下撤单、改单、平仓等破坏性操作被上游服务拦截，且不能通过 API 切换 Analyzer——**这是「人工审批闸门」，它不属于通用代码沙箱，也不要和 Analyzer 混为一谈**。
3. **MCP `OPENALGO_MCP_READ_ONLY`（工具暴露层保护）**：Agent 默认建议配置 `"OPENALGO_MCP_READ_ONLY": "1"`，此时 MCP 的 **37 个只读工具**可见，14 个写/破坏性工具（11 个 `orders` 工具含 `place_order`/`cancel_order`/`analyzer_toggle` 等，加上 `utility` 里发 Telegram/Slack/Discord 告警的 3 个工具）直接从 `tools/list` 隐藏。Agent 即使想下单也调不到写工具。

### 先充分模拟验证再考虑实盘的原因

- Analyzer 模拟成交忽略真实排队滑点与部分成交，模拟杠杆/强平参数与期货实盘柜台规则不完全一致；
- 即便开了 Analyzer，用实盘凭据的券商会话本身可能仍具备真实下单权限——一旦误关 Analyzer，订单就会进入实盘；
- 实盘前正确顺序：先 `OPENALGO_MCP_READ_ONLY=1` 验证只读取数 → 开启 Analyzer 跑通策略与下单/查单流程 → 用 Analyzer 或快期 `TqKq` 模拟做充分验证 → 人工复盘风控规则与仓位上限 → 最后才由**用户本人**决定是否关闭模拟进入实盘，且全程保留券商官方交易软件作为最终核仓入口。

## 6. 实盘纪律：`retry_safe: false` 绝不盲目重发

通过 MCP 调用写工具（如 `place_order`）遇到 HTTP 超时时，OpenAlgo MCP 返回的安全信封会给出 `retry_safe: false, verify_first: true`（工具源码中写操作超时、或 SDK 返回 `timeout_error` 时触发）。原因是**下单请求没有客户端幂等键**：网络超时仅表示客户端未收到响应，券商柜台很可能已经收到并挂单甚至成交。

处理约束如下：

1. **立刻停止重发下单请求**（重复提交可能产生双倍仓位）；
2. 立即调用 `get_order_book`（核查委托簿）、`get_trade_book`（核查成交）、`get_position_book`（核查持仓）或按返回提示用 `get_order_status` 查 `order_id`；
3. 确认实际挂单/成交结果后，由人工决定补单、撤单或调整，而不是让 Agent 自动重试。

MCP 参数、环境变量与超时字段的完整说明见 [OpenAlgo MCP 配置](../agent/openalgo-mcp.md)；风险与法律责任边界见 [免责声明](../../DISCLAIMER.md)。

## 常见问题与后续步骤

- MCP 列表里找不到 `analyzer_toggle` 或 `place_order`：检查是否开了 `OPENALGO_MCP_READ_ONLY=1` 或把 `OPENALGO_MCP_TOOLSETS` 限定得太窄（例如只写 `orders` 又开只读会得到 0 个工具），详见 [OpenAlgo MCP](../agent/openalgo-mcp.md) 与 [故障排查](../remote-i18n-ops/troubleshooting-and-faq.md)。
- 模拟市价单未成交：确认顶部显示 `Analyze` 徽标、已登录行情源能拿到最新报价、合约代码与交易所匹配且数量符合最小手数。
- 下一步：了解远控手机查看行情与下单纪律（[远控与多端访问](../remote-i18n-ops/remote-access.md)），或把 OpenAlgo MCP 接入 NSH 多 Agent 军团（[OpenAlgo MCP 配置](../agent/openalgo-mcp.md)）。
