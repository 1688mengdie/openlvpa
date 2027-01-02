# 安全策略

[English](./SECURITY.md)

OpenLVPA 是**多 Agent 协同量化交易开源软件汉化整合包**（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包），非 OpenBitFun 或 OpenAlgo 官方发行版，不取代上游。它在用户本机运行桌面级 AI Agent 运行时（OpenBitFun / NSH 2.0 内核），并内置量化交易 MiniApp 与本地后端（OpenAlgo）。它具备文件系统、终端、Git、MCP 子进程、远程控制以及券商行情/交易接口访问等广泛能力。由于权限范围与资金安全直接相关，项目优先处理安全漏洞上报。

## 受支持的版本

OpenLVPA 从 **`0.0.1`** beta 预发布版本起步（以 `--prerelease` 发布、不设为 Latest 正式版），采用滚动发布。安全修复只合入最新发布版本，旧版本不单独打补丁。

| 版本 | 是否支持 |
| ---- | -------- |
| 最新发布版（`main` 上最新 `0.0.x` tag） | ✅ |
| 较旧的发布版 | ❌ |

上报问题前，请先升级到最新[发布版](https://github.com/1688mengdie/openlvpa/releases)确认问题仍可复现。

## 如何上报漏洞

**不要通过公开的 Issue、Discussion 或 Pull Request 上报安全漏洞。** 在修复发布之前公开披露会使用户的账户与资金面临风险。

请通过 GitHub Security Advisories 私密上报：

➡️ **[上报漏洞](https://github.com/1688mengdie/openlvpa/security/advisories/new)**

该入口开启仅维护者可见的私密渠道。如果无法使用 GitHub Security Advisories，可以新建一个极简公开 Issue，**只写一句话**「我想私下上报一个安全问题」（不附带任何技术细节、账户信息或密钥），维护者会与你建立私密沟通渠道。

为便于分诊，请尽量提供：

- 漏洞的清晰描述及影响（如账户劫持、越权下单、数据泄露、权限绕过等）
- 受影响组件（NSH Rust 内核、桌面宿主、OpenAlgo MiniApp 桥 `ui.js`/`worker.js`、OpenAlgo Python 后端、MCP 服务 `app/mcp/mcpserver.py`、券商插件、安装器等）
- 使用**虚假测试密钥**的复现步骤或最小概念验证（PoC）
- 受影响 OpenLVPA 版本、操作系统版本及非敏感配置信息

**切勿在任何 Advisory、Issue 或评论中粘贴真实 API Key、`.env` 文件、`openalgo.db` 数据库、会话 Cookie 或账户对账单。**

## 密钥与本地数据保密

以下本地文件属于高敏感数据，必须严格保密：

1. **OpenAlgo API Key 与券商凭据**：在 OpenAlgo `/apikey` 页面生成的 API Key，以及券商登录时保存的账号、密码与令牌。
2. **`.env` 密钥文件**：`<MiniApp根>/app/.env`（默认路径 `%APPDATA%\openbitfun\data\miniapps\openalgo\app\.env`）。其中包含 `APP_KEY`、`API_KEY_PEPPER`、`FERNET_SALT`，用于经 PBKDF2 派生 Fernet 密钥来加密数据库中的券商凭据、API Key 与 TOTP 密文。
3. **主数据库 `app/db/openalgo.db`**：真实库文件位于 **`<MiniApp根>/app/db/openalgo.db`**（由 `app/.env` 的 `DATABASE_URL = 'sqlite:///db/openalgo.db'` 与后端工作目录 `app/` 决定）。部分早期文档误写为 `data/openalgo.db`——**一律以现行真实路径 `app/db/openalgo.db` 为准**，也不存在 `data/.env` 自动备份镜像。本地 1m/OI/逐笔历史库位于 `app/db/history_1m/`。

防护与备份规范：

- **`app/.env` 与 `app/db/openalgo.db` 必须配对备份**：数据库密文依赖 `app/.env` 中的密钥派生解密；若只泄露数据库文件而无 `.env` 相对安全，但**两者一起泄露等于泄露全部券商密钥**。请将备份放在加密或离线介质中，不要把含这两者的目录放进公开网盘或提交进 Git。
- **严禁手工修改 `API_KEY_PEPPER` 或 `FERNET_SALT`**，否则库内已有密文将无法解密。重释放内置 MiniApp 时 `app/db/` 目录会被自动保留；`app/.env` 已存在即原样保留（不删除 `FLASK_PORT`、不重新合并 `VALID_BROKERS`），仅在文件缺失时写入初始模板。
- 限制 Windows NTFS 访问权限仅本人账户可读；`openalgo-runtime.json` 记录本地动态 `port`（仅监听 `127.0.0.1`），不要把该回环后端端口直接暴露到公网或路由器端口映射。

## MCP 权限风险与安全默认配置

OpenAlgo stdio MCP 服务（`python/python.exe` + `app/mcp/mcpserver.py`）原生共注册 **51 个工具**，分属 5 个 toolset（`orders` 11、`account` 9、`marketdata` 17、`utility` 5、`research` 9）：

- **其中 14 个是写/破坏工具**：含下单、改单、撤单、批量撤单、平仓、切换 Analyzer 模式（`analyzer_toggle` 属于 `orders` 且为写工具）以及外发 Telegram/Slack/Discord 告警消息。MCP 进程启动时拿到有效平台 API Key 后，若未开启只读保护即持有调用这些写工具的能力。
- **默认建议开启只读保护 `OPENALGO_MCP_READ_ONLY=1`**：在 MCP 配置 `env` 中设置后，服务端在注册阶段直接剔除全部 14 个写工具（`analyzer_toggle` 也不出现在 `tools/list`），**只剩 37 个只读工具**。需要进一步收窄可设 `OPENALGO_MCP_TOOLSETS=marketdata,account,research`（逗号分隔小写 toolset 名；若把 toolsets 只设为 `orders` 且开只读会得到 0 个工具）。
- **Analyzer 模拟开关**：需要切换模拟/实盘模式时由用户在 OpenAlgo 界面手动操作，不要为切换模式而给 Agent 放开写权限。
- **超时与 `retry_safe: false`（防重复下单）**：下单请求没有客户端幂等键。写操作发生超时返回 `retry_safe: false`（`verify_first: true`）时，券商端可能已收到委托甚至已成交。**严禁自动重试或盲目重发**，必须先用返回中 `verify_with` 建议的只读工具（如 `get_order_book`、`get_trade_book`、`get_position_book`）核查委托簿、成交簿与持仓，再由人工确认处理。
- **API Key 走原生 MCP `env` 配置**：`config/app.json`（`mcp_servers.mcpServers.openalgo`）预置 `command` 为 `<MiniApp根>/python/python.exe`，`args` 默认为 `["<MiniApp根>/openalgo_start.py", "--mcp", "<MiniApp根>/app/mcp/mcpserver.py"]`，`env.OPENALGO_API_KEY` 预置为 `""` 待用户在 `/apikey` 取得 Key 后填入。启动时由包装器 `openalgo_start.py` 的 `run_mcp` 探活解析后端实际端口（runtime `port` 或 `.env` `FLASK_PORT`）并从该环境变量读取 Key（缺 Key 时退出码 1 进入原生 `Failed` 并在 `statusMessage` 显示指引，不查库解密），再在同进程内把 `sys.argv` 设为 `[".../mcpserver.py", "<API_KEY>", "http://127.0.0.1:<port>"]` 通过 `runpy` 执行原生 `mcpserver.py`（包装器不改写 `app.json`，外层命令行参数 `args` 不含 Key）。注意 Key 以明文存于本机 `config/app.json` 的 `env` 中，请勿外发该文件或含 Key 的截图。若绕过包装器直接运行 `app/mcp/mcpserver.py`（原生契约：`sys.argv[1]` 为 Key、`sys.argv[2]` 为 base URL），Key 会出现在该子进程命令行中；分享进程列表或含完整命令行的排障转储前，须把命令行里的 API Key 替换为 `<REDACTED>`。
- **自定义脚本权限差异**：OpenScript 在沙箱内运行（无网络/文件/DOM 权限），但**自定义 `.js` 指标（`app/strategies/indicators/`）是非沙箱 ES module**，在页面里拥有 DOM/网络/存储权限；Python 策略（`app/strategies/scripts/`）则是独立真实 Python 子进程。只安装可信来源的指标与脚本。
- **进程隔离保护**：OpenAlgo 后端启停脚本（`openalgo_start.py` / `openalgo_stop.py`）只操作释放目录下自带 `python/python.exe` 且属于其 Job Object 的进程，不会无差别 `taskkill` 杀掉 MCP 或其他 Python 进程。

## 披露流程

- 维护者目标在 **5 个工作日内**确认收到新的上报。
- 维护者会与上报者确认问题、评估严重程度并确定修复时间线，并持续同步进展。
- 修复发布后，会发布安全公告，并在上报者同意的情况下致谢上报者（可匿名）。
- 遵循协调披露原则：公开披露前请给维护者留出合理的修复窗口期。

## 适用范围

适用范围内：

- 本仓库中的 OpenLVPA 合成接缝与补丁（`crates/seams/`、`crates/wiring/`、`scripts/`）、OpenAlgo MiniApp 桥与 worker、启动/停止脚本、自建券商与数据插件、MCP 配置与只读/鉴权保护逻辑。
- OpenLVPA 发行打包与安装器行为。上游 OpenBitFun/OpenAlgo 本体漏洞也可同时向上游报告，但若 OpenLVPA 用户需要同步更新，请私下告知维护者。

不在适用范围内：

- 纯粹依赖第三方上游修复且无 OpenLVPA 特有暴露面的依赖漏洞（请先报上游）。
- 需要先攻陷本机、物理接触机器或已获取本机管理员提权的攻击场景。
- 由市场行情波动、策略自身逻辑或用户明确授予 Agent 权限范围内的正常下单造成的损失（**但绕过已设置的 `OPENALGO_MCP_READ_ONLY=1` 或鉴权控制**的漏洞明确在适用范围内）。

## 安全港（Safe Harbor）

对于善意发现并按照本策略上报漏洞，且在测试过程中避免侵犯隐私、使用他人真实账户交易、破坏数据或中断服务的研究者，项目不会对其采取或支持任何法律行动。
