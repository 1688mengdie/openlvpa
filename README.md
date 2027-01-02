<div align="center">

[简体中文](README.zh-CN.md)（亦见 [README.md](README.md)） | [English](README.en.md)

<h1>OpenLVPA</h1>
<p><b>多 Agent 协同量化交易开源软件汉化整合包（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包）</b></p>
<p>以 OpenBitFun（NSH 2.0.0 原生框架基线）与 OpenAlgo 两套开源上游为主体做汉化、原生机制整合与量化链路整合，OpenAlgo 作为同等地位的原生内置 MiniApp 嵌入。<br/>当前首版发行版本（beta 预发布）：<b>OpenLVPA 0.0.1</b>（对应 GitHub tag <code>v0.0.1</code>）。</p>

</div>

> **非官方汉化整合包归属与风险声明**：OpenLVPA 是社区/第三方开源软件汉化整合包，**非 OpenBitFun 或 OpenAlgo 上游官方发行版**，与上游作者无隶属、赞助或背书关系；`OpenBitFun`、`OpenAlgo`、券商与交易所名称及商标仅用于标识上游来源与兼容对象，权利归各自权利人所有。期货、期权、加密衍生品与杠杆交易风险极高，可能损失全部本金，AI 输出与回测结果不构成投资建议——详见 [免责声明](DISCLAIMER.md)。

> **版本说明**：OpenLVPA `0.0.1` 是本整合包的首版 beta 预发布发行版号（GitHub Release 以 `--prerelease` 发布，不设为 Latest 正式版），建立在宿主 **NSH `2.0.0` 原生框架基线**之上，不替代上游，也不主张优于上游。安装包版本、产品版本字段统一为 OpenLVPA 发行版本 `0.0.1`；安装包名为 `OpenLVPA-Desktop-0.0.1-windows-x64.exe`（整合发行物命名与外观），窗口标题与部分内部组件保留 OpenBitFun 原生标识。

## 目录

- [定位与双源互补](#定位与双源互补)
- [核心特性](#核心特性)
- [快速开始（安装包用户）](#快速开始安装包用户)
- [源码构建与开发](#源码构建与开发)
- [文档导航](#文档导航)
- [安全与免责声明](#安全与免责声明)
- [许可与源码](#许可与源码)

## 定位与双源互补

OpenLVPA 是**多 Agent 协同量化交易开源软件汉化整合包**（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包）。OpenLVPA 是整合发行包与发布主体名，不是取代上游的独立自研软件品牌。上游 `OpenBitFun`（<https://github.com/GCWing/BitFun>）与 `OpenAlgo`（<https://github.com/marketcalls/openalgo>）的原始能力、原生版权与许可证归各自上游作者与贡献者所有；OpenLVPA 在**种子合成阶段**整合两套上游原生能力形成可交付的整合软件。

本整合包相对上游的贡献与修改主要是：汉化 i18n（简中 `zh-CN`、繁中 `zh-TW`、英文 `en-US` 词表与原生多语接入）、OpenAlgo 以原生内置 MiniApp 整合与原生桥适配（`window.app` RPC、`system.openExternal` 外链）、国内期货与加密数据源/自建券商插件适配（`cngm`/`cntqsdk`/`cnhistory`/`cnquotes` 等）、LNFU 派发枚举机制参考与多 Agent 量化会话链路整合、CodeBuddy/Qoder 适配器集成与搜索工具 10 秒硬超时扩展。成品主体继承 OpenBitFun 原生实现，只叠加 workspace 路径转换与必要接缝补丁；OpenAlgo 不改原料源码与本体构建链，构建成原生运行时后作为**完整的内置 MiniApp**释放到用户配置目录，与源码完全解耦、可热更新，由 NSH 2.0.0 前端启停。

| 来源 | 核心能力 | 补充对方能力 |
|:--|:--|:--|
| **OpenBitFun / NSH 2.0**（基线 `2.0.0`） | 多 Agent 会话编制（`SessionControl` / `SessionMessage` / `AgentSpawn` 派发与自定义 Mode/Subagent）、跨设备远控（桌面 WebView 与手机 App/浏览器会话接力）、原生三语 `zh-CN`/`zh-TW`/`en-US`、内置 MiniApp `srcdoc`/`window.app` RPC 桥与 `system.openExternal`、完整编码/终端/MCP 工具生态 | 补 OpenAlgo 在跨设备远控入口、多 Agent 军团协同研判、原生多语承载与宿主级 MCP 生命周期管理上的短板 |
| **OpenAlgo**（AGPL-3.0-only） | 统一券商 `/api/v1/*` 接口、行情与 OI/主动买卖 `delta` 数据底座、四象与乾坤原生自定义指标、OpenScript 与 Python 策略托管回测、Analyzer 模拟模式与人工审批风控、原生 MCP 工具集（51 工具，只读 37 工具） | 补 OpenBitFun 在统一券商接口、期货/期权/加密行情与持仓量数据、量化回测与模拟交易执行链上的短板 |

**双源定位边界**：单级别策略与单席分析只做**单级别量价时空分析**，不给直接买卖指令；跨级别收敛与交易决策由交易多 Agent 会话军团沿会话链路汇总完成，经风控复核与 Analyzer 模拟/人工审批后，由用户确认走原生链下单。

## 核心特性

| 领域 | 能力说明 |
|:--|:--|
| OpenBitFun 全量继承 | 继承上游 NSH 原生桌面运行时、会话、Git/终端/文件工具、Skills、MCP 与远控；另含 CodeBuddy 与 Qoder 适配器 wrapper（公开接口不裁剪、WASM 运行时不省） |
| 扩展强化 | 工具级搜索硬超时（搜索单次超过 10 秒立即中止底层搜索并失败返回，提示缩小路径/文件类型/模式范围后重试）；LNFU 派发枚举移植（`SessionControl`/`SessionMessage` 与 `AgentSpawn` 放开自定义 mode/subagent 类型限制） |
| 国内期货与券商插件 | 自建插件 `cngm`（掘金，依赖本机 `gmterm-serv` 并自动取本地 token）、`cntqsdk`（天勤，账号密码独立登录）、`cnhistory`、`cnquotes` 与上游原生券商插件走同一原生 `/api/v1/*` 链路与路由 |
| 数据底座 | 掘金主连与普通合约历史带真实 `oi`；天勤 `delta` 采用实时盘口价差法在独立 WAL 库真实累积估算（标注估算来源、买卖量与成交量守恒、不伪造更早历史）；加密 1m 历史、OI 与按需逐笔 `aggTrades` 落 `app/db/history_1m/`（带磁盘空间闸、同源连续 OI；逐笔可经原生 `POST /api/v1/history` 传 `data_type: "aggTrades"` 读取；Binance 源故障时共享取数层回退 Bybit/OKX 公共端点，OI 历史整段切单一备源、不跨源差分、不补零） |
| 四象与乾坤指标 | 内置原生自定义指标 `sixiang.js`（副图 `pane`）与 `qiankun.js`（主图 `onchart` 八色 K 线替换），固定常量参数、走原生 `POST /api/v1/history`，缺 `oi`/`delta` 置 `null` 不补零 |
| OpenAlgo 内置 MiniApp | 释放至 `%APPDATA%\openbitfun\data\miniapps\openalgo`，自带托管 Python（`python/python.exe`）与自启后端（动态空闲端口），桌面与远控均经 `window.app` RPC 桥访问，外链经 `system.openExternal` 打开 |
| 三语与热更新 | 种子 `locales.json` 为唯一词表（14,472 键，`zh-CN`/`zh-TW`/`en-US`），生成 `.miniapp-locales-data` 模块单份内联进 `ui.js`；壳层与业务展示位统一经宿主原生 `window.app.t` 查词，构建期 `miniappI18nPlugin`（AST 转换，不做运行期 DOM 替换）对 `.tsx`/`.ts` 中非测试文件的组件内 JSX 文本、21 个展示属性、17 个对象展示键及满足条件的 `description` 键 getter、带变量模板字符串与 `toast`/`alert` 首参做展示位转换（对象菜单 `label` 等 `label` 键亦在其中），根组件 `Host` 经公开 `app.on('localeChange', cb)` 订阅更新 `<LocaleContext.Provider value={{ locale, t }}>` 触发消费组件原地重渲染（Context 穿透 `memo`，不卸载重挂 `<App />`，保留路由与局部 state）；业务枚举与逻辑值不改写，对 `Open`/`Close`/`Low`/`High`/`Day`/`Week`/`Month`/`Year`/`Change` 等易歧义词按 AST 兄弟 `value`/`get`/`id` 等上下文消歧，非精确语境保留英文；业务 `value`、比较字面量、class `render` 内 JSX 与无组件归属的模块顶层常量 JSX 等位置保持英文原值；用户释放目录根不写入也不读取 `locales.json` |
| 进程与黑窗防护 | 后端 `CREATE_NO_WINDOW` + 按代命名 Job Object 供 `openalgo_stop.py` 显式停止清理（后端独立存续，不随宿主/worker 退出自动终止），`openalgo_stop.py` 校验托管 Python 路径不误杀 MCP；MCP stdio 保持原生 `Stdio::piped()` 持续排空 stderr 防管道死锁 |

## 快速开始（安装包用户）

详细步骤见 [INSTALL.md](INSTALL.md) 与下方新手入门文档。

1. **下载与核验**：从 [GitHub Releases](https://github.com/1688mengdie/openlvpa/releases) 下载 `OpenLVPA-Desktop-0.0.1-windows-x64.exe` 与随包 `SHA256SUMS`（或同名 `.sha256`）。在 PowerShell 执行：
   ```powershell
   Get-FileHash -Algorithm SHA256 .\OpenLVPA-Desktop-0.0.1-windows-x64.exe
   Get-Content .\SHA256SUMS
   ```
   两者哈希一致后再安装。首版本地/默认发行构建**未做 Authenticode 代码签名**，若 Windows SmartScreen 提示「未知发布者」，确认哈希无误后点「更多信息 → 仍要运行」。
2. **安装与首启**：运行 Inno Setup 安装包完成安装并启动桌面端（NSH 原生界面）。首次启动内置播种机制会把 OpenAlgo MiniApp 释放到 `%APPDATA%\openbitfun\data\miniapps\openalgo`。
3. **打开 OpenAlgo MiniApp**：在 NSH 前端 MiniApp 列表点击 **OpenAlgo**。界面加载时自动以释放目录自带 `python/python.exe` 启动后端（监听 `127.0.0.1` 动态空闲端口，端口记录在 MiniApp 根 `openalgo-runtime.json` 的 `port` 字段）。不使用悬浮启动按钮。
4. **建管理员与 API Key**：在 OpenAlgo 界面内打开 `/setup` 创建管理员账户并登录，再打开 `/apikey` 生成/复制 API Key（请妥善保管，勿在公开 Issue 中披露）。账号库位于 MiniApp 根下 `app/db/openalgo.db`，密钥位于 `app/.env`。
5. **三语切换**：在 NSH 原生设置中切换语言（简体中文 `zh-CN` / 繁体中文 `zh-TW` / English `en-US`），OpenAlgo MiniApp 随宿主语言实时切换。
6. **券商与数据源登录**：在 OpenAlgo 内进入券商配置/登录页选择数据源：
   - `cngm` 掘金：先在本机启动掘金终端 `gmterm-serv` 并登录，插件自动取本地 token。
   - `cntqsdk` 天勤：使用天勤快期账号密码独立登录（支持 `TqAccount`/`TqKq` 模式说明见券商文档），不依赖掘金终端。
   - `cnhistory` / `cnquotes`：公共行情与历史数据源；加密 `binance` / `okx` / `bybit`：公共行情/OI/逐笔与需密钥的账户接口差异见 [brokers-and-data](docs/getting-started/brokers-and-data.md)。
   - 上游原生继承但未在 OpenLVPA 实测的券商：以各券商官方接口与凭据可用性为准。
7. **加载指标与图表**：进入主图表路由 `/charts`，搜索合约并加载 K 线，在指标选择器（Indicator Picker）中添加四象 `sixiang`（副图）与乾坤 `qiankun`（主图八色 K 线）。若当前数据源缺 `oi` 或 `delta`，指标对应值显示空/`null`，不会补零伪造。
8. **Analyzer 模拟首单**：在 Analyzer 页面开启模拟模式，通过原生下单面板提交一笔模拟委托，并在委托簿/持仓页核对成交与状态。实盘下单前务必阅读 [DISCLAIMER.md](DISCLAIMER.md)。

## 源码构建与开发

种子仓是唯一交付物与唯一写面；`.lvpa/` 是每次合成重新生成的成品工作区，不入远端。展开源由 [`scripts/absorbed-sources.json`](scripts/absorbed-sources.json) 声明（`openbitfun` 与 `openalgo` 的 GitHub `main` 分支最新 commit，浅克隆到 `.work/`，展开结束清理 `.work/`）。

在种子仓根目录（PowerShell / 终端）执行两条分叉命令：

```powershell
# 前置展开：一条命令跑完前五步，产出可直接构建与开发的 .lvpa/ 成品
pnpm run expand

# 第六步分叉 A：从 .lvpa/ 起到 Windows Inno Setup 安装包落地（自动补齐 Inno Setup 6）
pnpm run desktop:build

# 第六步分叉 B：从 .lvpa/ 起到桌面开发模式启动（可正常退出）
pnpm run desktop:dev
```

- **冷启动六步时序**：① 种子展开（克隆声明分支到 `.work/`、重建 `.lvpa/` 并铺入骨架与接缝资产）→ ② `openalgo` 依赖安装 → ③ 构建 `openalgo` 原生运行时成品（含前端产物、托管 Python 与 OpenAlgo payload）→ ④ 合成 `openbitfun`（适配器 wrapper、路径/数据/派发等 `seams.json` 补丁与 MiniApp 内联 bundle）→ ⑤ `openbitfun` 依赖安装与前端构建（`.lvpa` 内 `pnpm install --frozen-lockfile` 与 `pnpm run desktop-nsh:web`）→ ⑥ 构建 `openbitfun`。
- **分叉归属**：第 ①～⑤ 步归前置展开命令 `pnpm run expand`（内部经 `node scripts/run-chain.mjs expand` 调 `compose()`）；第 ⑥ 步归构建/开发模式命令 `pnpm run desktop:build` 与 `pnpm run desktop:dev`。构建/开发分叉要求先跑过 `pnpm run expand`（脚本本身在 `.lvpa` 目录内执行上游 `pnpm run desktop:build` / `desktop:dev`，不自动重做前五步）。
- **开发模式退出**：Windows/Linux 关窗默认按 `app.close_button_behavior`（默认 `minimize_to_tray`）最小化到托盘；正常退出走系统托盘右键退出或应用菜单退出（或设 `app.close_button_behavior` 为 `quit`），子进程树由原生链回收。在 `desktop:dev` 终端按 Ctrl+C 属强制中断，runner 以退出码 `1`（`status ?? (signal ? 1 : 0)`）结束，非构建失败且无孤儿进程/黑窗残留。
- **工具链自举**：`scripts/run-chain.mjs` 与 `target-dir.mjs` 自动准备 Rust stable/rustup、cargo、`uv`、Node `22.24.0`（落 `~/.openlvpa/node`）及 `.lvpa/package.json` 声明版本的 `pnpm`；`desktop:build` 缺 Inno Setup 6 时自动通过 `winget` 静默安装。构建与运行全程隐藏子进程窗口。
- **产物位置**：Windows 安装包输出在 `.lvpa/target/desktop-nsh/` 下（文件名 `OpenLVPA-Desktop-0.0.1-windows-x64.exe`，具体子目录以 `.lvpa/scripts/package-desktop-nsh-windows.mjs` 的 `outDir` 为准）。持久改动须在种子侧完成并重新展开合成，不直接修改 `.lvpa/`。

## 文档导航

完整索引见 [docs/INDEX.md](docs/INDEX.md)。

| 分类 | 文档 |
|:--|:--|
| 新手入门 | [安装与核验](docs/getting-started/installation.md) · [首启、账户与 API Key](docs/getting-started/first-run-and-apikey.md) · [券商与数据源](docs/getting-started/brokers-and-data.md) · [合约、K 线与四象乾坤](docs/getting-started/indicators-and-charts.md) · [Analyzer 模拟与首笔下单](docs/getting-started/paper-trading-and-analyzer.md) |
| Agent 与多 Agent 交易 | [模型配置与会话模式](docs/agent/model-and-modes.md) · [OpenAlgo MCP 配置与安全](docs/agent/openalgo-mcp.md) · [军团角色编制与提示词](docs/agent/agent-roles-and-prompts.md) · [端到端多 Agent 交易工作流](docs/agent/multi-agent-trading-workflow.md) |
| 策略与指标 | [Python 策略托管](docs/strategy/python-strategies.md) · [OpenScript 研究/回测/部署](docs/strategy/openscript.md) · [自定义指标机制](docs/strategy/custom-indicators.md) · [四象与乾坤量价背离](docs/strategy/sixiang-qiankun.md) |
| 远控、多语与运维 | [远控与多端打开](docs/remote-i18n-ops/remote-access.md) · [原生多语与扩词](docs/remote-i18n-ops/i18n.md) · [目录契约、备份与重释放](docs/remote-i18n-ops/directories-and-backup.md) · [故障排查 FAQ](docs/remote-i18n-ops/troubleshooting-and-faq.md) |
| 下载核验与发行 | [下载核验（中文）](docs/releasing/verify-downloads.zh-CN.md) · [Verify downloads (EN)](docs/releasing/verify-downloads.md) · [首版发行流程与发布前检查](docs/releasing/releasing.md) |
| 治理与合规 | [INSTALL](INSTALL.md) · [CONTRIBUTING](CONTRIBUTING.md) / [中文](CONTRIBUTING_CN.md) · [CODE_OF_CONDUCT](CODE_OF_CONDUCT.md) · [SECURITY](SECURITY.md) / [中文](SECURITY_CN.md) · [CHANGELOG](CHANGELOG.md) · [DISCLAIMER](DISCLAIMER.md) · [发行说明源文件](scripts/release-notes/0.0.1.md) |

## 安全与免责声明

- **研究参考，非投资建议**：OpenLVPA 是开源量化研究与辅助分析软件。AI 输出、指标信号、跨级别收敛结论与历史回测结果仅供研究参考，不构成投资建议、买卖要约或收益承诺。
- **高风险杠杆**：期货、期权、加密衍生品与杠杆交易可能损失全部本金。
- **MCP 写权限**：OpenAlgo MCP 具备账户查询乃至下单写工具能力（写超时返回 `retry_safe: false` 时绝不盲目重发，先查委托与持仓）。默认强烈建议设置 `OPENALGO_MCP_READ_ONLY=1`（51 个工具剔除 14 个写工具后剩 37 个只读工具），并先在 Analyzer 模拟或快期模拟环境充分验证。
- **AS IS**：软件按「现状（AS IS）」提供，不附带任何明示或默示担保。完整条款见 [DISCLAIMER.md](DISCLAIMER.md)（中文正文附英文要点）。

## 许可与源码

- **非官方整合声明**：OpenLVPA 是社区/第三方开源软件汉化整合包，非 OpenBitFun 或 OpenAlgo 上游官方发行版，与上游作者无隶属、赞助或背书关系；`OpenBitFun`、`OpenAlgo`、券商与交易所名称及商标仅用于标识上游来源与兼容对象，其权利归各自权利人所有（见 [DISCLAIMER.md](DISCLAIMER.md)）。

- **许可证分层说明**：根 `LICENSE` 为 GitHub 可识别的标准 MIT 正文（版权行保留 `LICENSE-MIT` 原文），OpenLVPA 整合代码、OpenBitFun（MIT）与 OpenAlgo（AGPL-3.0-only）的许可分层与第三方归属见 `NOTICE`、`LICENSE-MIT` 与 `LICENSE-AGPL-3.0`，对应关系如下：OpenLVPA 整合补丁与原创代码（不含 OpenAlgo 衍生部分）以及 OpenBitFun 上游及其衍生主体均采用 **MIT**（OpenBitFun 版权 `Copyright (c) 2026 CWing`，上游 <https://github.com/GCWing/BitFun>）；OpenAlgo 上游代码及针对 OpenAlgo 的衍生整合（OpenAlgo 侧 MiniApp 适配、中文简繁词表、OpenAlgo 侧定制券商/数据插件与 `scripts/openalgo-*` 合成脚本）采用 **AGPL-3.0-only**（无 Section 7 附加条款，见 [LICENSE-AGPL-3.0](LICENSE-AGPL-3.0) 与 [NOTICE](NOTICE)）。LNFU 仅作机制参考、未直接搬运源码。
- **完整源码仓库**：
  - OpenLVPA 定制合成代码、文档与发行源码：<https://github.com/1688mengdie/openlvpa>（OpenAlgo MiniApp 界面右下角常驻「完整源码 (AGPL-3.0)」链接即指向此仓，经 `system.openExternal` 打开）
  - OpenAlgo 上游源码：<https://github.com/marketcalls/openalgo>
  - OpenBitFun 上游源码：<https://github.com/GCWing/BitFun>
