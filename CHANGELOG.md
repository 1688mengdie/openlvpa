# Changelog

本文件记录 OpenLVPA 所有重要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循[语义化版本](https://semver.org/lang/zh-CN/)。

## 版本与 tag 约定（后续滚动变更规范）

- **版本号与 tag**：发行版本写作 `X.Y.Z`（如 `0.0.1`），对应 GitHub 不可变 tag 为 `vX.Y.Z`（如 `v0.0.1`）。首版 beta 预发布使用 `release_channel` beta 语义并以 `--prerelease` 发布（不设为 Latest 正式版）；后续正式稳定版使用 `release_channel` stable 语义（非预发布、非草稿）。
- **OpenLVPA 发行版本 vs NSH 内核基线**：安装包版本、根 `package.json`、根 `Cargo.toml`（`[workspace.package]`）与 NSH manifest（`src/apps/desktop-nsh/nsh.json`）统一投影为 **OpenLVPA 发行版本**；OpenLVPA `0.0.x` 建立在 OpenBitFun **NSH `2.0.0` 原生框架基线**之上，窗口标题与部分内部组件保留 OpenBitFun 原生标识。界面与文档中的发行版本号、安装包文件名版本号必须保持一致，不得与内核基线 `2.0.0` 混写为包版本。
- **安装包资产命名**：Windows x64 安装包统一为 `OpenLVPA-Desktop-<version>-windows-x64.exe`（如 `OpenLVPA-Desktop-0.0.1-windows-x64.exe`），随包发布 `SHA256SUMS` 或同名 `.sha256` 校验文件。
- **变更分类**：每条变更归入 `Added`（新增）、`Changed`（变更）、`Fixed`（修复）、`Removed`（移除）、`Deprecated`（废弃）、`Security`（安全）或 `Docs`（文档）之一，并简述真实源码落点或用户可感知的行为变化。未完成构建与验证的功能不得写成「已支持/已验证」。
- **发行说明源文件**：每次发行的说明存放于 `scripts/release-notes/<version>.md`（首版为 `scripts/release-notes/0.0.1.md`），使用 GitHub CLI 创建 Release 时经 `--notes-file` 引用；先推 tag 的创建方式不带 `--target`（由 `gh release create` 一步建 tag 的方式带 `--target`）。
- **发布权限**：版本字段投影、安装包构建、SHA256 计算与发行说明准备由开发/构建段完成；**推送不可变 tag `vX.Y.Z`、创建/公开 GitHub Release 与上传发布资产属 L0 用户拍板动作**，未经明令不得执行。
- **更新日志维护**：每次合并功能性 PR 时同步更新 `## [Unreleased]`（或下一待发布版本段落）；发版时把 `Unreleased` 归入版本标题（如 `## [0.0.2] - YYYY-MM-DD`）。

## [0.0.1] - 待发布（首版 beta 预发布准备）

> 首版 beta 预发布版本号 `0.0.1`，GitHub tag 计划为 `v0.0.1`。本节为发行说明基线；最终产物大小、实际 SHA256 与隔离全链路实跑摘要由构建/验收段在真跑后回填至 `scripts/release-notes/0.0.1.md`。未经实跑前不声称已完成发行验收。

OpenLVPA 是**多 Agent 协同量化交易开源软件汉化整合包**（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包），非 OpenBitFun 或 OpenAlgo 官方发行版，不取代上游；首版 `0.0.1`（beta 预发布）是整合包发行版号（底座为 OpenBitFun NSH 2.0.0 内核基线 + OpenAlgo），上游原生能力归上游作者与贡献者所有。

### Added · 新增与双源合成能力

- **双源互补主体**：以 OpenBitFun（NSH `2.0.0` 原生框架基线，`main` 分支最新）为主体，合成 OpenAlgo（`https://github.com/marketcalls/openalgo`，`main` 分支最新）原生运行时作为同等地位的**完整内置 MiniApp**。OpenAlgo 原始源码与本体构建链不改，所有针对 OpenAlgo 的定制经 OpenBitFun/种子侧合成接缝生效。
- **OpenAlgo MiniApp 原生释放与生命周期**：随内置 MiniApp 机制释放到用户配置目录 `data/miniapps/openalgo`（默认 `%APPDATA%\openbitfun\data\miniapps\openalgo`），释放后与源码完全解耦、可热更新；自带托管 `python/python.exe` 与 `openalgo_start.py` 自启后端，监听 OS 动态分配回环空闲端口（`openalgo-runtime.json` 的 `port` 字段），无悬浮启动控制窗、无本地反向代理。
- **OpenBitFun 供应商适配 wrapper**：移植 CodeBuddy 与 Qoder 两项适配器 wrapper 机制，编在接缝上、原版公开接口不裁剪、Qoder WASM 运行时完整保留。
- **OpenBitFun 工具级搜索硬超时**：搜索类工具单次执行超过 **10 秒**立即中止底层搜索并失败返回，提示用户缩小路径、文件类型或模式范围后重试（按成品定制功能保留，不作为冗余门禁清理）。
- **LNFU 派发枚举移植**：在种子合成阶段放开会话/子代理派发枚举限制——会话侧 `SessionControl` / `SessionMessage`（`SessionMessageAgentType` 支持 `Standard`/`Cowork`/`DeepResearch`/自定义 `Other(String)` 透传）与子代理派发 `AgentSpawn`（参数 `agent_id`/`agent_type`/`prompt`）支持自定义 mode/subagent 类型，不附加额外门禁判据。
- **国内期货与自建券商插件**（经合成阶段放开上游 `VALID_EXCHANGES`、schema `OneOf`、service 白名单与前端交易所下拉限制，统一走原生 `/api/v1/*`）：
  - `cngm`（掘金）：依赖本机 `gmterm-serv` 终端，支持自动取本地 token 与死桥复用修复；主连与普通合约历史携带真实持仓量 `oi`。
  - `cntqsdk`（天勤）：账号密码独立登录（支持 `TqAccount`/`TqKq` 模式），不依赖掘金终端；主动买卖 `delta` 采用实时盘口价差法在独立 WAL 库累积估算（标注估算、买卖量与成交量守恒、不伪造更早历史）。
  - `cnhistory` / `cnquotes`：公共历史与实时行情源；1m 本地历史库落 `app/db/history_1m/`（`crypto_1m.db`、`cn_futures_1m.db`），后台同步首延 5 秒、每轮 60 秒并带 `disk_ok` 磁盘安全闸。
  - 加密数据（`binance`/`okx`/`bybit` 等）：1m 历史与最新 K 线、OI 历史与快照、逐笔 `aggTrades` 由本地归档任务写入 `app/db/history_1m/crypto_1m.db` 的 `agg_trades` 表，可经本地 `get_agg_trades`/`query_agg_trades` 或原生 `POST /api/v1/history` 的可选参数 `data_type="aggTrades"` 读取（`interval` 参数保持原生 `SUPPORTED_INTERVALS` 周期，不接受 `aggTrades` 伪周期）；OI 同源连续不跨所差分，Binance 源故障时共享取数层自动回退 Bybit/OKX 公共端点（OI 历史整段窗口切单一备源，不拼接、不跨源差分、不补零）。
- **四象与乾坤原生自定义指标**：`sixiang.js`（副图 `pane`，固定常量 `SZ=0, DL=1`）与 `qiankun.js`（主图 `onchart` 八色 K 线替换，固定周期常量 `T=1`）随释放落入 `app/strategies/indicators/`（同名文件强制更新）；走原生 `POST /api/v1/history` 取数，缺 `oi`/`delta` 置 `null` 不补零。
- **远控与外链原生桥**：OpenAlgo MiniApp 在桌面 WebView `srcdoc` 与 NSH 远控（手机 App/远端浏览器）中均经 `window.app.call('http', ...)` → 宿主 Node worker（`worker.js`）访问回环后端，远端浏览器不直连 `127.0.0.1`；官方论坛、GitHub、「完整源码 (AGPL-3.0)」等外链统一经 `system.openExternal` 打开。
- **原生多语切换**：OpenAlgo MiniApp 以种子 `locales.json`（14,472 键，含 `zh-CN`/`zh-TW`/`en-US`）为唯一词表，单份内联进 `ui.js`（用户释放目录根不写入也不读取 `locales.json`）；壳层与构建期转换后的业务展示位统一经宿主原生 `window.app.t(ROWS[key], key)` 查词（回退顺序：当前 locale 精确命中 → `zh*` 回退 `zh-CN` → `en-US` → `zh-CN` → 表首值 → fallback key）。构建期 `miniappI18nPlugin`（Vite `enforce: 'pre'` 插件，使用上游依赖已有的 `@babel/parser` 做 AST 展示位转换，无运行期 DOM 替换）将 `<frontend>/src` 下非测试 `.tsx`/`.ts` 文件的展示位——组件归属内 `JSXText`、21 个展示 JSX 属性、17 个 `I18N_OBJECT_LABEL_KEYS` 对象展示键（含菜单对象 `label`）与满足 `descOk` 的 `description` 对象键（改 getter 调用模块级 `t`）、带变量模板字面量（`{0}`/`{1}` 占位）、可静态求值的 `+` 拼接字符串与 `toast`/`alert` 首参字符串——替换为 `virtual:openalgo-i18n` 的查词调用，并在含组件内 JSX 转换点的函数组件注入 `useT()`。`Host` 通过公开 `app.on('localeChange', cb)`/`app.off('localeChange', cb)` 订阅更新 `<LocaleContext.Provider value={{ locale, t }}>`，Context 更新穿透 `React.memo` 触发消费组件原地重渲染，不卸载重挂 `<App />`、保留 `MemoryRouter` 路由与局部 state、不重启后端。业务枚举与逻辑字面量（`'BUY'`/`'LIMIT'`/`value` 等）不改写；对 `Open`/`Close`/`Low`/`High`/`Day`/`Week`/`Month`/`Year`/`Change` 等易歧义词由 `allowedByContext` 按 AST 兄弟 `value`/`get`/`id`、下拉选项组与标签语境消歧（非精确行情/周期/价格标签语境保持英文），参与 `===`/`!==` 等字符串比较的字面值与 `value` 等业务键保持原值；模块顶层无组件归属的 JSX、class `render` 内 JSX 与非展示位文本保持英文原文。
- **进程与黑窗防护**：后端子进程 `CREATE_NO_WINDOW`，按代命名 Windows Job Object（不设 `KILL_ON_JOB_CLOSE`）仅作 `openalgo_stop.py` 显式停止时的进程树分组，后端独立存续、不随 worker 回收或宿主退出自动终止；`openalgo_stop.py` 严格校验托管 `python/python.exe` 路径只清理本 MiniApp 进程树，不误杀 MCP；宿主 MCP stdio 保持原生 `Stdio::piped()` 持续排空 stderr（前 32 块写 debug 日志）防管道缓冲写满死锁，运行期与构建链无无框黑控制台残留。

### Docs · 文档与开源治理

- 重写根 `README.md`（中文主文档）并新增 `README.en.md`，清除旧版 `18741` 代理、`proxy_port`、`/api/v1/orderflow` 旁路、`data/.env` 镜像与 `data/openalgo.db` 未实现迁移等过时描述。
- 新增/完善根治理文件：`INSTALL.md`、`CONTRIBUTING.md`、`CONTRIBUTING_CN.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`SECURITY_CN.md`、`DISCLAIMER.md`（中文正文 + English Summary）与 `CHANGELOG.md`。
- 新增发行说明源文件 `scripts/release-notes/0.0.1.md`、GitHub Issue/PR 模板（`.github/ISSUE_TEMPLATE/` 与 `.github/PULL_REQUEST_TEMPLATE.md`，兼容军团 PR 首行 `Closes #<issue号>` 契约，不新增任何 CI/e2e 工作流）。

### Security · 安全默认

- 文档与安全策略默认建议 `OPENALGO_MCP_READ_ONLY=1`（51 个 MCP 工具剔除 14 个写工具后暴露 37 个只读工具），提示 `.env`（`app/.env` 中 `API_KEY_PEPPER`/`FERNET_SALT`）与真实主库 `app/db/openalgo.db` 配对保密备份、写超时 `retry_safe: false` 绝不盲目重发。
- OpenAlgo 界面右下角常驻「完整源码 (AGPL-3.0)」入口指向 `https://github.com/1688mengdie/openlvpa`（满足 AGPL-3.0 第 13 条源码提供要求）。
