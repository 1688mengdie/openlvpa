# 参与共建 OpenLVPA（贡献指南）

[English](./CONTRIBUTING.md)

OpenLVPA 是**多 Agent 协同量化交易开源软件汉化整合包**（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包），将 OpenBitFun（NSH 2.0 多 Agent 运行时、跨设备远控与原生多语）与 OpenAlgo（量化交易、券商接口、行情数据底座与 MiniApp 运行时）两套上游开源软件做汉化、原生机制整合与量化链路整合。它是非官方社区整合发行包，不取代上游；`0.0.1`（beta 预发布）是整合包发行版号（底座 OpenBitFun NSH 2.0.0 内核 + OpenAlgo），上游原生能力归上游作者。本指南说明在遵守种子/吸收树/成品边界的前提下如何提交代码、文档与复核。

## 行为准则

尊重、友善、建设性地协作。所有参与者须遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。严禁在 Issue、PR 或评论中粘贴 API Key、券商凭据、`.env` 密钥或账户隐私数据。

## 一、种子、吸收树与成品边界

| 概念 | 位置 | 规则 |
|:--|:--|:--|
| **种子** | 本远端仓库 `https://github.com/1688mengdie/openlvpa` | 唯一交付物与唯一持久写面 |
| **吸收树** | 展开时按 [`scripts/absorbed-sources.json`](scripts/absorbed-sources.json) 克隆到 `.work/` 的 `openbitfun`（`main`）与 `openalgo`（`main`） | 只读原料，**树内零改动**，用完即删（展开末尾清理 `.work/`） |
| **成品** | 仓根 `.lvpa/`（由 `pnpm run expand` 合成） | 不入远端、每次重展开先删后建，脱离种子可独立构建/运行 |

由此推导的实现纪律：

1. **一切问题在合成阶段解决**：持久改动只落在种子侧文件（`crates/seams/**`、`scripts/*.mjs`、`crates/wiring/seams.json` 等）并在合成时写入 `.lvpa/`。**绝不只在 `.lvpa/` 就地修改作为成果**，也不提交 `.lvpa/` 或 `.work/`。
2. **继承原生、同等地位**：复用 OpenBitFun 与 OpenAlgo 原生机制（内置 MiniApp 释放与 `window.app` RPC 桥、原生 `/api/v1/*` 接口与券商会话/合约表路由、`PathManager` 等）。不另起私有 HTTP 服务、私有接口旁路、写死代理端口或重写原料树已有实现。
3. **只写功能代码，不添加判定门禁**：不自建干扰功能或拖慢构建的门禁、判据、校验包装、空桩或假断言。搜索工具级 10 秒硬超时（`Grep`/`Glob` 单次超过 10 秒立即中止底层搜索并失败返回，报错提示缩小路径、文件类型或模式范围后重试）属于既定定制功能，不得作为冗余门禁删除。
4. **严禁造假**：不写空桩、假实现或表面通过的假链路；缺真实行情、`oi` 或 `delta` 时按原生机制返回空/`null` 或明确报错，不补零、不伪造持仓量、不编造测试结果。
5. **保护面**：已经测试通过的功能（尤其是四象 `sixiang.js` 与乾坤 `qiankun.js` 指标及其公式语义）列入保护面，无根因不改、不重写公式、不顺带清理。

## 二、环境准备与常用命令

### 环境要求

- **Windows 10/11 x64**（主发行目标平台，运行期需 WebView2）。
- **Git** 与 **PowerShell 5.1+**，能访问 GitHub、npm、crates.io 与 Python 包源（种子展开直接从 GitHub 声明分支浅克隆最新 commit，不读本地固定 `E:/lvpa-baselines`）。
- 可选预装：MSVC C++ 生成工具（VS 2022 Build Tools VCTools 工作负载）、Rust stable（经 `rustup`）、Node `22.24.0`、`uv`、pnpm（版本对齐 `.lvpa/package.json` 的 `packageManager`）与 Inno Setup 6。缺省时 `scripts/target-dir.mjs` 与 `scripts/run-chain.mjs` 会自动准备或安装 MSVC 生成工具（`winget` 安装并经 `vswhere` 定位、`vcvars64.bat` 注入当前进程环境）、Rust 工具链、`uv`、Node 与声明版本 pnpm，并在 `desktop:build` 时通过 `winget` 静默安装 Inno Setup 6。

### 种子根命令

```powershell
# 第 ①～⑤ 步：克隆声明分支、合成 .lvpa/、安装 OpenAlgo/OpenBitFun 依赖并构建前端
pnpm run expand

# 第 ⑥ 步（构建安装包）：在已展开的 .lvpa/ 基础上跑桌面构建并产出 Inno Setup 安装包
pnpm run desktop:build

# 第 ⑥ 步（开发运行）：在已展开的 .lvpa/ 基础上启动桌面开发模式
pnpm run desktop:dev
```

- `desktop:build` 与 `desktop:dev` **不会自动重跑前五步**，运行前须已有 `pnpm run expand` 产出的 `.lvpa/`。两者实际是在 `.lvpa/` 目录内执行上游 `pnpm run <同名命令>`。
- 开发调试若要避免读写本机正式用户配置目录，可在 `.lvpa/` 内运行 `pnpm run desktop:dev -- --isolated-data`，或在启动进程的同一个 PowerShell 会话里设置进程级 `$env:OPENBITFUN_USER_ROOT` 与 `$env:OPENBITFUN_HOME` 指向独立临时目录。

## 三、代码与合成接缝规范

- **最小合成补丁**：对上游源码的转换优先用 `seams.json`（TOML 表键 set/append 或稳定文本块锚点 `head`/`replacement`）与 `sync-upstream.mjs` / `absorbed-sources.mjs` 中的合成函数实现；锚点选不随上游行号偏移的稳定结构，上游原生合并同等能力后删掉对应补丁。
- **不改不明命中集**：删改补丁前必须精确知道目标语句/表键，不做仓根级无边界递归删除，不用不明通配符误删原生功能。
- **端口与桥契约**：OpenAlgo 后端监听 `free_port()` 分配的 `127.0.0.1` 动态空闲端口并写入 `openalgo-runtime.json` 的 `port` 字段（**没有 `18741`、没有 `proxy_port` 本地代理**）；MiniApp 前端请求经 `window.app.call('http', ...)` 走宿主 Node worker 的 `worker.js` 转发，外链经 `system.openExternal` 打开。
- **MCP 契约**：5 个 toolset（`orders` 11 / `account` 9 / `marketdata` 17 / `utility` 5 / `research` 9）共 51 个工具；`OPENALGO_MCP_READ_ONLY=1` 剔除 14 个写工具剩 37 个。预置 stdio `command` 为 `<MiniApp>/python/python.exe`、`args = ["<MiniApp>/openalgo_start.py", "--mcp", "<MiniApp>/app/mcp/mcpserver.py"]`（第 3 项是传给 `run_mcp` 的脚本路径，不是 base URL）；`run_mcp` 启动时探活解析实际端口（runtime `port` 或 `.env` `FLASK_PORT`）并读取 `env.OPENALGO_API_KEY` 中的平台 API Key（预置 `""` 待用户从 `/apikey` 取 Key 后填入，缺 Key 退出码 1 进入原生 `Failed` 显示指引），在同进程内设置 `sys.argv = [".../mcpserver.py", "<API_KEY>", "http://127.0.0.1:<port>"]` 并用 `runpy` 执行原生脚本。若不经包装器直接启动 `app/mcp/mcpserver.py`，则遵循上游原生契约：`sys.argv[1]` 为 API Key、`sys.argv[2]` 为完整 base URL。界面 JSON 视图顶层写 `{"mcpServers": {...}}`（不带 `mcp_servers` 外层），直接改 `config/app.json` 才用 `mcp_servers.mcpServers.<name>` 嵌套；外部改文件后须在界面启动/重连或经界面 JSON 保存才建立会话。

## 四、分支、提交与 PR 规范

### 分支命名

自最新 `main`（或军团令文指定分支）切出：

- `feat/<issue号>-<短名>`：新功能或定制能力
- `fix/<issue号>-<短名>`：缺陷修复
- `docs/<短名>`：纯文档变更
- `chore/<短名>`：维护性变更

**禁止**：强推 `main`、复用已合并分支做无关任务、未经 L0 明令推送 tag（如 `v0.0.1`）或创建/公开发布 GitHub Release。

### Commit 规范

- 一个提交只做一件事；提交说明一行 **≤ 72 字符**，写清改动内容，**末尾带 issue 号**（如 `docs: 补充贡献指南种子边界 (#39)`）。
- 建议使用 `feat:`、`fix:`、`docs:`、`chore:`、`refactor:` 等前缀。
- 不提交 `.lvpa/`、`.work/`、临时脚本、构建产物、个人机器绝对路径残留、密钥或超大文件；提交前清理临时文件，确保 `git status` 干净。

### PR 契约（与军团流程兼容）

- PR 目标分支为 `main` 并关联对应 issue。
- **PR 正文首行必须为 `Closes #<issue号>`**（`chore/` 按项目规矩豁免的除外）。军团任务 PR 必须保留这一行原样不动，其余说明追加在下方。
- 使用 [.github/PULL_REQUEST_TEMPLATE.md](https://github.com/1688mengdie/openlvpa/blob/main/.github/PULL_REQUEST_TEMPLATE.md)，如实勾选「种子/成品边界自查」与「文档与源码事实核对」清单；未核实的项不要勾。
- PR 保持小而聚焦，严格在令文写面内改动，不修改无关模块或格式化全仓。
- **不得新建 `.github/workflows/` 或任何 CI/e2e/构建门禁工作流**，不把原料树自带的 CI/e2e 引入为合并门禁。

## 五、验证与构建验收分工

- **正向读码定位根因**：先沿需求规格把链路与代码逻辑读通、指出不成立的那一层与改点，再修改代码。**不造探针、不靠试运行结果反推改法**；同一处错第二次出现须回到第一次改法查漏掉的层。
- **遵守构建验收分工**：
  - 侦察/设计/执行段**不跑业务测试脚本、探针、浏览器自动化、插桩、起后端调接口或临时验证脚本**。
  - 构建验收只在被明确放行后运行构建命令（前置展开、`pnpm run desktop:build`、`pnpm run desktop:dev`）与核对产物。
  - 隔离安装与全链路实跑由被授权的验收段在**独立目录与独立用户根**（Inno `/DIR=`、`OPENBITFUN_USER_ROOT`、`OPENBITFUN_HOME`）下完成，**不触碰 L0 本机正在运行的 NSH 进程、掘金终端与正式 `%APPDATA%\openbitfun` 数据**，完成后清理测试临时文件。
- **交叉复核**：一席自证不算验收；由另一席在盘上源码或 PR 上正读核对该交付物。

## 六、文档贡献与事实核对清单

文档中的命令、路径、端口、工具数、界面入口、指标口径与券商能力必须逐条对照源码核实，不得把计划写成已支持：

- **命令**：种子命令看根 `package.json` 与 `scripts/run-chain.mjs`；成品内脚本看 `.lvpa/package.json`。
- **路由**：主图表页是 **`/charts`**（`/trading` 仅为旧地址重定向）；建号页 **`/setup`**，API Key 页 **`/apikey`**，Python 策略托管页 **`/python`**。
- **文件落点**（相对 MiniApp 释放根）：主库 **`app/db/openalgo.db`**（无 `data/openalgo.db` 自动迁移、无 `data/.env` 镜像），密钥 **`app/.env`**，1m 库 **`app/db/history_1m/`**，MCP 脚本 **`app/mcp/mcpserver.py`** 与托管解释器 **`python/python.exe`**，运行信息 `openalgo-runtime.json`（字段仅 `instance_id`、`child_pid`、`supervisor_pid`、`port`、`job_name`）。
- **重释放去留**：以 `openalgo_user_path` 与 `openalgo_sync_tree` 实际逻辑为准——`app/` 第一层 `db`/`data`/`log`/`logs`/`keys`/`strategies` 六个子目录整棵跳过同步覆盖；任意层级的 `.env`、`saved_keys`、`storage.json`、`strategy_configs.json` 以及 `.db`/`.duckdb`/`.sqlite`/`.sqlite3`/`-wal`/`-shm`/`-journal`/`.log` 后缀文件，以及 `app/` 根 `.env*` 文件均跳过覆盖；`openalgo_sync_tree` 只复制/覆盖未命中守卫的同名文件，不删除目标目录多余文件。`app/.env` 仅在文件不存在时写入初始模板（已存在则原样保留，不合并 `VALID_BROKERS`、不删 `FLASK_PORT`）；`app/strategies/indicators/sixiang.js` 与 `qiankun.js` 每次重释放由 `seed_openalgo_runtime` 强制覆写。因此自写策略、OpenScript 与策略配置在正常重释放中原地保留，文档提醒用户做外部备份是为了防误删、磁盘故障或整目录重置。
- **工具与模式**：**不存在 `Session` 工具**，会话工具为 `SessionControl`（`action` 为 `create/cancel/delete/rename/list`）与 `SessionMessage`（仅 `message` 必填；传 `session_id` 时禁传 `agent_type`）；`AgentSpawn` 参数为 **`agent_id` + `agent_type` + `prompt`**（可选 `model_id`），**没有 `subagent_type` 参数**。极简模式仅含 `Read, Edit, Write, ExecCommand, WriteStdin, ExecControl`，无军团编排工具且不挂 MCP。
- **指标口径**：四象 `sixiang.js` 是副图 `pane`（固定 `SZ=0, DL=1`），乾坤 `qiankun.js` 是主图 `onchart` 八色 K 线（固定周期常量 `T=1`）；均走 `POST /api/v1/history`，缺 `oi`/`delta` 置 `null` 不补零。
- **时区**：Python 策略与 OpenScript 定时调度硬编码 IST（`Asia/Kolkata`，UTC+5:30），比北京 UTC+8 晚 2.5 小时且不可配置（如北京 09:00 对应页面填 `06:30`）。
- **不得写入的过时描述**：`/api/v1/orderflow`、固定端口 `18741`、`proxy_port`、`data/.env` 恢复镜像、把图表页写成 `/trading`、把会话工具写成 `Session`。未实际运行构建不得预填 SHA256 哈希值或声称已签名、已实测。
- **格式与编码**：所有文件以 **UTF-8 无 BOM** 写入，中文不得出现 `<连续问号>` 替代串；YAML 模板语法合法；内部相对链接指向真实存在（或确认在固定清单内）的文件。

## 七、安全与许可合规

- **保密要求**：绝不提交 API Key、token、`.env`、`app/db/openalgo.db`（内含加密券商凭据与 `API_KEY_PEPPER` 绑定）、证书或个人账户截图。安全漏洞按 [SECURITY.md](SECURITY.md) 走 GitHub 私密 Security Advisory，不发公开 Issue。
- **许可分层**（见 `NOTICE`、`LICENSE-MIT`、`LICENSE-AGPL-3.0`）：
  - OpenBitFun 派生的主体装配、适配器 wrapper 与 OpenBitFun 侧接缝代码：**MIT**（保留 `Copyright (c) 2026 CWing` 与 MIT 许可声明）。
  - OpenAlgo 上游代码及 OpenAlgo 侧定制（OpenAlgo MiniApp 改造、简繁中文词表、自建券商/行情 Python 插件与 `scripts/openalgo-*` 合成脚本）：**AGPL-3.0-only**，无 Section 7 附加条款。
- **源码可得性**：改动 OpenAlgo 侧定制时，保持 OpenAlgo MiniApp 界面右下角可见的「完整源码 (AGPL-3.0)」链接与公开仓 <https://github.com/1688mengdie/openlvpa>（以及上游 <https://github.com/marketcalls/openalgo>）指向有效发布版本/tag。
