# OpenLVPA 免责声明（Disclaimer）

最后更新：首版 `1.0.0`。English summary is available in [English Summary](#english-summary) below.

> **一句话提醒**：OpenLVPA 是开源量化研究与辅助分析软件，不是持牌投资顾问、券商或收益承诺方。金融市场（尤其期货、期权、加密衍生品与杠杆交易）风险极高，可能损失全部本金；一切实盘交易决策与操作由你本人独立作出并自行承担全部后果。

## 1. 非官方整合与商标声明

1. **非官方社区整合包**：OpenLVPA 是**社区/第三方开源软件汉化整合包**，**不是 OpenBitFun 或 OpenAlgo 上游官方发行版**，与上游作者、维护者及其所属机构**无隶属、赞助或背书关系**；上游名称与标识仅用于客观指称来源与兼容对象，不暗示任何官方认可。
2. **商标归属**：`OpenBitFun`、`OpenAlgo`、各券商（如掘金、天勤等）与交易所名称及商标仅用于标识上游来源与兼容对象，其权利归各自权利人所有。

## 2. 版权许可分层与源码透明义务（AGPL 合规）

1. **版权与许可分层**：整合包主体及原创整合代码按 **MIT** 许可；OpenBitFun 上游及其衍生部分遵循其原许可证（**MIT**，上游 `LICENSE`/第三方声明原样保留）；OpenAlgo 后端及其衍生/组合作品部分遵循 **AGPL-3.0-only**（上游 `https://github.com/marketcalls/openalgo`）；LNFU 仅取参考机制、若涉代码片段亦写明来源许可。各上游自带第三方依赖许可证随 `.lvpa/` 与 MiniApp 释放资产完整保留、不删上游版权头与许可文本（详见根目录 `LICENSE`、`LICENSE-MIT`、`LICENSE-AGPL-3.0` 与 `NOTICE`）。
2. **非上游修改说明与版本标识**：本整合包在不改动 OpenAlgo 本体源码与本体构建链的前提下，经种子合成补丁与 OpenBitFun 侧接缝对 OpenAlgo 叠加了非上游修改，包括合成补丁（放开国内期货交易所/券商白名单校验、自建券商插件 `cngm`/`cntqsdk`/`cnhistory`/`cnquotes` 等接入、MCP stderr 置空防断管）、MiniApp 适配（内置 MiniApp 释放与自启后端、原生 `window.app` 桥与 `system.openExternal` 外链、无悬浮控制窗）以及中文 `zh-CN`/繁体中文 `zh-TW` 词表与四象/乾坤指标等定制扩展。首版修改版本标识为 **OpenLVPA `1.0.0`**（修改日期以本仓 `CHANGELOG.md` 与 `1.0.0` 发行记录为准；上游吸收分支与 commit 声明见 `scripts/absorbed-sources.json`，逐次构建取声明分支最新 commit）。
3. **完整对应源码获取地址**：OpenLVPA 全部定制合成代码、补丁与发行源码公开于本仓 <https://github.com/1688mengdie/openlvpa>（对应发布 tag `v1.0.0` 及合并 commit，亦见各发行 Release 页面）；OpenAlgo 上游对应源码公开于 <https://github.com/marketcalls/openalgo>（分支 `main`，具体 commit 以构建时 `scripts/absorbed-sources.json` 解析为准）；OpenBitFun 上游源码位于 <https://github.com/GCWing/BitFun>。
4. **界面源码入口**：OpenAlgo MiniApp 界面右下角常驻可见的「**完整源码 (AGPL-3.0)**」链接经宿主原生 `system.openExternal` 指向 <https://github.com/1688mengdie/openlvpa>；后端 `NOTICE`/许可文本与 MiniApp 释放资产内的 `app/OPENALGO_LICENSE.txt` 等许可声明入口随释放一并保留。

## 3. 软件性质与研究用途

1. OpenLVPA 是一款**开源量化研究与辅助分析软件**，由 OpenBitFun（NSH 2.0 多 Agent 会话、远控与原生多语框架）与 OpenAlgo（统一券商接口、行情数据、指标、策略与回测工具）合成而来。
2. 本软件及其内置的 AI 大模型 Agent 输出、四象/乾坤等技术指标信号、多 Agent 跨级别收敛结论、策略提示、OpenScript / Python 回测结果、历史绩效统计与风险指标，**仅供学习、研究与辅助分析参考**，不构成：
   - 投资建议、财务顾问意见、代客理财或法律/税务意见；
   - 对任何证券、期货、期权、外汇或加密资产的买卖要约、申购/赎回邀请或交易指令；
   - 对任何收益率、胜率、回撤控制或本金安全的明示或默示承诺或保证。
3. 历史回测结果、模拟盘（Analyzer 模拟模式或天勤快期 `TqKq`）表现不代表未来实际收益。实盘交易可能存在滑点、流动性不足、部分成交、拒单、延迟、涨跌停无法成交及手续费/税费侵蚀，实际结果可能与回测或模拟存在重大差异。

## 4. 单级别分析与多 Agent 收敛的边界

1. OpenLVPA 的**单级别策略与单席 Agent 分析只做单级别量价时空分析**，不直接给出买卖交易指令。跨级别方向收敛与交易方案由交易多 Agent 会话军团（L3/L2/L1 或 `SessionControl`/`SessionMessage`/`AgentSpawn` 会话链路）汇总形成。
2. 多 Agent 军团由大语言模型驱动，其输出具有**概率性、不确定性与潜在幻觉风险**；模型可能误解数据、误读工具返回字段或在外部文本中受到提示注入影响。MCP 返回中的 `_openalgo_mcp_security` 安全元数据用于提示数据信任边界，但不能消除模型误判。
3. 任何 Agent 给出的研判、方向交集、情景条件或仓位建议，**都必须由你本人独立复核**（核对真实行情、合约乘数、最小变动价位、保证金要求与交易所规则）后自行决定是否采纳。

## 5. 高杠杆衍生品风险

1. **期货、期权、加密货币及其衍生品与杠杆交易具有极高风险，可能导致你损失全部投入本金，甚至在某些产品/穿仓机制下承担超出初始保证金的追加负债。**
2. 隔夜跳空、流动性枯竭、交易所限仓/提保、强制平仓、交易所或稳定币脱锚、网络拥堵与系统故障都可能在短时间内造成重大损失。
3. 不要投入你输不起的资金。在未充分理解合约规则、保证金制度与最大潜在亏损前，请勿进行实盘衍生品交易。

## 6. AI Agent 经 MCP 调用工具的风险与默认防护

1. **Agent 具备调用写工具的能力**：OpenAlgo 原生 MCP 服务（`app/mcp/mcpserver.py`）共提供 **51 个工具**，其中 **14 个为写/破坏性工具**（包括下单 `place_order` 等、改单、撤单、一键平仓 `close_all_positions`、切换模拟/实盘开关 `analyzer_toggle`，以及向 Telegram/Slack/Discord 外发消息）。只要 MCP 配置中的 `args` 传入了有效 API Key 且未开启只读，Agent 就可能调用这些工具。
2. **强烈默认建议开启只读模式**：在 MCP 配置 `env` 中设置 **`OPENALGO_MCP_READ_ONLY=1`**（或在工具集层面用 `OPENALGO_MCP_TOOLSETS` 仅开放只读组）。开启后 14 个写工具在 MCP 注册阶段被完全剔除，仅暴露 **37 个只读工具**。
3. **合规准入与券商协议自查**：使用者须自行确认所在地法律法规、期货/证券/加密交易准入规则以及所使用券商协议允许使用 API/自动化工具。
4. **先模拟、后实盘**：任何策略、提示词模板或多 Agent 流程，必须先在 **OpenAlgo Analyzer 模拟模式**或**天勤快期模拟（`TqKq`）**环境充分验证（含异常断连、拒单、部分成交与超时场景），确认逻辑与风控无误后，才由你本人决定是否小资金实盘验证。
5. **实盘写权限由用户本人授权与复核**：一切实盘下单、撤单、平仓、OpenScript/Python 策略部署与启停（`deploy` / `start`）、资金划转等操作，均须由用户本人复核确认（或仅在用户明确知情授权的受控范围内执行），并由**用户本人自行承担全部盈亏、手续费、税费、监管申报与合规责任**。Analyzer 模拟开关只是应用层模式切换，不等于代码沙盒或绝对防误下单保险。
6. **下单超时绝不盲目重发（`retry_safe: false`）**：MCP 下单请求不携带客户端幂等键。当写请求超时或返回结果含 **`retry_safe: false`**（通常伴随 `verify_first: true`）时，订单可能已经被券商接收、排队甚至成交。**严禁自动重试或盲目重新下单**；必须先使用 `verify_with` 指定的只读核查工具（如 `get_order_book`、`get_order_status`、`get_trade_book`、`get_position_book`）核对委托簿、成交簿与持仓，确认真实状态后再人工处置。
7. **默认参数与合约规则差异**：MCP 下单默认策略名 `"python mcp"`、默认产品类型 `product="MIS"`。不同券商与国内期货/股票/期权对 `product`（如 `MIS`/`NRML`/`CNC`）与交易所代码的支持不同，使用前必须核对目标券商规则。

## 7. 数据准确性、估算口径与第三方服务边界

1. **不补零、不伪造原则**：当数据源缺少真实持仓量（`oi`）或主动买卖量（`delta`）时，四象、乾坤及相关原生数据逻辑将对应数值置为 `null`（空值）并如实提示，不以零或编造值冒充真实数据。用户仍须自行核对盘面数据是否符合预期。
2. **天勤 `delta` 为实时估算值，非原生历史主动买卖统计**：上游 `tqsdk` 原生不提供全市场主动买卖 `delta`/`side` 字段。`cntqsdk` 插件采用**实时盘口价差法**（成交价 ≥ 卖一价归为估算主动买、≤ 买一价归为估算主动卖）在独立 WAL SQLite 库中实时累积估算，并明确标注为估算来源；买卖量与成交量守恒。**该值不伪造启动采集之前的更早历史**，也不是交易所发布的逐笔主动买卖官方统计，可能与真实主动成交方向存在偏差。
3. **券商/终端依赖**：
   - 掘金 `cngm` 登录依赖**本机掘金终端 `gmterm-serv` 正在运行并已登录**（插件自动取本地 token）。终端未启动、崩溃、升级或 token 过期都会导致行情/持仓/下单链路不可用。
   - 天勤 `cntqsdk` 使用天勤账号密码独立登录，受天勤服务端会话有效期、日切、限流与账号权限约束。
4. **第三方券商、交易所与免费行情源风险**：包括但不限于掘金、天勤、币安（Binance）、OKX、Bybit 以及 OpenAlgo 上游继承的其他券商/数据插件，其**接口规则变更、鉴权机制调整、服务条款限制、行情延迟、接口限频、临时或永久不可用、网络中断与外网不可达**等风险均由用户自行知悉并承担。OpenLVPA 对上游继承但未逐一实测的券商插件不作可用性保证，以各券商官方接口与凭据实际可用性为准。第三方券商、交易所、掘金终端、天勤与免费/公开行情源（含币安等）的接口规则、服务条款、限频、数据授权范围、延迟与不可用风险均由用户自行阅读并遵守；**本整合包不授予任何第三方行情或接口的使用权**。
5. **外网切换与持仓量连续性**：加密数据在外网不可达时可能按数据路由切换到可达的官方公开数据源承接；历史与实时持仓量遵循同源连续原则、不跨所差分制造跳变，但跨源切换窗口仍可能出现短暂数据延迟或缺口。本地 1m 同步带磁盘安全空间闸（`disk_ok`），磁盘空间不足时自动暂停/降级以保护系统，可能导致历史库数据不连续，用户需关注磁盘容量。
6. **策略调度时区差异**：OpenAlgo 原生 Python 策略与 OpenScript 的定时调度时区硬编码为印度标准时间 IST（`Asia/Kolkata`，UTC+5:30），比北京时间（UTC+8）慢 2.5 小时且不可配置。因时区误配导致的漏触发或提前触发风险由用户自行承担（提交前请核对换算后的 IST 时间）。

## 8. 开源许可与担保排除（AS IS）

1. **软件按「现状（AS IS）」提供**，不附带任何明示或默示的担保或条件，包括但不限于对适销性（MERCHANTABILITY）、特定用途适用性（FITNESS FOR A PARTICULAR PURPOSE）、准确性、及时性、连续无中断运行或非侵权性（NONINFRINGEMENT）的任何担保。
2. 在任何情况下，作者、贡献者、上游项目维护者或版权持有人均不对因使用或无法使用本软件（包括但不限于交易亏损、利润损失、数据丢失、系统中断或第三方索赔）而产生的任何索赔、损害或其他责任负责，无论该责任基于合同、侵权（包括过失）或其他事由。此点与许可证中的责任限制条款一致；在法律允许的最大范围内，整合方与上游作者均不对使用本整合包产生的直接或间接损失承担责任。
3. **许可边界分别适用**：
   - OpenLVPA 与 OpenBitFun 主体（含装配、适配器 wrapper 与 OpenBitFun 侧接缝）：适用 **MIT License**（见 `LICENSE` / `LICENSE-MIT`，上游归属 `https://github.com/GCWing/BitFun`，并见 `NOTICE`）。
   - OpenAlgo 上游代码及针对 OpenAlgo 的定制与 MiniApp 适配部分：适用 **AGPL-3.0-only**（GNU Affero General Public License v3.0 only，无 Section 7 附加条款，见 `LICENSE-AGPL-3.0` 与 `NOTICE`）。
4. 使用本软件即表示你已阅读、理解并同意本免责声明。若你不同意其中任何条款，请立即停止使用本软件及其交易功能。

---

## English Summary

> **OpenLVPA is open-source quantitative research and decision-support software — not a licensed financial advisor, broker, or money manager.**

1. **Unofficial community integration & trademarks.** OpenLVPA is a **community / third-party open-source software localization and integration distribution (开源软件汉化整合包)**, **not** an official release of OpenBitFun or OpenAlgo, and has **no affiliation with, sponsorship from, or endorsement by** their upstream authors. The names and trademarks `OpenBitFun`, `OpenAlgo`, brokers and exchanges are used solely to identify upstream origins and compatible targets and belong to their respective rights holders.
2. **Layered licenses, trademarks and source transparency (AGPL compliance).** Original integration code and the integration main body are under **MIT**; OpenBitFun upstream and its derivatives remain under their original **MIT** license (upstream `LICENSE` and third-party notices retained); the OpenAlgo backend and its derivative/combined parts are under **AGPL-3.0-only** (upstream <https://github.com/marketcalls/openalgo>); LNFU serves only as a mechanism reference (any code snippet, if involved, retains its source license). Upstream third-party dependency licenses are preserved with `.lvpa/` and released MiniApp assets. Non-upstream modifications made by this distribution (synthesis patches, MiniApp adaptation, `zh-CN`/`zh-TW` locale tables and custom extensions; release identifier OpenLVPA `1.0.0`, see `CHANGELOG.md` and `scripts/absorbed-sources.json`) and complete corresponding source code are publicly available at <https://github.com/1688mengdie/openlvpa> (tag `v1.0.0` / corresponding release commits) and upstream <https://github.com/marketcalls/openalgo>. The OpenAlgo MiniApp bottom-right corner and backend assets keep visible "完整源码 (AGPL-3.0)" and license links.
3. **Research and analysis only.** All AI agent outputs, indicator signals (including Sixiang and Qiankun), multi-agent cross-timeframe convergence results, trading plans and historical backtests are for research and informational purposes only. They do **not** constitute investment advice, discretionary account management (代客理财), an offer or solicitation to buy or sell any financial instrument, or any promise or guarantee of profit. Single-timeframe strategies/seats produce single-timeframe price-volume-time-space analysis only; cross-timeframe synthesis is performed by a multi-agent session legion and remains advisory.
4. **High risk of capital loss.** Trading futures, options, cryptocurrencies and leveraged derivatives carries a **high level of risk and can result in the loss of all of your invested capital** (and, in some markets, losses exceeding initial margin). Past backtest or paper-trading performance (Analyzer paper mode or TqKq) is not indicative of future results.
5. **MCP write capability, compliance and safe defaults.** OpenAlgo's native MCP server exposes 51 tools, of which 14 are write/destructive (order placement, modification, cancellation, closing positions, `analyzer_toggle`, outbound alerts). It is **strongly recommended** to set `OPENALGO_MCP_READ_ONLY=1` by default (reducing exposed tools to 37 read-only tools) and thoroughly validate strategies in Analyzer paper mode or Tianqin `TqKq` simulation before any live use. You must verify that local laws, market access rules and broker agreements permit API/automated trading. You are solely responsible for confirming and executing live orders, strategy deployments and fund operations, and for bearing all profits, losses, fees, taxes and regulatory compliance obligations.
6. **Never blindly retry timed-out writes (`retry_safe: false`).** Order requests do not have a client-side idempotency key. If a write call times out or returns `retry_safe: false` (`verify_first: true`), the order may already be working or filled at the broker. **Never resend automatically**; first verify via the indicated read tools (`get_order_book`, `get_order_status`, `get_trade_book`, `get_position_book`) and then act manually.
7. **Third-party services and data compliance.** JinRong (`cngm`) requires the local `gmterm-serv` terminal running and logged in. Tianqin `delta` is a **real-time bid/ask-spread estimate** accumulated locally in a separate WAL database (labelled as an estimate, conserving volume), not native exchange-side historical aggressive-order statistics, and it does not fabricate earlier pre-capture history. Missing `oi` or `delta` is represented as `null`, never zero-filled. You are solely responsible for reading and complying with third-party brokers', exchanges', CNGM terminal, Tianqin and free/public data providers' (including Binance) API rules, terms of service, rate limits, data licensing scope, latency and unavailability risks; **this distribution grants no right to use any third-party market data or API**. Python/OpenScript scheduled times are hard-coded to IST (`Asia/Kolkata`, 2.5 hours behind Beijing time).
8. **AS IS and limitation of liability.** The software is provided **"AS IS"**, without warranty of any kind, express or implied (including merchantability, fitness for a particular purpose and non-infringement). To the maximum extent permitted by law, neither the integrators nor upstream authors shall be liable for direct or indirect losses arising from the use of this distribution. The OpenLVPA/OpenBitFun main product is licensed under **MIT** (`LICENSE-MIT`), while OpenAlgo and its specific adaptations/customizations are licensed under **AGPL-3.0-only** without Section 7 additional terms (`LICENSE-AGPL-3.0`, `NOTICE`).
