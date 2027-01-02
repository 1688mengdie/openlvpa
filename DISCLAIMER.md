# OpenLVPA 免责声明（Disclaimer）

最后更新：首版 `0.0.1`（GitHub tag `v0.0.1`）。English Summary 见文末 [English Summary](#english-summary)。

> **概要提示**：OpenLVPA 是多 Agent 协同量化交易开源软件汉化整合包（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包），仅作开源量化研究与辅助分析用途，不是持牌投资顾问、券商或收益承诺方。金融市场（尤其期货、期权、加密衍生品与杠杆交易）风险极高，可能损失全部本金；一切实盘交易决策与操作由用户本人独立作出并自行承担全部后果。

## 一、非官方整合与商标声明

1.1 **非官方汉化整合发行**：OpenLVPA 是**多 Agent 协同量化交易开源软件汉化整合包**（社区/第三方开源软件汉化整合发行），以 `OpenBitFun` 与 `OpenAlgo` 两套开源上游为主体做汉化、原生机制整合与量化链路整合，**不是 OpenBitFun 或 OpenAlgo 上游官方发行版**，与上游作者、维护者及其所属机构**无隶属、赞助或背书关系**，也不暗示任何上游官方认可。上游名称与标识仅用于客观指称来源与兼容对象。

1.2 **版本号与品牌边界**：`OpenLVPA 0.0.1` 仅为本整合包的发行版号（底座为 OpenBitFun **NSH 2.0.0** 原生框架内核 + OpenAlgo），安装包命名 `OpenLVPA-Desktop-0.0.1-windows-x64.exe` 属于整合发行物外观与命名，**不替代上游，也不主张优于上游**。OpenLVPA 是整合发行包与发布主体名，不是取代上游的独立自研软件品牌。

1.3 **商标归属**：`OpenBitFun`、`OpenAlgo`、各券商与交易所（含掘金、天勤、币安 Binance、OKX、Bybit 等）的名称及商标仅用于标识上游来源与兼容对象，其权利归各自权利人所有。

## 二、版权与许可证分层

2.1 **许可分层归属**：
- **OpenBitFun 部分**（含 OpenBitFun 上游及其衍生部分）：遵循 **MIT 许可证**，上游版权行 **`Copyright (c) 2026 CWing`**，上游仓库 <https://github.com/GCWing/BitFun>（分支 `main`，以 `scripts/absorbed-sources.json` 与 `NOTICE` 为准）。
- **OpenAlgo 部分**（含 OpenAlgo 后端、上游代码及 OpenAlgo 衍生/组合整合部分，如针对 OpenAlgo 的 MiniApp 适配、中文 `zh-CN`/`zh-TW` 词表扩展、OpenAlgo 侧定制券商/数据插件与 `scripts/openalgo-*` 合成脚本）：遵循 **`AGPL-3.0-only`**（GNU Affero General Public License v3.0 only，无 Section 7 附加条款），上游仓库 <https://github.com/marketcalls/openalgo>。
- **OpenLVPA 整合补丁与原创代码**（不含 OpenAlgo 衍生部分，如 OpenBitFun 侧装配接缝、CodeBuddy/Qoder 适配器 wrapper 接缝代码、非 OpenAlgo 衍生的构建/文档整合脚本）：遵循 **MIT 许可证**，版权归 OpenLVPA 贡献者所有。LNFU 仅作定制功能机制参考；若涉代码片段亦保留并写明其来源许可。

2.2 **版权头与第三方声明保留**：各上游原始版权头、第三方声明、`LICENSE`/`NOTICE` 文件与第三方依赖许可证随 `.lvpa/` 成品与 MiniApp 释放资产完整保留，不得因二次分发删除、篡改或混淆归属。

2.3 **仓库许可文件对应范围**：
- `LICENSE`：GitHub 可识别的标准 MIT 正文（版权行保留 `LICENSE-MIT` 原文）；OpenLVPA 整合代码、OpenBitFun（MIT）与 OpenAlgo（AGPL-3.0-only）的许可分层与第三方归属见 `NOTICE`、`LICENSE-MIT` 与 `LICENSE-AGPL-3.0`。
- `LICENSE-MIT`：标准 MIT 许可证文本，适用于 OpenBitFun 部分与 OpenLVPA 非 OpenAlgo 衍生的原创整合部分（含上游 `Copyright (c) 2026 CWing`）。
- `LICENSE-AGPL-3.0`：GNU AGPL v3 完整许可证文本，适用于 OpenAlgo 及其衍生整合部分。
- `NOTICE`：上游来源（仓库、分支）、版权归属、许可证分层与源码获取地址汇总声明。
- 第三方依赖（Node/npm 包、Rust crates、Python 包及上游 `third_party` 组件等）数量众多，各自许可证文本随对应上游包与依赖分发保留，以各上游包内声明为准。

## 三、AGPL-3.0 修改与源码透明义务

3.1 **非上游修改范围与注入方式**：本整合包**不修改 OpenAlgo 原料树源码与本体构建链**，所有针对 OpenAlgo 的非上游定制均在种子合成阶段经合成补丁与 OpenBitFun 侧接缝注入，主要包括：
- **原生内置 MiniApp 封装适配与壳层**：`entry.tsx`（含内嵌文档/免责声明弹层与右下角入口）、`worker.js`（原生 `http` RPC 代连）、`ui.js` 引导壳与 `index.html`/`style.css` 等壳层资源；
- **中文词表扩展与原生多语接入**：简体中文 `zh-CN`、繁体中文 `zh-TW` 与英文 `en-US` 的 `locales.json` 词表扩展，在构建期编译为内联词条进 `ui.js` 并经 `window.app.t` 与宿主原生 `localeChange` 事件（`app.on`/`app.off`）切换（不自建前端替换翻译机制，用户目录根无运行时 `locales.json`）；
- **原生桥适配**：经 `window.app` RPC 桥访问回环后端（远端浏览器/手机不直连 `127.0.0.1`），官方论坛、GitHub、「完整源码 (AGPL-3.0)」等外链经宿主原生 `system.openExternal` 打开；
- **券商与数据源插件及上游校验接缝适配**：定制接入 `cngm`（掘金）、`cntqsdk`（天勤）、`cnhistory`、`cnquotes` 及加密数据源插件扩展，在合成阶段按整合包需求跳过/短接上游 `VALID_EXCHANGES`、schema `OneOf`、service 白名单与前端交易所限制（不改动 OpenAlgo 原料源码文件，由合成补丁作用于展开副本）；天勤 `delta` 盘口价差估算与本地历史/OI 数据落库扩展；
- **构建、释放、启停与进程清理合成补丁**：OpenAlgo 原生运行时构建与 payload 组装、随内置 MiniApp 机制释放到用户配置目录、`openalgo_start.py`/`openalgo_stop.py` 自启与托管 Python 进程树清理、`CREATE_NO_WINDOW` 无黑窗与 MCP stdio 原生 stderr 管道持续排空防死锁；
- **随释放的文档与指标定制资产**：`app/docs/` 文档资产、`DISCLAIMER.md` 与许可文件、四象 `sixiang.js` 与乾坤 `qiankun.js` 原生自定义指标资产，以及界面内嵌文档/免责声明弹层按钮与右下角「许可 (License)」GitHub 外链入口（指向 `https://github.com/1688mengdie/openlvpa/blob/main/LICENSE-AGPL-3.0`）。

3.2 **版本标识与修改日期**：首版非上游修改版本标识为 **OpenLVPA `0.0.1`**（对应 Git tag `v0.0.1`）。具体修改日期与逐次变更记录见本仓 `CHANGELOG.md` 与 Git 提交历史；吸收的上游分支与解析 commit 声明见 `scripts/absorbed-sources.json`（每次构建取声明分支最新 commit）。

3.3 **完整对应源码获取地址**：
- **本整合包公开仓（含全部合成补丁、MiniApp 定制源码、词表与构建脚本）**：<https://github.com/1688mengdie/openlvpa>，对应发布 tag **`v0.0.1`** 或对应发布 commit，可获取与该发布二进制完全对应的完整对应源码（Corresponding Source）与一键重展开合成脚本；
- **OpenAlgo 上游源码**：<https://github.com/marketcalls/openalgo>（分支 `main`）；
- **OpenBitFun 上游源码**：<https://github.com/GCWing/BitFun>（分支 `main`）。

3.4 **界面与释放资产中的许可/源码入口**：OpenAlgo MiniApp 界面右下角保留常驻可见的「**完整源码 (AGPL-3.0)**」链接（经宿主原生 `system.openExternal` 指向 <https://github.com/1688mengdie/openlvpa>），以及「文档」「免责声明」按钮（打开内嵌文档弹层，其中「Disclaimer and licenses」分类可直接查看 `DISCLAIMER.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` 等 `.md` 文档）。随释放的 `.md` 文档落盘在 `<MiniApp>/app/docs/` 下（含 `app/docs/DISCLAIMER.md`）；`<MiniApp>/app/` 根目录内保留上游原件 `License.md`（AGPL-3.0 全文）并放置 `LICENSE-MIT`、`LICENSE-AGPL-3.0`、`NOTICE` 与 `OPENALGO_LICENSE.txt`（不放置裸名 `app/LICENSE`，避免 MIT 文本与后端 AGPL 混淆）；整合包根许可证（纯 MIT `LICENSE` 等）落在 `.lvpa/` 根。MiniApp 右下角与后端页面右下角并列提供指向 <https://github.com/1688mengdie/openlvpa/blob/main/LICENSE-AGPL-3.0> 的「许可 (License)」许可入口外链。

## 四、金融与 AI 风险揭示

4.1 **研究参考属性与非投顾边界**：OpenLVPA 仅作**开源量化研究与辅助分析**用途。AI 大模型输出、技术指标信号（含四象 `sixiang`、乾坤 `qiankun` 等）、多 Agent 跨级别收敛结论、策略提示、OpenScript / Python 历史回测结果与绩效统计**仅供学习研究参考**，不构成投资建议、买卖要约或要约邀请、**代客理财**、持牌投资顾问意见、法律/税务意见，也不构成任何收益、胜率或本金安全承诺。

4.2 **单级别分析与多 Agent 收敛边界**：单级别策略与单席 Agent 只做单级别量价时空分析、不给直接买卖信号；跨级别收敛由多 Agent 会话军团沿会话链路汇总。大语言模型输出具有概率性、不确定性与幻觉/提示注入风险（MCP 返回的 `_openalgo_mcp_security` 元数据仅作信任边界提示，不能消除模型误判），任何研判均须由用户本人核对真实行情、合约乘数、保证金与交易所规则后独立复核。

4.3 **高杠杆衍生品风险**：期货、期权、加密资产及其衍生品与杠杆交易**风险极高，可能损失全部本金**，在部分市场/穿仓机制下甚至可能产生超出初始保证金的追加负债。隔夜跳空、流动性枯竭、涨跌停无法成交、限仓提保、强制平仓、滑点与手续费侵蚀、网络拥堵或交易所/稳定币故障均可能造成重大损失；历史回测与模拟盘（Analyzer 模拟或天勤快期 `TqKq`）表现不代表未来收益。

4.4 **Agent 经 MCP 的写工具能力与默认防护**：OpenAlgo 原生 MCP 服务（`app/mcp/mcpserver.py`）提供 51 个工具，其中 14 个为写/破坏性工具（含下单 `place_order`、改单、撤单、一键平仓 `close_all_positions`、切换模拟/实盘开关 `analyzer_toggle` 及外发消息等）。只要配置传入有效 API Key 且未开启只读，Agent 即可能调用这些工具。**强烈建议默认设置 `OPENALGO_MCP_READ_ONLY=1`**（注册阶段剔除 14 个写工具，仅暴露 37 个只读工具），或用 `OPENALGO_MCP_TOOLSETS` 限定只读工具集。任何策略、提示词模板或多 Agent 流程须先在 **Analyzer 模拟模式**或**快期模拟 `TqKq`** 环境充分验证（Analyzer 开关只是应用层模式切换，不等于绝对防误下单沙盒）。

4.5 **下单超时绝不盲目重发**：MCP 下单不携带客户端幂等键。当下单请求超时或返回含 **`retry_safe: false`**（常伴 `verify_first: true`）时，委托可能已被券商接收甚至成交；**严禁自动重试或盲目重发**，必须先按 `verify_with` 指引调用只读工具（如 `get_order_book`、`get_order_status`、`get_trade_book`、`get_position_book`）核查委托与持仓后再人工处置。另须留意 MCP 下单默认参数（如 `product="MIS"`、默认策略名）与目标券商合约规则的差异，以及 Python/OpenScript 定时调度时区硬编码为 IST（`Asia/Kolkata`，UTC+5:30，较北京时间慢 2.5 小时且不可配置）的时差风险。

4.6 **实盘责任自负与合规准入**：一切实盘下单、撤单、平仓、策略部署与启停（`deploy`/`start`）及资金操作均须由**用户本人复核确认**，并由用户本人自行承担全部盈亏、手续费、税费与合规责任。使用者须自行确认所在地法律法规、期货/证券/加密交易准入规则以及券商协议是否允许使用 API/自动化工具（含期货市场程序化交易报备等监管要求），并自行履行相关申报义务。

## 五、第三方数据与服务条款

5.1 **第三方规则与费用自负**：第三方券商、交易所、数据商与免费/公共行情源（含掘金 `cngm` 及本机掘金终端 `gmterm-serv` 运行/登录依赖、天勤 `cntqsdk` 账号权限/会话日切/限流与 `TqAccount`/`TqKq` 模式规则、币安/OKX/Bybit 等加密交易所接口）的接口规则、服务条款（ToS）、频率限制、数据授权范围、地理/网络可达性、延迟与可能收取的费用，均由用户自行阅读、遵守并承担相应风险与费用。

5.2 **不授予第三方使用权**：本整合包仅提供软件对接与技术适配能力，**不授予**用户任何第三方数据接口、行情内容或商标的使用权、再分发权或转授权。第三方接口规则变更、鉴权调整、限频、延迟、中断、封禁或永久不可用等风险由用户自行知悉承担；对上游继承但未逐一实测的券商插件不作可用性保证。

5.3 **数据口径与缺数据如实处理（非伪造但不保证无误）**：天勤 `cntqsdk` 的主动买卖 `delta` 上游 `tqsdk` 原生不提供，本整合包采用**实时盘口价差法**（成交价 ≥ 卖一价归为估算主动买、≤ 买一价归为估算主动卖）在独立 WAL SQLite 库实时累积估算，明确标注为估算来源、买卖量与成交量守恒，**不伪造启动采集之前的更早历史**，且并非交易所官方主动成交统计，可能与真实方向存在偏差。掘金 `cngm` 依赖本机终端在线状态。缺真实 `oi`/`delta` 时四象、乾坤等指标按原生机制置 `null` 而不补零伪造；加密外网不可达时切换可达官方公开源承接仍可能出现短暂延迟或缺口（历史与实时 OI 遵循同源连续、不跨所差分；本地 1m 同步带 `disk_ok` 磁盘安全空间闸，空间不足时暂停/降级可能导致本地库缺口）。用户仍须自行核对盘面数据与磁盘容量。

## 六、AS IS 无担保与责任限制

6.1 **现状提供（AS IS）**：本软件（含各上游组件与本整合包定制部分）按「**现状（AS IS）**」提供，在法律允许的最大范围内**不附带任何明示或默示的担保或条件**，包括但不限于对适销性（MERCHANTABILITY）、特定用途适用性（FITNESS FOR A PARTICULAR PURPOSE）、准确性、及时性、无中断或无错误运行以及不侵权性（NONINFRINGEMENT）的担保。

6.2 **责任限制**：在法律允许的最大范围内，作者、贡献者、整合发行方与上游作者/版权持有人均不对因使用或无法使用本软件而产生的任何直接、间接、附带、特殊、惩罚性或后果性损失（含资金/交易亏损、利润损失、数据丢失、交易中断、系统故障或第三方索赔）承担责任，无论该责任基于合同、侵权（包括过失）或其他事由。

6.3 **许可条款分别适用与同意**：许可证适用按各组成部分对应的 **MIT** 与 **AGPL-3.0-only** 各自条款执行（无担保与责任限制具体以许可证原文为准，见 `LICENSE`/`LICENSE-MIT`、`LICENSE-AGPL-3.0` 与 `NOTICE`）。使用本软件即表示用户已阅读、理解并接受本免责声明；若用户不同意任何条款，应立即停止使用本软件及其交易功能。

---

## English Summary

> **OpenLVPA is an open-source Chinese localization and integration distribution package for multi-agent collaborative quantitative trading, integrating and localizing OpenBitFun and OpenAlgo — research software only, not a licensed financial advisor, broker, or money manager.**

1. **Unofficial Chinese localization/integration package, no affiliation, trademarks.** OpenLVPA is a **community / third-party open-source software Chinese localization and integration distribution package (开源软件汉化整合包)** integrating OpenBitFun and OpenAlgo. It is **not** an official release of OpenBitFun or OpenAlgo, and has **no affiliation with, sponsorship from, or endorsement by** their upstream authors, maintainers, or organizations. `OpenLVPA 0.0.1` is solely this distribution's release version (on the OpenBitFun NSH 2.0.0 kernel baseline plus OpenAlgo), not a replacement for or self-proclaimed superiority over upstream. `OpenBitFun`, `OpenAlgo`, broker names and exchange names (including CNGM/JinRong, Tianqin, Binance, OKX, Bybit) and trademarks are used solely to identify upstream origins and compatible targets; all trademarks belong to their respective owners.

2. **License layering.** **OpenBitFun** upstream and its derivatives are under the **MIT License** (`Copyright (c) 2026 CWing`, upstream <https://github.com/GCWing/BitFun>, branch `main`). **OpenAlgo** and its derivative/combined parts (including OpenAlgo-specific MiniApp adaptation, `zh-CN`/`zh-TW` locale tables and OpenAlgo-side custom broker/data plugins and `scripts/openalgo-*` synthesis scripts) are under **AGPL-3.0-only** (no Section 7 additional terms, upstream <https://github.com/marketcalls/openalgo>). **OpenLVPA's original integration patches and code** (excluding OpenAlgo-derived parts) are under **MIT** (copyright OpenLVPA contributors). LNFU is used only as a mechanism reference (any code snippet, if involved, retains its source license). Upstream copyright headers, third-party notices and dependency licenses are preserved in `.lvpa/` and released MiniApp assets. File mapping: `LICENSE` (standard MIT text recognizable by GitHub, keeping `LICENSE-MIT`'s copyright line verbatim; layering and third-party attribution in `NOTICE`, `LICENSE-MIT` and `LICENSE-AGPL-3.0`), `LICENSE-MIT` (MIT text), `LICENSE-AGPL-3.0` (AGPL-3.0 text), `NOTICE` (attribution summary); third-party dependencies retain licenses in their respective upstream packages.

3. **AGPL-3.0 source transparency and non-upstream modifications.** OpenLVPA never edits OpenAlgo's absorbed source tree or native build chain; all modifications are injected at seed synthesis time. Non-upstream modifications to OpenAlgo include: built-in MiniApp shell adaptation (`entry.tsx`, `worker.js`, `ui.js` bootstrap, HTML/CSS assets), Simplified Chinese (`zh-CN`) and Traditional Chinese (`zh-TW`) `locales.json` word tables integrated with native locale switching, native `window.app` RPC bridge proxying to loopback and `system.openExternal` external links, broker/data plugin customizations (`cngm`, `cntqsdk`, `cnhistory`, `cnquotes`, crypto plugins) and synthesis-stage bypass/short-circuit patches for upstream exchange/broker allowlist checks (`VALID_EXCHANGES`, schema `OneOf`, service whitelists, UI exchange restrictions) applied to expanded copies, build/release/startup/shutdown/process-tree cleanup and native MCP stdio stderr pipe draining and no-window process cleanup synthesis patches, and released `app/docs` documentation assets plus custom indicator assets. Modification release identifier: OpenLVPA `0.0.1` (see `CHANGELOG.md` and `scripts/absorbed-sources.json` for dates and absorbed commits). Complete Corresponding Source (all synthesis patches, MiniApp customization source, locales and build scripts matching the release binary) is publicly available at <https://github.com/1688mengdie/openlvpa> under release tag **`v0.0.1`** (or corresponding release commit), alongside upstream <https://github.com/marketcalls/openalgo>. The MiniApp bottom-right corner and the backend web page bottom-right corner both keep visible **"完整源码 (AGPL-3.0)"** (pointing to <https://github.com/1688mengdie/openlvpa>) and **许可 (License)** (pointing to <https://github.com/1688mengdie/openlvpa/blob/main/LICENSE-AGPL-3.0>) external links, plus **Documentation** and **Disclaimer** buttons opening the embedded doc viewer (Disclaimer and licenses section lists bundled `.md` documents such as `DISCLAIMER.md`, `CHANGELOG.md`, `CONTRIBUTING.md` and `SECURITY.md`). The `.md` documents are written under `<MiniApp>/app/docs/` (including `app/docs/DISCLAIMER.md`); `<MiniApp>/app/` root keeps the upstream `License.md` (AGPL-3.0 text) alongside `LICENSE-MIT`, `LICENSE-AGPL-3.0`, `NOTICE` and `OPENALGO_LICENSE.txt` (no bare `app/LICENSE`), while the pure-MIT root `LICENSE` sits at the `.lvpa/` bundle root.

4. **Financial and AI risks, broker API & regulatory compliance.** This distribution is for open-source quantitative research and decision support only. AI outputs, indicator signals (including Sixiang/Qiankun), multi-agent cross-timeframe convergence conclusions and historical backtests are for research reference only and do **not** constitute investment advice, buy/sell offers, discretionary money management (代客理财), licensed advisory services or profit guarantees. Futures, options, crypto derivatives and leveraged trading carry **extreme risk of losing all principal** (and potentially more under margin deficit rules). Agents can invoke MCP read and order-writing tools (14 of 51 native MCP tools are write/destructive): set **`OPENALGO_MCP_READ_ONLY=1`** by default (37 read-only tools) and validate thoroughly in **Analyzer paper mode** or Tianqin **`TqKq`** simulation first. On write timeout or `retry_safe: false`, never blindly retry/resend — verify orders and positions first via read-only tools. All live orders, strategy deployments and fund operations must be reviewed and confirmed by the user personally, who bears all profits/losses, fees, taxes and compliance liability. Users must independently confirm local legal/regulatory market access, algorithmic-trading registration/reporting obligations (e.g. futures programmatic trading filing where applicable), and broker agreements permitting API/automated trading.

5. **Third-party data and service Terms of Service — no license granted.** Users must read, comply with and bear the risks/fees of third-party brokers', exchanges', data vendors' and free/public market-data providers' (including CNGM `gmterm-serv` local terminal dependency, Tianqin account/mode/rate-limit rules and CNGM/Tianqin terms, Binance/OKX/Bybit API terms) API rules, ToS, rate limits, data licensing scopes, geographic/network reachability and latency. This distribution provides software connectivity only and **grants no right to use or redistribute** any third-party market data, API or trademark. Interface changes, throttling, outages or bans are borne by the user. Tianqin `delta` is a real-time bid/ask-spread **estimate** accumulated locally (volume-conserving, labelled as estimate, no fabricated pre-capture history), not official exchange aggressor statistics; missing `oi`/`delta` stays `null` (never zero-filled), and cross-source fallback or disk-guard pauses may cause delays or local gaps.

6. **AS IS and limitation of liability.** The software is provided **"AS IS"**, without warranty of any kind, express or implied (including merchantability, fitness for a particular purpose, accuracy, uninterrupted/error-free operation and non-infringement). To the maximum extent permitted by law, authors, contributors, the integration distributor and upstream copyright holders shall not be liable for any direct, indirect, incidental, special, punitive or consequential damages (including trading/financial losses, lost profits, data loss or trading interruptions) arising from use or inability to use the software. License terms apply separately under **MIT** and **AGPL-3.0-only** as stated in `LICENSE`/`LICENSE-MIT` and `LICENSE-AGPL-3.0`. By using the software you acknowledge and accept this disclaimer.
