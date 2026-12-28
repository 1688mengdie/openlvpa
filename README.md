# OpenLVPA

**量价时空双线多维交易系统。**

Lion Volume Price Action.

OpenLVPA 把 OpenBitFun 与 OpenAlgo Desktop 两套原版软件合成一件产物，加上中文化与 LVPA 自己的策略与呈显，成品只有一件。

上游源码不入本仓。它由同步步按声明的远端与分支在每次构建时取入，本仓只存组装、接缝与本地化。取用声明见 `NOTICE`。

## 冷启动展开与两条命令

冷启动机器上只需预装 `git`，Rust（rustup/stable cargo）、uv、Node、pnpm 由前置展开链自动准备，Inno Setup（`ISCC.exe`）由 `desktop:build` 在缺失时用 `winget` 自动安装。成品落在仓根 `.lvpa/`，中间目录 `.work` 在展开结束时清理。

先跑前置展开一条命令，跑完冷启动六步中的前五步（种子展开、OpenAlgo 依赖安装、构建 OpenAlgo 原生运行时、合成 OpenBitFun、OpenBitFun 依赖安装与前端构建）以及 OpenAlgo MCP 用户配置预置，产出可直接构建与开发的 `.lvpa/`：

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
- 重展开或升级重新释放时，只保留 `app\.env` 与 `app\db`（因此账户与 API key 数据库跨释放保留），其余 `app\` 会被新版替换，包括 `app\strategies\`。自写的指标和脚本升级前务必先备份。

打开 MiniApp 的方式：

1. 左侧导航栏「资源库 → 空间」（Library → Spaces），或「首页 → 小应用」，或按 `Ctrl+K` 搜「打开 Mini Apps」。
2. 点 OpenAlgo 图标，在独立标签页启动，MiniApp 自动拉起后端与本地代理（首选代理端口 `http://127.0.0.1:18741`，若被占用自动顺延 18742…，后端真实端口为动态空闲端口，均写入运行时 `openalgo-runtime.json`）。
3. 首次使用进入 `/setup` 创建管理员账户，系统同时自动生成 API key 入库；随后在券商配置入口 `/broker` / `/broker/config` 配置券商 API 密钥并完成对应券商 OAuth 回调授权。同一时刻只有一个活跃券商会话。

语言切换走 OpenBitFun 原生多语机制与 MiniApp 自带词表，不自建翻译层：

- 在 OpenBitFun 按 `Ctrl+,` 打开设置 →「偏好设置 → 通用」（Settings → Preferences → General），在页面顶部语言选择器选「简体中文」（`zh-CN`）、「繁體中文」（`zh-TW`）或「English」（`en-US`），立即生效，无需重启。
- OpenAlgo MiniApp 的界面文案经原生 `window.app.t` 桥读取词表 `locales.json`（含 `zh-CN`、`zh-TW`、`en-US`），随宿主语言切换重渲染；若验收前换过版本，先删除用户配置目录下旧的 `data\miniapps\openalgo`（只删这一项，不动其他配置）再启动，确保释放的是新版词表。

## OpenAlgo MCP 配置与验证

### 架构与连接方式

OpenBitFun 提供 Agent 与会话链路，OpenAlgo 通过 MCP 向 Agent 暴露行情、账户、订单与研究工具（官方工具参考列明共 51 个工具）。接入使用 **本地 stdio** 方式：OpenBitFun 拉起 `mcpserver.py` 子进程，进程内部通过 OpenAlgo Python SDK 请求正在运行的 OpenAlgo 后端。

不走内置 `/mcp` HTTP 端点：该端点默认关闭（需同时设 `MCP_HTTP_ENABLED=True` 和 HTTPS `MCP_PUBLIC_URL`），且鉴权使用 OAuth JWT 而非 API key，不能拿 `X-API-KEY` 当 Bearer token。

### 用户配置文件与 `mcpServers` 结构

OpenBitFun 没有独立的用户级 `mcp.json`。原生读取的是用户配置文件：

- 路径：`%APPDATA%\openbitfun\config\app.json`（优先受 `OPENBITFUN_USER_ROOT` / `OPENBITFUN_E2E_USER_ROOT` 影响），顶层键 `"mcp_servers"` → `"mcpServers"`。
- 项目级配置键为 `"project.mcp_servers"`；同名 `id` 合并优先级为 `project > user > builtin`，同 id 整条覆盖而非字段深合并。

`pnpm run expand` 会自动把下面这条**停用的本地 stdio 模板**幂等合并进 `config/app.json`（用正斜杠绝对路径）：

```json
{
  "mcp_servers": {
    "mcpServers": {
      "openalgo": {
        "name": "OpenAlgo",
        "type": "local",
        "command": "<用户配置目录>/data/miniapps/openalgo/python/python.exe",
        "args": ["<用户配置目录>/data/miniapps/openalgo/app/mcp/mcpserver.py"],
        "enabled": false,
        "autoStart": false
      }
    }
  }
}
```

种子合并规则：保留 `app.json` 所有其他顶层键和其他 MCP 条目；若已有用户自定义的 `openalgo` 条目则原样保留不覆盖；JSON 损坏时中止不覆盖原文件；以临时文件原子重命名写入。`type: "local"` 在原生解析器（`cursor_format.rs`）中默认对应 `stdio` 传输。

### API key 与 host：为什么必须填真值

源码事实（`mcp/mcpserver.py:30-50`）：

- stdio 启动强制要求 `sys.argv[1]`（API key）与 `sys.argv[2]`（host），缺参直接抛 `ValueError` 退出。
- stdio **不读 `.env`，也不读 `OPENALGO_API_KEY` 环境变量**；OpenBitFun 的 MCP 解析与进程拉起代码也不支持 `${VAR}` 占位插值。
- API key 在数据库 `db/openalgo.db` 的 `api_keys` 表中**加密存储**（`api_key_encrypted` + 校验哈希 `api_key_hash`，`database/auth_db.py`），不是明文；展开阶段用户甚至尚未 `/setup`，key 尚不存在。因此种子不写假 key，也不写猜测的明文读取逻辑，而是落 `enabled: false` 的真实条目模板，由用户在拿到真 key 后补齐。

### 填入真实 key 并启用

1. 先打开 OpenAlgo MiniApp，确认后端已启动（MCP 调用要连后端），并完成 `/setup`。
2. 浏览器或 MiniApp 内访问 `/apikey`（右上角头像菜单 Profile → API Key）复制明文 API key。
3. 在 OpenBitFun 按 `Ctrl+,` →「设置 → 设备 → MCP 服务器」（Settings → Device → MCP servers），切到 JSON 视图（顶层为 `{"mcpServers": {...}}`），编辑 `openalgo` 条目并保存：

```json
{
  "mcpServers": {
    "openalgo": {
      "name": "OpenAlgo",
      "type": "local",
      "command": "C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo/python/python.exe",
      "args": [
        "C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo/app/mcp/mcpserver.py",
        "粘贴/apikey返回的64位十六进制key",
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

- 若你的 MiniApp 代理首选端口 18741 被占用顺延到了 18742 等，可打开用户配置目录运行时状态文件 `openalgo-runtime.json` 查看本次实际 `proxy_port` 填入 host（代理会原样转发 `X-API-KEY` 到后端）。也可填后端动态端口，但代理固定入口更稳，注意顺延占用时核对实际端口。
- `OPENALGO_MCP_READ_ONLY: "1"` 表示只读模式，Agent 不能下单且模型无法自行关闭；新手建议保持，确认需要让 Agent 下单时再删除该 `env` 项（另可用 `OPENALGO_MCP_TOOLSETS` 限定工具集子集，如 `orders,account,marketdata`）。MCP 默认策略标签为 `python mcp`，产品类型默认 `MIS`。
- 原生界面保存 JSON 使用 `save_json_config_and_reconcile`：会保留视图里其他服务器条目及条目内未知字段，但会把 `app.json` 的 `mcp_servers` 值整体替换为 JSON 视图内容（`replace_user_json_config`），因此保存时勿删视图里已有的其他服务器条目。外部直接改 `app.json` 也会被配置目录文件监听重载；改完到「设备 → MCP 服务器」看 `openalgo` 卡片状态为已连接，必要时点该服务器的重启按钮或重开会话。

### 验证 MCP 已接入会话

1. 前置：「设置 → 设备 → 模型」已配好模型并点「测试」连通；「设置 → 设备 → MCP 服务器」里 OpenAlgo 卡片显示已连接；OpenAlgo MiniApp 后端在运行。
2. `Ctrl+N` 新建会话，会话模式选**标准、极致或创造**之一——**极简（Minimal）模式默认隐藏 MCP 工具**，不要用极简模式验 MCP。
3. 在聊天输入框输入 `@` 点名 OpenAlgo MCP 服务器或具体工具（若开了「设置 → 设备 → 执行 → 按需加载工具」也可以自然语言描述需求让工具按需加载）。
4. 先用只读问题验证，例如「查询当前账户持仓和资金」。MCP 响应外层带 `_openalgo_mcp_security` 与 `data` 包装；若写操作超时返回 `retry_safe: false`，**不可盲目重试下单**，先到订单页核实状态。

## 指标设置

### 自定义图表指标（JavaScript）

1. 编写纯 `.js` 文件（不使用 TypeScript、JSX 或 `import`），放入指标目录 `strategies/indicators/`。
2. 在释放后的 OpenAlgo MiniApp 运行时里，该目录对应：
   `%APPDATA%\openbitfun\data\miniapps\openalgo\app\strategies\indicators\`
3. 打开 MiniApp 内 `/trading` 图表页面，点右侧指标选择器（indicator picker）即可看到新指标并加载，无需重启后端或刷新页面。
4. **重释放注意**：`app\strategies\` 不在释放保留清单（仅 `app\.env` 与 `app\db` 保留）内，重跑 `expand` 或升级释放前，先备份 `app\strategies\` 下自己的指标与脚本文件，升级后再放回去。
5. **安全提示**：指标 JS 非沙箱运行，拥有当前登录会话权限，可以调用 `/api/v1/`（含下单接口）。只放自己写的或可信来源的指标代码。

### 用 OpenScript 写研究指标（Study）

在 `/trading` 右侧栏 **Scripts** → **New script** 选 **Study**，写完按 `Ctrl+S` 保存编译（产物存到 `strategies/openscript/<名称>.oscript.program.json`），点 **Add to chart** 叠加到图表上。OpenScript 在沙箱里运行，无网络与文件 API，比外部 JS 指标更隔离；同样记得备份 `app\strategies\`。

## 策略全链路、回测与绩效风控

1. **建策略脚本**：`/trading` 右侧栏 **Scripts** → **New script**，类型选 **Strategy**（策略）。
2. **保存编译**：`Ctrl+S` 保存即编译，编译产物写入 `strategies/openscript/<名称>.oscript.program.json`。编译报错先看编辑器报错位置改语法与参数。
3. **图上回测**：点 **Run on chart** 把策略跑在历史行情上并把成交画到图上；在策略面板的绩效与统计区看收益、回撤、成交明细与交易成本（含单边/双边成本口径）等指标，迭代参数后再跑。
4. **沙箱与实盘边界**：OpenScript 沙箱内不能访问网络或文件；回测通过不会自动下实盘单。要把策略投入实盘，必须在策略管理入口显式执行 deploy / start（部署/启动），并确认券商会话活跃、产品类型（默认 `MIS`）与下单数量设置正确。
5. **用 Agent 辅助写策略与复盘**：回到 OpenBitFun 会话（标准/极致/创造模式，`@` 点名 OpenAlgo MCP），让 Agent 读行情与账户数据辅助核对信号；OpenScript 本身在 OpenAlgo 的 Scripts 面板里编辑保存。
6. **风控底线**：
   - 新手接入 MCP 保持 `OPENALGO_MCP_READ_ONLY=1`；确需放开下单前先用极小额、明确标的测试。
   - 写请求超时若带 `retry_safe: false` 绝不自动重发，避免重复下单。
   - MCP 默认产品类型是 `MIS`，下单前向 Agent 说清楚交易所、合约、方向、数量与产品类型，并让 Agent 回报下单结果。
   - 升级/重释放前备份 `app\strategies\`；账户数据库 `app\db` 与 `app\.env` 会自动保留。

## Agent + MCP 示例对话

前提：OpenAlgo MiniApp 已启动并在跑，`openalgo` MCP 已填真 key 且已连接，会话为非极简模式。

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

- OpenBitFun MCP 读取与字段：`services-integrations/src/mcp/config/service.rs`、`cursor_format.rs`、`json_config.rs`、`mcp/server/process.rs`；路径解析 `path_manager.rs`；外部改配置重载 `config/global.rs`；JSON 保存与合并 `mcp/config/control.rs`。
- OpenBitFun 菜单、会话模式与多语：`docs/interactive-capabilities/capabilities/setting.tools.mcp.md`、`setting.ai.models.md`、`setting.application.general.md`、`feature.ai-assistant.md`、`feature.miniapps.md`、`docs/architecture/i18n.md`。
- OpenAlgo MCP 与 API key：`mcp/mcpserver.py`、`mcp/README.md`、`blueprints/mcp_http.py`、`blueprints/apikey.py`、`database/auth_db.py`、`docs/mcp-tool-reference.md`。
- OpenAlgo 指标、策略与券商：`docs/custom-indicators.md`、`docs/openscript.md`、`docs/broker-integration-guide.md`。
- 种子释放、端口与保留规则：`scripts/openalgo-payload.mjs`、`scripts/sync-upstream.mjs`、`scripts/run-chain.mjs`、`crates/wiring/seams.json`、`crates/seams/edge/assets/openalgo/openalgo_start.py`。

## 许可证

本成品按 GNU Affero General Public License version 3 分发，全文见 `LICENSE`。

OpenBitFun 部分另按 MIT 授权，全文见 `LICENSE-MIT`，其版权声明随每一份副本保留。

两处上游的地址、分支与许可证归类见 `NOTICE`。
