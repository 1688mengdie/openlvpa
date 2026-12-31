# OpenLVPA 首版发布手册（1.0.0）

本文规定 OpenLVPA `1.0.0` 的版本契约、发布前检查、隔离环境全链路验收、构建与产物核对，以及 **L0 拍板执行**的 tag 与 GitHub Release 发布命令。OpenLVPA 是社区/第三方维护的开源软件汉化整合包（基于 OpenBitFun 与 OpenAlgo），非上游官方发行版，`1.0.0` 为本整合包发行版本号。体例承接上游 OpenBitFun `docs/development/releasing.md` 与 `docs/verify-downloads.md`。

> **权限红线（必须遵守）**
> - 推送不可变 tag `v1.0.0`、创建或公开 GitHub Release、上传发布资产，**均属于 L0（用户）拍板动作**。
> - 乙方（各 L1/L2/L3 席位与自动化脚本）**未经 L0 明令绝不执行** `git tag`/`git push` tag、`gh release create`/`gh release upload`。
> - 乙方可完成的是：本地构建、生成安装包与 `SHA256SUMS`、准备非空发行说明、本地只读预检与资产核对。不得以本地预检或草稿冒充「已发布」。

## 一 版本契约与发行渠道

### 1. 版本号与 tag

| 项 | 契约值 | 说明 |
|:--|:--|:--|
| 首版正式版本号 | `1.0.0` | 不带前导 `v` 的裸版本号，写入版本字段与安装包文件名 |
| GitHub tag | `v1.0.0` | 带前导 `v` 的不可变版本 tag |
| `release_channel` | `stable` | 稳定版语义：`prerelease=false`、正式发布后 `make_latest=true` |
| Windows 安装包名 | `OpenLVPA-Desktop-1.0.0-windows-x64.exe` | Inno Setup 安装包，命名规则 `OpenLVPA-Desktop-<version>-windows-x64.exe` |
| 校验文件 | `SHA256SUMS` | 标准随包 SHA-256 清单；同名 `.sha256` 仅作兼容格式 |
| 发行说明 | `scripts/release-notes/1.0.0.md` | 非空，发布时作为 GitHub Release notes |

承上游 `releasing.md` 规则：**合并版本号或功能分支到 `main` 不会自动产生 tag 或发布 Release**。OpenLVPA 首版不依赖上游 `release-please` / GitHub Actions 发布流水线，发布动作由 L0 在本地或指定干净环境手动执行下列命令完成。Stable 正式版的版本拼写（`1.0.0`）与 GitHub Release 状态（正式版而非 prerelease/draft）是两件事，正式发布时两者都要核对。

### 2. OpenLVPA `1.0.0` 与宿主 NSH `2.0.0` 基线的关系

- OpenLVPA `1.0.0` 是建立在 **OpenBitFun NSH `2.0.0` 原生框架基线**之上的汉化整合发行版。`2.0.0` 是上游内核/原生壳基线标识，`1.0.0` 是 OpenLVPA 整合包自身的发行版本号。
- 合成后的 `.lvpa/` 是 NSH 工程布局（桌面应用在 `src/apps/desktop-nsh/`，没有旧 Tauri `src-tauri/` 目录）。发行版本统一为 `1.0.0` 的位置包括：
  - `.lvpa/package.json` 的 `version`（决定安装包版本与默认文件名版本来源）；
  - `.lvpa/Cargo.toml` 的 `[workspace.package].version`；
  - `.lvpa/src/apps/desktop-nsh/nsh.json` 的 `version`；
  - 若执行上游自检脚本 `node scripts/verify-release-version-sync.mjs --version 1.0.0`，该脚本还会检查 `src/miniapp-market-web/package.json`、`src/apps/relay-server/Cargo.toml`、`src/crates/services/relay-service/Cargo.toml`、`src/crates/services/page-function-runtime/Cargo.toml` 以及 `.release-please-manifest.json` 的 `"."` 字段，需要同步一致才能通过该脚本；不调用该脚本时也必须保证上面前三个决定安装包与界面版本的字段一致。
- 安装包文件名前缀：上游打包脚本按产品标识生成 `fileStem`，OpenLVPA 在合成接缝把传给 Windows 安装包构建（`buildWindowsInstaller`）的文件前缀转换为 `OpenLVPA`，使输出文件名为 `OpenLVPA-Desktop-1.0.0-windows-x64.exe`。
- **以下内部标识保持原生继承、不改动**，以免破坏 NSH 原生引用、窗口创建与用户数据定位：
  - crate 名 `openbitfun-desktop`、lib 名 `openbitfun_desktop_lib`；
  - 可执行文件名 `openbitfun-desktop.exe` / runner `openbitfun-nsh.exe`（安装包内与桌面快捷方式目标保持上游结构）；
  - `nsh.json` 的 `id` / bundleId（`com.openbitfun.desktop`）与 `dataNamespace`（`openbitfun`）。
- 因 `dataNamespace` 与包标识保持原生继承，OpenLVPA 的用户配置根目录仍是 `%APPDATA%\openbitfun`（`dataNamespace=openbitfun`），与 OpenBitFun 共享用户根；升级/共存说明与隔离验收注意事项均以此为准。

## 二 发布前检查清单

以下检查全部完成前，不得进入发布步骤（按角色勾选）：

### 冷启动与种子自洽
- [ ] 种子仅凭自身与远端最新吸收树即可冷启动重展开：`scripts/absorbed-sources.json` 声明正确。当前实际声明为 2 个项目（**不含 `lnfu`**，LNFU 只作机制参考面）：
  - `openbitfun`：`https://github.com/GCWing/BitFun.git`，`branch: "main"`；
  - `openalgo`：`https://github.com/marketcalls/openalgo.git`，`branch: "main"`。
- [ ] 冷启动机器无预置状态：前置展开命令 `pnpm run expand` 一条跑完前五步（种子展开 → `openalgo` 依赖安装 → 构建 `openalgo` 原生运行时 → 合成 `openbitfun` → `openbitfun` 依赖安装与前端构建），展开过程在临时 `.work/` 从声明 URL 拉取最新分支，完成后 `.work/` 清理、只剩种子与 `.lvpa/`。
- [ ] `pnpm run desktop:build` 一条命令跑到安装包终点，`pnpm run desktop:dev` 一条命令可启动开发模式并正常退出；全程无黑色控制台窗口残留、无孤儿进程。正常退出须走系统托盘图标右键退出或应用菜单退出（Windows/Linux 点主窗关闭按钮默认按 `app.close_button_behavior` 默认 `minimize_to_tray` 只最小化到托盘，也可设为 `quit` 后关窗），退出后子进程树由原生清理链回收；直接对 `desktop:dev` 终端按 Ctrl+C 属强制中断，上游 `scripts/desktop-nsh-dev.mjs` 以退出码 `1` 结束（`status ?? (signal ? 1 : 0)`），属中断退出码而非构建失败（实测 0 孤儿进程、无黑窗残留）。
- [ ] 合成链未引入原料树自带 CI/e2e 门禁或业务测试门禁，种子内无混入的临时探针、判据件与验单脚本。

### 版本同步与产物一致性
- [ ] `.lvpa/package.json`、`.lvpa/Cargo.toml`、`nsh.json` 版本均为 `1.0.0`（若走 `verify-release-version-sync.mjs` 自检则全项一致并通过）。
- [ ] 构建出的安装包文件名确认为 `OpenLVPA-Desktop-1.0.0-windows-x64.exe`，与 README、`INSTALL.md`、文档和发行说明中的包名一致。
- [ ] 界面关于/版本位置与安装包版本、文档描述无自相矛盾（文档已说明 NSH `2.0.0` 内核基线与 `1.0.0` 发行版本的关系）。

### 文档事实与链接
- [ ] 所有 Markdown 相对链接指向真实存在的文件（含 `docs/INDEX.md`、`getting-started/`、`agent/`、`strategy/`、`remote-i18n-ops/`、`releasing/` 与根目录治理文件）。
- [ ] 文档所写命令、路径、端口、配置键、工具数与代码一致，特别核对：
  - 真实数据库为 `app/db/openalgo.db`，1m 库在 `app/db/history_1m/`，密钥文件在 `app/.env`（**没有** `data/.env` 镜像）；
  - `openalgo-runtime.json` 记录真实 `port` 字段（**无 `proxy_port`**）；MCP `args` 末项为完整 `http://127.0.0.1:<port>`；
  - MCP 工具集共 5 个 toolset（`orders`、`account`、`marketdata`、`utility`、`research`），未开只读时 51 个工具、开 `OPENALGO_MCP_READ_ONLY=1` 时 37 个只读工具（工具数以实际源码枚举复核为准）；
  - 已清除旧私有 HTTP 服务、已拆除的 `/api/v1/orderflow` 旁路、写死的 `18741` 端口与 `proxy_port` 旧描述。
- [ ] 安装包未 Authenticode 签名、更新检查仍指上游 OpenBitFun 更新源等已知边界已在 README / 发行说明中如实写明，未把计划写成已支持。

### 许可、合规与发行说明
- [ ] 根目录许可文件齐备：`LICENSE`（主体 MIT）、`LICENSE-MIT`、`LICENSE-AGPL-3.0`（OpenAlgo 部分 AGPL-3.0-only）、`NOTICE`，以及上游版权头与第三方声明原样保留。
- [ ] 随 MiniApp 释放的 OpenAlgo 许可文本（`app/OPENALGO_LICENSE.txt` 等）与 `NOTICE` 一致。
- [ ] OpenAlgo MiniApp 界面右下角「**完整源码 (AGPL-3.0)**」链接指向 `https://github.com/1688mengdie/openlvpa`，上游官方论坛与 GitHub 外链保持原样；发布后该仓 `v1.0.0` tag 与 commit 均可公开访问，对应修改说明在 `NOTICE`/文档中写明。
- [ ] `DISCLAIMER.md`、`README.md`、`README.en.md`、`INSTALL.md`、`CONTRIBUTING.md`/`CONTRIBUTING_CN.md`、`SECURITY.md`/`SECURITY_CN.md`、`CODE_OF_CONDUCT.md`、`CHANGELOG.md` 齐备，`.github/ISSUE_TEMPLATE/` 与 `PULL_REQUEST_TEMPLATE.md` 齐备且不含敏感凭据。
- [ ] 发行说明 `scripts/release-notes/1.0.0.md` 非空，包含：功能亮点、已知边界（未做 Authenticode 签名、手动下载升级等）、免责声明摘要、SHA256 核验步骤与源码仓库地址。

## 三 隔离环境全链路验收

> **保护 L0 现用环境**：L0 本机可能正在运行 NSH 桌面端、掘金终端（`goldminer3.exe` / `gmterm-serv.exe`），用户配置根 `%APPDATA%\openbitfun`（`G:\C_Link\Users\Administrator\AppData\Roaming\openbitfun`）下的 `data/miniapps/openalgo` 存有约 54GB 历史数据。
> **严禁**为了验收去杀 L0 进程、重启掘金终端、删除或覆盖 L0 的 `data/miniapps/openalgo` 或其他配置目录。

### 1. 为什么要同时设置两个隔离变量

源码 `path_manager.rs` 中：
- `OPENBITFUN_USER_ROOT` 决定用户配置根（MiniApp 释放目录 `data/miniapps/openalgo`、会话与配置所在处）；
- `OPENBITFUN_HOME` 决定默认 `~/.openbitfun` 对应的主目录数据落点（dispatch 等数据）。

只设其中一个会导致另一部分数据仍落回真实用户目录（`OPENBITFUN_E2E_STORAGE_GUARD=1` 保护模式下也强制要求两者同设）。因此**两个必须同时设成同一隔离基目录下的不同子目录**。

### 2. 启动隔离实例（PowerShell 进程级环境变量）

在**新开的独立 PowerShell 窗口**中执行（进程级 `$env:` 只影响该窗口及其子进程，不改系统环境变量）：

```powershell
# 使用仓外独立临时目录，验收完成后整体清理；不要指向 L0 真实目录
$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$Base = "E:\openlvpa-e2e-$Stamp"

$env:OPENBITFUN_USER_ROOT = Join-Path $Base "user_root"
$env:OPENBITFUN_HOME      = Join-Path $Base "home"
# 可选加强隔离：把漫游/本地配置也指向临时目录，避免与已装实例串配置
$env:APPDATA              = Join-Path $Base "appdata"
$env:LOCALAPPDATA         = Join-Path $Base "localappdata"
New-Item -ItemType Directory -Force $env:OPENBITFUN_USER_ROOT, $env:OPENBITFUN_HOME, $env:APPDATA, $env:LOCALAPPDATA | Out-Null

# 方式 A：直接解压/安装到隔离目录后从该窗口启动 EXE（避免覆盖系统已装的同一 AppId 程序）
# 若安装 Inno 安装包，可在该窗口运行并指定隔离安装目录：
# & ".\OpenLVPA-Desktop-1.0.0-windows-x64.exe" /VERYSILENT /DIR="$Base\install"
# 然后从隔离安装目录启动 openbitfun-desktop.exe（保持上述环境变量仍在同一窗口内生效）
& "$Base\install\<实际安装子目录>\openbitfun-desktop.exe"
```

若用开发模式验证，也可在 `.lvpa/` 下运行 `pnpm run desktop:dev -- --isolated-data`（上游 NSH 自带的隔离数据参数），但仍建议同时设置上面两个环境变量双保险。注意验证期间不要在该隔离实例里启动依赖 L0 本机掘金终端独占会话的操作；掘金/天勤券商登录若需要单独验证，使用测试账号或只验证其报错与状态链路，不动 L0 已登录会话。

### 3. 隔离验收执行清单（全部在隔离实例与隔离用户根下完成）

- [ ] **安装**：在隔离目录完成安装，未覆盖系统正在使用的安装。
- [ ] **首启**：NSH 主窗口正常打开，无黑窗弹出；版本显示 `1.0.0` 与基线关系符合预期。
- [ ] **三语切换**：在原生语言设置中依次切换 `zh-CN`（简中）、`zh-TW`（繁中）、`en-US`（英文），OpenAlgo MiniApp 词表随之切换且无残留旧键。
- [ ] **OpenAlgo MiniApp 自启与 `/setup` 建号**：在隔离用户根 `$env:OPENBITFUN_USER_ROOT\data\miniapps\openalgo\` 下释放新版 MiniApp；MiniApp 自启后端（Flask-SocketIO 监听 OS 动态空闲端口，`openalgo-runtime.json` 记录实际 `port`）；在 `/setup` 创建隔离测试管理员账户并登录，在 `/apikey` 生成测试 API Key；确认界面无悬浮「启动/停止后端」控制窗、右上角用原生窗口按钮。
- [ ] **数据源/券商登录**：至少用一类不依赖 L0 会话的数据源/模拟账号完成登录与合约搜索（如公共源 `cnquotes`/`cnhistory` 或测试用加密源拉取真实 K 线；若测天勤使用独立模拟账号，不抢占实盘会话）。
- [ ] **MCP stdio 连接与只读拉数**：按文档配置 `mcp_servers.mcpServers.openalgo`（`command` 指向该隔离 MiniApp 的 `python/python.exe`，脚本路径指向 `app/mcp/mcpserver.py`，末项参数 `http://127.0.0.1:<隔离实例实际port>`，`API_KEY` 用隔离实例刚生成的 Key，`OPENALGO_MCP_READ_ONLY=1`），在设置界面启动/重连 MCP；`tools/list` 返回 37 个只读工具，调用 `get_quote` 等只读工具拉到真实返回（缺数据如实返回空/错误而非伪造）。
- [ ] **多 Agent 会话调用 MCP**：在非极简模式会话下，按 L1/L2/L3 军团角色派发单级别量价时空分析子任务，子 Agent 经 MCP 拉取行情/OI/delta 并只做单级别分析、不给直接买卖信号，跨级别收敛由汇总席完成；开启 Analyzer 模拟模式后由人工确认完成一次模拟下单并查单核仓。
- [ ] **桌面与远控桥路径与外链**：核对前端 `entry.tsx` 将回环请求转 `window.app.call('http')` 交 `worker.js` 代连本机回环后端的桥代码路径生效，不直连远端浏览器自身的 `127.0.0.1`；界面官方论坛/GitHub/「完整源码 (AGPL-3.0)」等外链通过 `window.app.system.openExternal` 正常打开浏览器。
- [ ] **正常退出与无残留**：通过正常退出应用（而非只关 MiniApp 标签页）关闭隔离 NSH；在任务管理器或 PowerShell 中确认该隔离目录下的 `openbitfun-desktop.exe`、`openbitfun-nsh.exe` 与 MiniApp `python.exe` 整棵进程树均已退出，无孤儿进程、无残留黑色控制台窗口。

### 4. 验收后清理

关闭所有隔离实例进程后，仅删除本次创建的临时隔离根目录（确认路径变量无误再删）：

```powershell
# 确认 $Base 形如 E:\openlvpa-e2e-... 且不是用户目录后执行
Remove-Item -LiteralPath $Base -Recurse -Force
```

**绝不对** `%APPDATA%\openbitfun`、`G:\C_Link\...` 或任何 L0 真实用户根执行上述清理命令。

## 四 构建与产物核对命令

### 1. 两条构建命令与调用链

种子根 `package.json` 声明（在种子根 `E:/openlvpa` 执行，不在 `.lvpa` 内手动改源码）：

| 命令 | 实际执行 | 覆盖范围 |
|:--|:--|:--|
| `pnpm run expand` | `node scripts/run-chain.mjs expand` | 冷启动六步中的前五步：展开吸收树、装 OpenAlgo 依赖、构建 OpenAlgo 原生运行时、合成 `.lvpa/`（含接缝重写与定制资产落位）、装 OpenBitFun 依赖并构建 `desktop-nsh:web` 前端 |
| `pnpm run desktop:build` | `node scripts/run-chain.mjs desktop:build` | 第六步：补齐 Inno Setup 6（Windows 下通过 winget 静默安装）并在 `.lvpa` 执行 `desktop:build`（`node scripts/desktop-nsh-package.mjs`，Windows 走 `package-desktop-nsh-windows.mjs` 调 ISCC 生成 Inno Setup 安装包） |
| `pnpm run desktop:dev` | `node scripts/run-chain.mjs desktop:dev` | 开发模式启动链 |

### 2. 安装包真实输出路径

Windows 打包脚本中 `outDir = join(root, "target/desktop-nsh")`（此处 `root` 为合成后的 `.lvpa` 根目录），Inno Setup 安装包直接输出到 `outDir` 根下，因此安装包路径为：

```text
E:\openlvpa\.lvpa\target\desktop-nsh\OpenLVPA-Desktop-1.0.0-windows-x64.exe
```

暂存目录为 `.lvpa/target/desktop-nsh/windows/<appName>`。若找不到安装包，先确认 `package-desktop-nsh-windows.mjs` 中的 `fileStem`/`outDir` 实际值，不要到上游 Tauri 的 `target/release/bundle` 目录找。

### 3. 生成 `SHA256SUMS` 并本地核对（乙方可做）

在 `.lvpa\target\desktop-nsh` 目录下用 PowerShell 生成 UTF-8 无 BOM 的标准 `SHA256SUMS`：

```powershell
$OutDir = "E:\openlvpa\.lvpa\target\desktop-nsh"
Set-Location $OutDir
$Asset = "OpenLVPA-Desktop-1.0.0-windows-x64.exe"
if (-not (Test-Path ".\$Asset")) { throw "未找到安装包：$OutDir\$Asset" }

$Hash = (Get-FileHash ".\$Asset" -Algorithm SHA256).Hash.ToLowerInvariant()
$Content = "$Hash  $Asset`n"
[IO.File]::WriteAllText((Join-Path $OutDir "SHA256SUMS"), $Content, [Text.UTF8Encoding]::new($false))

# 本地自验：确认写出的清单可被核验脚本读回并匹配
Get-Content .\SHA256SUMS
Get-FileHash ".\$Asset" -Algorithm SHA256
```

准备发布暂存目录（例如仓外 `E:\openlvpa-release-staging-1.0.0\`），只放入：
1. `OpenLVPA-Desktop-1.0.0-windows-x64.exe`
2. `SHA256SUMS`
3. 非空发行说明副本（发布用 `--notes-file` 读取 `scripts/release-notes/1.0.0.md`，也可将 `scripts/release-notes/1.0.0.md` 原样作为 notes 来源）

按 [verify-downloads.zh-CN.md](./verify-downloads.zh-CN.md) 中的自动比对脚本在暂存目录再跑一遍，确认交付给 L0 的两个文件互相匹配。核对完成后，把暂存目录绝对路径、文件大小、`SHA256` 值与 `scripts/release-notes/1.0.0.md` 路径报告给 L0。

## 五 L0 拍板发布命令模板（乙方禁执行）

> 本节命令**只能由 L0 本人执行**，或由 L0 明确下达书面/会话明令后按令执行。执行前确认 PR 已合并进 `main`，且目标合并提交在受保护的 `main` 历史上。

### 1. 发布前只读预检（安全，不改远端）

```powershell
Set-Location E:\openlvpa
git fetch origin
git status --short
git rev-parse origin/main

# 1) 远端 tag 必须尚未存在：预期无输出
git ls-remote --tags origin v1.0.0

# 2) GitHub Release 必须尚未存在：预期报错提示 release 不存在（非零退出码属预期）
gh release view v1.0.0 --repo 1688mengdie/openlvpa

# 3) 本地核对发布资产存在且 notes 非空
$Staging = "E:\openlvpa-release-staging-1.0.0"
Test-Path "$Staging\OpenLVPA-Desktop-1.0.0-windows-x64.exe"
Test-Path "$Staging\SHA256SUMS"
(Get-Item "scripts\release-notes\1.0.0.md").Length -gt 0
```

### 2. L0 方式 A（推荐，对齐上游 `releasing.md`）：先推不可变 tag，再创建 Release

上游 `releasing.md` 明确推荐：**先推送不可变版本 tag，再执行不带 `--target` 的 `gh release create`**。原因是给工作流相关提交传 `target_commitish` 时 GitHub 可能要求 token 具备 `workflows:write` 权限，而先推 tag 再对已有 tag 建 Release 不会触发该问题。

在已合并目标 PR 的 `main` 提交上执行（先确认本地 `main` 已快进到远端 `main`）：

```powershell
Set-Location E:\openlvpa
git checkout main
git pull --ff-only origin main

$Tag = "v1.0.0"
$Commit = git rev-parse HEAD
$Staging = "E:\openlvpa-release-staging-1.0.0"

# 再次确认该 commit 与 origin/main 一致且 tag 未占用
if ($Commit -ne (git rev-parse origin/main)) { throw "本地 main 与 origin/main 不一致" }
git ls-remote --tags origin $Tag

# 创建并推送不可变 tag
git tag $Tag $Commit
git push origin $Tag

# 对已推送 tag 创建正式 Release（不带 --target，默认非 prerelease、上传完成后发布）
gh release create $Tag `
  "$Staging\OpenLVPA-Desktop-1.0.0-windows-x64.exe" `
  "$Staging\SHA256SUMS" `
  --repo 1688mengdie/openlvpa `
  --title "OpenLVPA 1.0.0" `
  --notes-file "E:\openlvpa\scripts\release-notes\1.0.0.md"

# 确认已发布且非草稿/预发布（--latest 由 gh 在首个正式版自动设为 Latest，或显式核对）
gh release view $Tag --repo 1688mengdie/openlvpa
```

### 3. L0 方式 B（等价备选）：不预推 tag，由 `gh release create` 一步建 tag

若 tag 尚未推送，也可以由 `gh release create` 直接基于目标合并提交创建 tag 与 Release：

```powershell
gh release create v1.0.0 `
  "E:\openlvpa-release-staging-1.0.0\OpenLVPA-Desktop-1.0.0-windows-x64.exe" `
  "E:\openlvpa-release-staging-1.0.0\SHA256SUMS" `
  --repo 1688mengdie/openlvpa `
  --target <合并commit完整SHA> `
  --title "OpenLVPA 1.0.0" `
  --notes-file "E:\openlvpa\scripts\release-notes\1.0.0.md"
```

注意：若 `<合并commit>` 相对 tag 基点改动了 GitHub workflow 文件，`--target` 可能要求 `workflows:write` 权限；遇到权限拒绝时改用方式 A，不要为绕权限去改写历史。

### 4. 不可变 tag 纪律与发布后核对

- **不可变 tag**：`v1.0.0` 一旦推送，**绝不删除重建、绝不移动 tag、绝不 `git push -f`**。若发现发布物有致命缺陷，按语义另发 `1.0.1` / `v1.0.1`，不改写 `v1.0.0`。
- **发布后核对**（只读核对可由乙方在 L0 发布后执行）：
  - 用 `gh release view v1.0.0 --repo 1688mengdie/openlvpa --json isDraft,isPrerelease,assets,url` 确认 `isDraft=false`、`isPrerelease=false`、两个资产均已上传；
  - 在全新临时目录用 `gh release download v1.0.0 --repo 1688mengdie/openlvpa` 下载两个资产，按 `SHA256SUMS` 复算 SHA-256 一致，确认 `https://github.com/1688mengdie/openlvpa/tree/v1.0.0` 与「完整源码 (AGPL-3.0)」链接可公开访问；
  - 核对完成后删除该临时下载目录。

## 六 已知边界（发行说明与答复用户时须一致）

1. 安装包默认未做 Windows Authenticode 代码签名，SmartScreen 提示与处理见 [verify-downloads.zh-CN.md](./verify-downloads.zh-CN.md)。
2. 本发行未配置自有的自动更新签名与更新服务器；上游默认 updater 端点仍指向上游 OpenBitFun，用户升级 OpenLVPA 应按新版本 Release 手动下载并核验 `SHA256SUMS` 后覆盖安装（覆盖安装保留 `KEEP` 清单内用户数据，升级前自写策略脚本备份要求见 [directories-and-backup](../remote-i18n-ops/directories-and-backup.md)）。
3. OpenLVPA 与 OpenBitFun 共享 `dataNamespace=openbitfun` 用户配置根，在同一台机器并存/交替安装时共享 `data/miniapps/openalgo`；重释放保留与覆盖规则以 [directories-and-backup](../remote-i18n-ops/directories-and-backup.md) 为准。

## 相关链接

- [下载文件核验（中文）](./verify-downloads.zh-CN.md) | [Verify downloads (English)](./verify-downloads.md)
- [文档总导航](../INDEX.md)
- [安装说明](../../INSTALL.md) | [免责声明](../../DISCLAIMER.md) | [CHANGELOG](../../CHANGELOG.md)
