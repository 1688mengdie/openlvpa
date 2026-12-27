# OpenLVPA

**量价时空双线多维交易系统。**

Lion Volume Price Action.

OpenLVPA 把 OpenBitFun 与 OpenAlgo Desktop 两套原版软件合成一件产物，加上中文化与 LVPA 自己的策略与呈显，成品只有一件。

上游源码不入本仓。它由同步步按声明的远端与分支在每次构建时取入，本仓只存组装、接缝与本地化。取用声明见 `NOTICE`。

## 冷启动展开与两条命令

冷启动机器上只需预装 `git`，Rust（rustup/stable cargo）、uv、Node、pnpm 由前置展开链自动准备，Inno Setup（`ISCC.exe`）由 `desktop:build` 在缺失时用 `winget` 自动安装。成品落在仓根 `.lvpa/`，中间目录 `.work` 在展开结束时清理。

先跑前置展开一条命令，跑完冷启动六步中的前五步（种子展开、OpenAlgo 依赖安装、构建 OpenAlgo 原生运行时、合成 OpenBitFun、OpenBitFun 依赖安装与前端构建），并在运行 `expand` 的这台开发机上预置 OpenAlgo MCP 停用模板（最终安装用户机器由 OpenAlgo MiniApp 首次启动后端就绪时自动写入，无需跑 `expand`），产出可直接构建与开发的 `.lvpa/`：

```
pnpm run expand
```

然后按需二选一跑第六步（构建 OpenBitFun），两条分叉各自一条命令跑到终点，不合成一条：

```
pnpm run desktop:build
```

全链路出包模式，一次交出可安装的成品。Windows 安装包落在 `.lvpa/target/desktop-nsh/<Name>-Desktop-<version>-windows-<arch>.exe`（默认同名目录包在 `.lvpa/target/desktop-nsh/windows/<Name>/`）。

```
pnpm run desktop:dev
```

全链路开发模式，改一处源码即生效；可从成品直接启动并在退出开发会话时正常退出。

## MiniApp 入口与简体中文、繁体中文、英文切换

OpenAlgo 以内置 MiniApp 形式交付，后端由 MiniApp 自己启动与停止，随 OpenBitFun 前端启停，不另起外部服务。首次安装或启动新版后，内置释放机制把运行时释放到用户配置目录（所有 NSH 版本共享）：

- 释放根目录：`%APPDATA%\openbitfun\data\miniapps\openalgo\`（若设了环境变量 `OPENBITFUN_USER_ROOT`，则取该目录下的 `data\miniapps\openalgo\`）。
- 内置 Python：`python\python.exe`；后端源码与脚本：`app\`；MCP 脚本：`app\mcp\mcpserver.py`；运行时配置与数据库：`app\.env`、`app\db`。
- NSH 重新释放/升级替换运行时时，`app\` 下只保留 `app\.env` 与 `app\db` 两项（见 `seams.json` 合成进 `seed_openalgo_runtime` 的保留列表 `[".env", "db"]`，因此账户与 API key 数据库跨释放保留），`python\` 整体换新，其余 `app\` 会被新版替换，包括 `app\strategies\`。自写的指标和脚本升级前务必先备份。

打开 MiniApp 的方式：

1. 左侧导航栏「资源库 → 空间」（Library → Spaces），或「首页 → 小应用」（Home → Mini Apps），或按 `Ctrl+K` 搜「打开 Mini Apps」（Open Mini Apps）。
2. 点 OpenAlgo 图标，在独立标签页启动，MiniApp 自动拉起后端与本地代理（首选代理端口 `http://127.0.0.1:18741`，若被占用自动顺延 18742…，后端真实端口为动态空闲端口，均写入运行时 `openalgo-runtime.json`）。
3. 首次使用进入 `/setup` 创建管理员账户，系统同时自动生成 64 位十六进制 API key 入库；随后在券商配置入口 `/broker` / `/broker/config` 配置券商 API 密钥并完成对应券商 OAuth 回调授权。同一时刻只有一个活跃券商会话。

语言切换走 OpenBitFun 原生多语机制与 MiniApp 自带词表，不自建翻译层：

- 在 OpenBitFun 按 `Ctrl+,` 打开设置 →「偏好设置 → 通用」（Settings → Preferences → General），在页面顶部语言选择器选「简体中文」（`zh-CN`）、「繁體中文」（`zh-TW`）或「English」（`en-US`），立即生效，无需重启。
- OpenAlgo MiniApp 的界面文案读取词表 `locales.json`（含 `zh-CN`、`zh-TW`、`en-US`），随 NSH 宿主语言切换即时重渲染，无需重启；若换过版本后界面异常，先删除用户配置目录下旧的 `data\miniapps\openalgo`（只删这一项，不动其他配置）再启动 MiniApp，确保释放的是新版词表。

## OpenAlgo MCP 配置与验证

### 架构与连接方式

OpenBitFun 提供 Agent 与会话链路，OpenAlgo 通过 MCP 向 Agent 暴露行情、账户、订单与研究工具（官方工具参考列明共 51 个工具）。接入使用 **本地 stdio** 方式：OpenBitFun 拉起 `mcpserver.py` 子进程，进程内部通过 OpenAlgo Python SDK 请求正在运行的 OpenAlgo 后端。

不走内置 `/mcp` HTTP 端点：该端点默认关闭（需同时设 `MCP_HTTP_ENABLED=True` 和 HTTPS `MCP_PUBLIC_URL`），且鉴权使用 OAuth JWT 而非 API key，不能拿 `X-API-KEY` 当 Bearer token。

### 自动配置与真实触发时机（默认开箱流程）

OpenBitFun 没有独立的用户级 `mcp.json`。原生读取的是用户配置文件：

- 路径：`%APPDATA%\openbitfun\config\app.json`（优先受 `OPENBITFUN_USER_ROOT` / `OPENBITFUN_E2E_USER_ROOT` 影响），顶层键 `"mcp_servers"` → `"mcpServers"`。下文 `<用户配置目录>` 均指 `%APPDATA%\openbitfun`（或你设置的 `OPENBITFUN_USER_ROOT`），JSON 中的路径请写成正斜杠 `/`。
- 项目级配置键为 `"project.mcp_servers"`；同名 `id` 合并优先级为 `project > user > builtin`（`builtin` 当前为空列表），同 id 由后一级整条覆盖而非字段深合并。

两阶段自动写入：

1. **开发机 `pnpm run expand` 预置模板**：只在执行 `expand` 的这台机器合并写入下面的停用模板，`args` 已补齐 3 项（脚本路径、空 key 占位槽、默认代理地址），长度满足 `mcpserver.py` 的 `len(sys.argv) >= 3` 要求，不会因缺参抛 `ValueError`。
2. **MiniApp 启动后端就绪时自动补齐真值（随安装包到任意最终用户机器）**：`openalgo_start.py` 拉起 Flask 后端并确认健康、代理启动且 `openalgo-runtime.json` 写好后，在独立 Python 子进程中读取 `app/.env` 载入 `API_KEY_PEPPER`、`FERNET_SALT` 与 `DATABASE_URL`，直接读 `db/openalgo.db` 的 `api_keys` 表并用 `database/auth_db.py` 的 `decrypt_token` 解密出明文 key（不依赖 Flask 请求上下文，也不要求已有活跃券商会话），随后把真实 key、本次真实 `proxy_port`（`http://127.0.0.1:<proxy_port>`）写入本机 `config/app.json`，并自动置 `enabled: true, autoStart: true`。

**触发条件提醒**：MCP 配置同步只发生在 **OpenAlgo MiniApp 启动后端并确认就绪的那一刻**。如果你是在 MiniApp 已经在运行时完成 `/setup`（或刚重新生成过 API key），**需要关闭并重新打开一次 OpenAlgo MiniApp（重启其后端）**才会触发这次自动同步；尚未 `/setup` 时则保持 `enabled: false, autoStart: false` 模板，`args[1]` 为空字符串占位。密钥只落本机用户配置目录，不写入仓库或源码。

`expand` 期预置的 JSON 形状如下（路径均为正斜杠）：

```json
{
  "mcp_servers": {
    "mcpServers": {
      "openalgo": {
        "name": "OpenAlgo",
        "type": "local",
        "command": "<用户配置目录>/data/miniapps/openalgo/python/python.exe",
        "args": [
          "<用户配置目录>/data/miniapps/openalgo/app/mcp/mcpserver.py",
          "",
          "http://127.0.0.1:18741"
        ],
        "enabled": false,
        "autoStart": false
      }
    }
  }
}
```

合并规则：保留 `app.json` 所有其他顶层键、其他 MCP 条目以及 `mcp_servers` 下的额外键；也兼容 `mcp_servers` 为数组的旧格式（数组元素补齐 `id: "openalgo"`、`type: "local"`、`location: "user"`，`location` 对应 `ConfigLocation` 的 kebab-case serde 取值 `"built-in"` / `"user"` / `"project"`）。**只刷新本种子管理的条目**（`openalgo` 尚不存在、或已有条目的 `command` 指向释放目录内置 `python.exe` / 路径含 `data/miniapps/openalgo`、或 `args` 指向释放目录 `mcpserver.py`）；若你把 `openalgo` 改成了外部命令或其他解释器，视为外部自定义，原样保留不覆盖。若本次取 key 失败而条目已有非空 key，保留原 key 不清空。JSON 损坏时不覆盖原文件、仅记一行日志跳过，且在 `expand` 调用处已捕获异常不会中断合成；正常写入走同目录临时文件原子替换，内容无变化不重写。

`config/app.json` 被外部改写后的重载行为（按源码核实）：NSH 桌面端启动时会监听配置目录（`global.rs` 的 `spawn_config_file_reload_poller`，文件监听不可用时回退每 30 秒轮询，防抖 150ms），磁盘指纹变化时调用 `reload_if_changed_on_disk` 重新加载配置。该重载只刷新配置与广播 `ConfigReloaded`（会话管理器订阅它刷新模型解析配置），**不会自动对 MCP 连接列表做 `reconcile_persisted_configs`**；MCP 运行期 reconcile 由「MCP 服务器」设置页的 `save_json_config_and_reconcile`（或卡片启动/停止/重启操作）触发。因此外部同步 `app.json` 后，若 OpenAlgo 尚未显示已连接，到「设置 → 设备 → MCP 服务器」（Settings → 设备 scope → `settings.mcp.title`「MCP 服务器」）点该服务器的启动/重启按钮，或重开 NSH 即可。

### 源码事实：为什么 `args` 必须是 3 项

`mcp/mcpserver.py:30-50`：

- stdio 启动强制要求 `sys.argv[1]`（API key）与 `sys.argv[2]`（host），`len(sys.argv) < 3` 直接抛 `ValueError` 退出。只改 `enabled: true` 而不给 3 项 `args` 必崩。
- stdio **不读 `.env`，也不读 `OPENALGO_API_KEY` 环境变量**；OpenBitFun 的 MCP 解析与进程拉起代码也不支持 `${VAR}` 占位插值。
- API key 在数据库 `db/openalgo.db` 的 `api_keys` 表中**加密存储**（`api_key_encrypted` 列由 `encrypt_token`/`decrypt_token` 加解密，密钥由 `.env` 中 `API_KEY_PEPPER` 与 `FERNET_SALT` 经 PBKDF2 派生；另有 `api_key_hash` 用于校验），明文不落 `.env`。`auth_db.get_first_available_api_key()` 额外要求 `auth` 表存在未撤销且带券商的会话，所以种子启动同步直接按 `api_keys` 表行解密，未登录券商也能拿到 `/setup` 生成的 key。

### 进阶：手动 JSON 配置与只读 / 工具集筛选

自动流程不满足你的定制需要时，可在「设置 → 设备 → MCP 服务器」（Settings → Device → MCP 服务器）切到 JSON 视图（顶层为 `{"mcpServers": {...}}`）手动编辑。注意：一旦 `command` 改成外部解释器、`args` 不再指向本释放目录的 `mcpserver.py`，种子就把它当作外部自定义条目，后续不再自动刷新 key 与端口。

下面路径中的 `<用户配置目录>` 请按本机 `%APPDATA%\openbitfun`（或 `OPENBITFUN_USER_ROOT`）替换为正斜杠绝对路径；host 可填 `openalgo-runtime.json` 里的真实 `proxy_port`（代理会原样转发请求到后端）：

```json
{
  "mcpServers": {
    "openalgo": {
      "name": "OpenAlgo",
      "type": "local",
      "command": "<用户配置目录>/data/miniapps/openalgo/python/python.exe",
      "args": [
        "<用户配置目录>/data/miniapps/openalgo/app/mcp/mcpserver.py",
        "粘贴/apikey返回的64位十六进制key（明文key也可在已登录的/apikey页面查看）",
        "http://127.0.0.1:18741"
      ],
      "env": {
        "OPENALGO_MCP_READ_ONLY": "1"
      },
      "enabled": true,
      "autoStart": true
    }
  }
}
```

- 查看明文 key 的页面：OpenAlgo 前端右上角头像菜单 `Profile` → `API Key`（`/apikey`，菜单 label 原文 `API Key` 见 `frontend/src/config/navigation.ts:70`），或 API `GET /apikey` 带 `Accept: application/json`。MCP 调用期间请保持 OpenAlgo MiniApp 后端在运行。
- `OPENALGO_MCP_READ_ONLY: "1"` 表示只读模式，只读过滤由服务端注册工具时决定（`mcpserver.py` 中 `READ_ONLY and is_write` 不注册写工具），模型无法自行开启写工具；确认需要让 Agent 下单时再删除该 `env` 项（另可用 `OPENALGO_MCP_TOOLSETS` 限定工具集子集，合法集合为 `orders,account,marketdata,research,utility`）。MCP 默认策略标签为 `python mcp`，产品类型默认 `MIS`。
- 原生界面保存 JSON 使用 `save_json_config_and_reconcile`：校验后通过 `replace_user_json_config` 把 `app.json` 的 `mcp_servers` 值整体替换为 JSON 视图内容（`config_to_cursor_format` 只回写已知字段），再调 `reconcile_persisted_configs` 做运行期对账，因此保存时勿删视图里已有的其他服务器条目，条目自定义未知字段请在保存前确认是否需要。

### 验证 MCP 已接入会话

1. 前置：「设置 → 模型」（Settings → 设备 scope → 模型，标题 `settings.page.models`「模型」）已配好模型并测试连通；「设置 → 设备 → MCP 服务器」里 OpenAlgo 卡片显示已连接；OpenAlgo MiniApp 后端在运行。
2. `Ctrl+N` 新建会话，在输入框下方会话模式选**标准、极致或创造**之一——**极简（Minimal）模式默认精简隐藏 MCP**（`feature.ai-assistant.md:47`），不要用极简模式验 MCP。
3. 在聊天输入框输入 `@` 进入 MCP 列表点名 OpenAlgo MCP 服务器（也可直接搜工具名反查所属 MCP）；若已在「设置 → 设备 → 执行 → 工具定义加载 → 按需加载工具定义」（`settings.field.deferredToolLoading`，配置路径 `ai.enable_deferred_tool_loading`）开启按需加载工具，也可直接描述需求让工具按需加载。
4. 先用只读问题验证，例如「查询当前账户持仓和资金」。MCP 响应外层带 `_openalgo_mcp_security` 与 `data` 包装；若写操作超时返回 `retry_safe: false`，**不可盲目重试下单**，先到订单页核实状态。

## 指标设置

### 自定义图表指标（JavaScript）

1. 编写纯 `.js` 文件（不使用 TypeScript、JSX 或 `import`），放入指标目录 `strategies/indicators/`。
2. 在释放后的 OpenAlgo MiniApp 运行时里，该目录对应：
   `%APPDATA%\openbitfun\data\miniapps\openalgo\app\strategies\indicators\`
3. 打开 MiniApp 内 `/trading` 图表页面，点右侧指标选择器（indicator picker）即可看到新指标并加载，无需重启后端或刷新页面。
4. **重释放注意**：`app\strategies\` 不在 NSH 内置释放保留清单（`[".env", "db"]`）内；重跑 `pnpm run expand` 只更新 `.lvpa/` 内的运行时资源，之后在 NSH 中触发重新释放/升级替换时 `app\strategies\` 会被新版替换。升级或触发重新释放前，先备份 `app\strategies\` 下自己的指标与脚本文件，替换后再放回去。
5. **安全提示**：指标 JS 非沙箱运行，拥有当前登录会话权限，可以调用 `/api/v1/`（含下单接口）。只放自己写的或可信来源的指标代码。

### 用 OpenScript 写研究指标（Study）

在 `/trading` 右侧栏 **Scripts** → **New script** 选 **Study**，写完按 `Ctrl+S` 保存编译（产物存到 `strategies/openscript/<名称>.oscript.program.json`），点 **Add to chart** 叠加到图表上。OpenScript 在沙箱里运行，无网络与文件 API，比外部 JS 指标更隔离；同样记得备份 `app\strategies\`。

## 策略全链路、回测与绩效风控

1. **建策略脚本**：`/trading` 右侧栏 **Scripts** → **New script**，类型选 **Strategy**（策略）。
2. **保存编译**：`Ctrl+S` 保存即编译，编译产物写入 `strategies/openscript/<名称>.oscript.program.json`。编译报错先看编辑器报错位置改语法与参数。
3. **图上回测**：点 **Run on chart** 把策略跑在历史行情上并把成交画到图上；`BacktestPanel.tsx` 结果区显示净收益（Net profit）、收益率（Return）、交易次数（Trades）、胜率（Win rate）、盈亏比（Profit factor）、期望值（Expectancy）、最大回撤（Max drawdown）等指标，成交与费用明细在结果标签页（`BacktestResultTabs`）查看；若脚本在 `strategy()` 中声明了参数，面板展示脚本自带的佣金（`commission` / `commissionType`）与滑点（`slippage` ticks），要改这些值需改脚本本身（佣金不能同时在面板重复声明）。
4. **沙箱与实盘边界**：OpenScript 沙箱内不能访问网络或文件；回测通过不会自动下实盘单。要把策略投入实盘，必须在策略管理入口显式执行 deploy / start（部署/启动），并确认券商会话活跃、产品类型（默认 `MIS`）与下单数量设置正确。
5. **用 Agent 辅助写策略与复盘**：回到 OpenBitFun 会话（标准/极致/创造模式，`@` 点名 OpenAlgo MCP），让 Agent 读行情与账户数据辅助核对信号；OpenScript 本身在 OpenAlgo 的 Scripts 面板里编辑保存。
6. **风控底线**：
   - 新手接入 MCP 保持 `OPENALGO_MCP_READ_ONLY=1`；确需放开下单前先用极小额、明确标的测试。
   - 写请求超时若带 `retry_safe: false` 绝不自动重发，避免重复下单。
   - MCP 默认产品类型是 `MIS`，下单前向 Agent 说清楚交易所、合约、方向、数量与产品类型，并让 Agent 回报下单结果。
   - 升级/重释放前备份 `app\strategies\`；账户数据库 `app\db` 与 `app\.env` 会自动保留。

## Agent + MCP 示例对话

前提：OpenAlgo MiniApp 已启动并在跑（完成 `/setup` 后已重开过一次 MiniApp 触发自动同步），`openalgo` MCP 已连接，会话为非极简模式。

- 查行情与账户（只读）：
  > 我：`@OpenAlgo` 帮我查一下当前资金余额和今天的持仓盈亏，再拉一下 NIFTY 的现货最新价。
  >
  > Agent：调用 OpenAlgo 的行情/账户只读工具，汇总返回资金、持仓盈亏与现价（结果带 `data` 字段）。
- 核对风险后下小额单（需去掉只读 env 并启用写权限）：
  > 我：`@OpenAlgo` 我想买 1 手某标的，用 MIS 类型。先告诉我当前可用保证金够不够，不要急着下单。
  >
  > Agent：调用账户与保证金相关工具核算后回复可下/不可下及依据。
  >
  > 我：确认只在报价不高于 X 时下一笔，下完把订单号和状态报给我；如果超时先查订单列表，不要直接重发。
  >
  > Agent：按指令提交订单并查询确认订单状态（遇到 `retry_safe: false` 只查询核实、不盲目重试）。
- 让 Agent 辅助策略思路（策略脚本仍在 OpenAlgo 内落盘）：
  > 我：`@OpenAlgo` 结合最近的行情波动率，帮我审一下均线突破策略的参数逻辑和止损设置；我改完 OpenScript 后自己在图上回测，你不用替我下单。

风险提示：Agent 输出与指标/策略信号仅供研究与辅助决策，不构成投资建议；期货与期权交易风险极高，实盘下单前务必人工复核标的、方向、手数、产品类型与券商状态。

## 事实依据（原料文档与源码位置）

- OpenBitFun MCP 读取与字段：`services-integrations/src/mcp/config/service.rs`、`service_helpers.rs`、`cursor_format.rs`、`location.rs`、`mcp/server/mod.rs`、`mcp/config/import.rs`、`mcp/config/json_config.rs`；路径解析 `path_manager.rs`；外部改配置重载 `config/global.rs` 与 `config/service.rs`；JSON 保存与运行期对账 `assembly/core/src/service/mcp/config/json_config.rs`、`assembly/core/src/service/mcp/control.rs`。
- OpenBitFun 菜单、会话模式与多语：`docs/interactive-capabilities/capabilities/setting.tools.mcp.md`、`feature.ai-assistant.md`、`feature.miniapps.md`、`setting.application.general.md`、`src/nsh-ui/src/locales/zh-CN.ts`、`src/nsh-ui/src/settingsStore.ts`。
- OpenAlgo MCP 与 API key：`mcp/mcpserver.py`、`mcp/README.md`、`blueprints/apikey.py`、`blueprints/core.py`、`database/auth_db.py`、`utils/env_check.py`、`frontend/src/config/navigation.ts`、`docs/mcp-tool-reference.md`。
- OpenAlgo 指标、策略、回测与券商：`docs/custom-indicators.md`、`docs/openscript.md`、`frontend/src/components/trading/BacktestPanel.tsx`、`frontend/src/lib/trading/backtestInputs.ts`、`docs/broker-integration-guide.md`。
- 种子释放、端口与保留规则：`scripts/openalgo-payload.mjs`、`scripts/sync-upstream.mjs`、`scripts/openalgo-mcp-config.mjs`、`crates/wiring/seams.json`（`seed_openalgo_runtime`）、`crates/seams/edge/assets/openalgo/openalgo_start.py`；Windows 打包命名 `scripts/package-desktop-nsh-windows.mjs`。

## 许可证

本成品按 GNU Affero General Public License version 3 分发，全文见 `LICENSE`。

OpenBitFun 部分另按 MIT 授权，全文见 `LICENSE-MIT`，其版权声明随每一份副本保留。

两处上游的地址、分支与许可证归类见 `NOTICE`。
