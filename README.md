# OpenLVPA

**量价时空双线多维交易系统。**

Lion Volume Price Action.

OpenLVPA 把 OpenBitFun 与 OpenAlgo Desktop 两套原版软件合成一件产物，加上中文化与 LVPA 自己的策略与呈显，成品只有一件。

上游源码不入本仓。它由同步步按声明的远端与分支在每次构建时取入，本仓只存组装、接缝与本地化。取用声明见 `NOTICE`。

## 一、冷启动展开与构建

冷启动机器只需预装 `git`。Rust（rustup/stable cargo）、uv、Node、pnpm 由前置展开链自动准备；Inno Setup（`ISCC.exe`）由出包命令在缺失时通过 `winget` 自动安装。

先跑前置展开一条命令，跑完冷启动六步中的前五步（种子展开、`openalgo` 依赖安装、构建 `openalgo` 原生运行时、合成 `openbitfun`、`openbitfun` 依赖安装与前端构建）：

```
pnpm run expand
```

跑完产出可直接构建与开发的成品目录 `.lvpa/`（仓根下，每次重新展开，不入远端；中间目录 `.work` 在展开结束时清理）。随后按需二选一跑第六步，两条分叉各自一条命令跑到终点、不合成一条：

```
pnpm run desktop:dev
```

全链路开发模式，改一处源码即生效。从成品启动开发模式，可正常退出。

```
pnpm run desktop:build
```

全链路出包模式，一次交出可安装的成品。Windows 安装包落在 `.lvpa/target/desktop-nsh/<Name>-Desktop-<version>-windows-<arch>.exe`（同名目录包在 `.lvpa/target/desktop-nsh/windows/<Name>/`）。

注意区分两个目录：

- `.lvpa/`：种子每次展开生成的成品源码与构建树，可脱离种子单独构建运行；重跑展开会重建它，不要把个人数据或长期修改留在 `.lvpa/` 里。
- 用户配置目录：`%APPDATA%\openbitfun`（若设了 `OPENBITFUN_USER_ROOT` 则取该根目录），是所有 NSH 版本共享的运行时数据目录。OpenAlgo MiniApp 释放根在其下的 `data/miniapps/openalgo/`：
  - 内置 Python：`python/python.exe`；后端源码：`app/`；MCP 脚本：`app/mcp/mcpserver.py`。
  - 运行时状态文件：`openalgo-runtime.json`（含本次后端真实端口 `port` 与代理端口 `proxy_port`）。
  - 环境配置与数据库：账号数据库稳定落点为 `data/openalgo.db`（即 `%APPDATA%\openbitfun\data\miniapps\openalgo\data\openalgo.db`），`.env` 配对镜像在 `data/.env`（在首次后端健康检查通过且密钥非占位后写入、此后每次健康启动刷新），并自动改写 `DATABASE_URL` 指向该库。

重释放保留规则：内置释放机制重新释放 OpenAlgo 时从旧 `app/` 保留 `.env`、`db` 与 `keys`，首次启动自动把旧 `app/db/openalgo.db` 迁移到 `data/openalgo.db`（不删原文件）并配对备份 `.env` 与库；`app/.env` 单独丢失时自动从 `data/.env` 恢复（账户、密码哈希、加密 API key 与数据库跨版本保留）。其余 `app/`（包括 `app/strategies/` 下的自写指标与脚本）与 `python/` 都会被新版替换，**升级或重新释放前请先备份 `app/strategies/` 下自己的文件**。只有删除整个 `data/miniapps/openalgo` 目录才会彻底重置账号。

## 二、OpenAlgo MiniApp 入口与三语切换

OpenAlgo 以内置 MiniApp 交付：后端由 MiniApp 自己启动与停止，不由 OpenBitFun 的 MCP 或外部服务链路代管；界面上没有额外的「启动/停止后端」悬浮控制窗，最小化与最大化使用 NSH 原生窗口按钮。

1. 打开入口：在 NSH 2.0.0 前端左侧「资源库 → 空间」（Library → Spaces）、或「首页 → 小应用」找到内置「OpenAlgo 算法交易」；也可按 `Ctrl+K` 搜「打开 Mini Apps」进入。
2. 点图标在独立标签页启动：MiniApp 自动拉起 OpenAlgo 后端和本地代理。代理默认首选 `http://127.0.0.1:18741`，若端口被占用自动顺延（18742…，最多尝试 20 个）；后端真实端口为动态空闲端口。本次实际端口写入释放根目录的 `openalgo-runtime.json`。
3. 停止 MiniApp：关闭 MiniApp 即停止其后端与代理。
4. 首次使用：进入 `/setup`（Create Account）创建管理员账户（密码至少 8 位，含大小写字母、数字和 `!@#$%^&*` 特殊字符），创建账户时系统自动生成 64 位十六进制 API key 加密入库。

语言切换走 OpenBitFun 原生多语机制与 MiniApp 词表（`locales.json` 含 `zh-CN`、`zh-TW`、`en-US` 三档）：

- 在 NSH 按 `Ctrl+,` 打开「设置 → 偏好设置 → 通用」（Settings → Preferences → General），在页面顶部语言选择器选择「简体中文」「English」或「繁體中文」。
- 立即生效，无需重启 NSH。

## 三、MCP 配置（纯用户配置）

### 1. 架构关系与模型前置

- `openbitfun`（NSH）提供 Agent 与会话链路；`openalgo` 通过本地 stdio MCP 服务（`app/mcp/mcpserver.py`）向 Agent 暴露量化工具，内部经 OpenAlgo Python SDK 请求正在运行的 OpenAlgo 后端。
- MCP 属**用户配置**，由用户按本节步骤配置；种子与展开链**不会**自动写该 MCP 配置，也不会自动往配置里填 key。
- 模型先在 NSH「设置 → 设备 → 模型」（`Ctrl+,` → Device → Models）配好并测试连通。
- 会话模式需选**标准、极致或创造**之一；**极简（Minimal）模式默认隐藏 MCP 工具**。在聊天框可用 `@` 点名 MCP 服务器或工具。

### 2. 工具类别与常用工具（共 51 个）

`mcpserver.py` 声明的 51 个工具按官方《MCP Tool Reference》分十类（实时 `tools/list` 与当前启用的工具集为准）：

- 订单管理（Order Management）：`place_order`、`place_smart_order`、`place_basket_order`、`place_split_order`、`place_options_order`、`place_options_multi_order`、`modify_order`、`cancel_order`、`cancel_all_orders`。
- 持仓与资金（Positions & Holdings）：`get_open_position`、`get_position_book`、`get_holdings`、`get_funds`（另有平仓类写工具 `close_all_positions`）。
- 订单跟踪（Order Tracking）：`get_order_status`、`get_order_book`、`get_trade_book`。
- 行情数据（Market Data）：`get_quote`、`get_multi_quotes`、`get_market_depth`、`get_historical_data`、`get_option_chain`。
- 合约与代码查询（Instrument Search & Symbols）：`search_instruments`、`get_symbol_info`、`get_option_symbol`、`get_option_greeks`、`get_synthetic_future`、`get_expiry_dates`、`get_available_intervals`、`get_instruments`、`get_index_symbols`。
- 保证金计算（Margin）：`calculate_margin`。
- 分析器（Analyzer）：`analyzer_status`、`analyzer_toggle`（切换模拟/实盘分析模式，属状态变更）。
- 交易日历（Market Calendar）：`get_holidays`、`check_holiday`、`get_timings`。
- 实用工具（Utilities）：`get_openalgo_version`、`validate_order_constants`、`send_telegram_alert`、`send_slack_alert`、`send_discord_alert`。
- 技术研究（Technical Research）：`calculate_indicator`、`get_trend_snapshot`、`get_momentum_snapshot`、`get_volatility_snapshot`、`get_support_resistance`、`detect_signals`、`screen_instruments`、`multi_timeframe_analysis`、`correlation_beta`。

约定：MCP 发起的订单默认策略标签为 `python mcp`（下单时可指定 `"strategy"` 改名）；产品类型默认 `MIS`（股票日内），期货隔夜常用 `NRML`，股票交割 `CNC`。交易所代码如 `NSE`、`NFO`、`MCX`、`NSE_INDEX` 等以合约实际所属为准；手数（lot size）由工具实时查询，勿写死。

### 3. 配置文件位置与完整 JSON

NSH 没有独立的用户级 `mcp.json`，读取的是用户配置文件：

- 路径：`%APPDATA%\openbitfun\config\app.json`（例如 Windows 下 `C:/Users/<用户名>/AppData/Roaming/openbitfun/config/app.json`）。
- 结构：顶层键 `mcp_servers` → `mcpServers` → `openalgo`（该顶层 `mcp_servers` 的值是 `{"mcpServers": {...}}` 对象形态）。
- 项目级配置键为 `project.mcp_servers`；同名 `id` 合并优先级为 `project > user > builtin`，同 `id` 整条覆盖而非字段深合并。
- 它与 NSH 界面「设置（`Ctrl+,`）→ 设备 → MCP 服务器」的 JSON 视图编辑的是同一处。

编辑 `config/app.json`（若还没有 `mcp_servers` 键，在顶层对象中新增；已有其他 MCP 条目时保留它们）：

```json
{
  "mcp_servers": {
    "mcpServers": {
      "openalgo": {
        "name": "OpenAlgo",
        "type": "local",
        "command": "<本机用户配置目录>/data/miniapps/openalgo/python/python.exe",
        "args": [
          "<本机用户配置目录>/data/miniapps/openalgo/app/mcp/mcpserver.py",
          "<你的API_KEY>",
          "http://127.0.0.1:18741"
        ],
        "enabled": true,
        "autoStart": true
      }
    }
  }
}
```

占位替换说明：

- `<本机用户配置目录>`：Windows 下即 `%APPDATA%/openbitfun` 展开后的真实绝对路径（如 `C:/Users/Administrator/AppData/Roaming/openbitfun`），统一用**正斜杠 `/`**，不要保留尖括号。
- `mcpserver.py` 在 stdio 模式下**强制要求两个位置参数**，缺一不可（缺参直接抛 `ValueError` 退出）：
  - `argv[1]` = `<你的API_KEY>`：先在 MiniApp 完成 `/setup`，再点右上角头像下拉菜单 **Profile → API Key**（路径 `/apikey`）复制 64 位明文 API key。数据库里存的是加密 key 与哈希，不能直接把库字段粘进去。stdio 模式不读 `.env`，也不支持 `${VAR}` 环境变量占位插值，必须填真实明文 key。
  - `argv[2]` = `http://127.0.0.1:18741`：若代理端口 18741 被占用顺延到了 18742 等，打开释放目录的 `openalgo-runtime.json`，把 host 端口改成其中实际的 `proxy_port`。
- `command` 使用 MiniApp 自带的 `python/python.exe`，不依赖系统 Python 环境。

也可以在 NSH 界面操作：`Ctrl+,` →「设备 → MCP 服务器」，可新建本地命令服务器填命令与三个参数，或切到 JSON 视图粘贴顶层为 `{"mcpServers": { ... }}` 的片段后保存。注意界面保存 JSON 会**整体替换** `mcp_servers` 值（保留其他条目时请把视图里已有的其他服务器一并保留在 JSON 中，不要删掉）。

### 4. 只读保护与工具集筛选

在 `openalgo` 条目里加 `env`（可选，与 `args` 同级）：

- 只读保护（推荐新手默认开启）：

```json
"env": { "OPENALGO_MCP_READ_ONLY": "1" }
```

开启后只暴露只读工具，写工具在启动时就不注册，模型无法自行关闭。确认需要 Agent 下单时删除该项（或改为 `"0"`）。

- 按工具集裁剪：

```json
"env": { "OPENALGO_MCP_TOOLSETS": "orders,account,marketdata" }
```

可选值域为 `orders`、`account`、`marketdata`、`research`、`utility`（逗号分隔，可任意组合）。两个 `env` 键可以同时设置。

### 5. 生效方式与安全提醒

- 外部直接改 `app.json` 后，NSH 的文件监听会重载并保留该配置；但实测**外部改文件不会自动拉起 MCP 子进程**。改完后请到「设置 → 设备 → MCP 服务器」找到 OpenAlgo 卡片点启动/重连（或在界面 JSON 视图里保存一次触发 reconcile），或者重启 NSH，卡片显示已连接后即可在会话中调用。已在运行中的 MCP 子进程会缓存启动时的 `args`（含 key 与端口），换了 key 或端口后记得重启该 MCP 连接。
- 调用工具前请确认 OpenAlgo MiniApp 已打开且后端正在运行（`openalgo-runtime.json` 存在、`http://127.0.0.1:<proxy_port>` 可访问）；否则握手虽可成功，业务工具调用会连不上后端。
- MCP 响应外层带 `_openalgo_mcp_security` 与 `data` 包装，结果正文在 `data` 里；工具声明了 `readOnlyHint` / `destructiveHint` 供客户端区分读写。
- 写操作若超时返回 `retry_safe: false`，表示订单可能已到达券商，**绝不可盲目重发**，先用 `get_order_book` / `get_order_status` 核实。

## 四、如何设置指标

OpenAlgo 提供三条互补路线：内置指标、自定义 JavaScript 指标、OpenScript 指标。

### 1. 内置指标

在 `/trading` 图表页右侧指标选择器（Indicator Picker）搜索内置研究指标并添加，如均线 `SMA`、`EMA`，震荡指标 `RSI`、`MACD`，通道指标布林带 `Bollinger Bands` 等；添加后在指标设置里调整周期、价格源与颜色参数。

### 2. 自定义 JavaScript 指标

1. 编写纯 `.js` 文件：默认导出函数，通过 `{ registerIndicator, sourceValues }` 调用 `registerIndicator({...})` 注册（字段含 `id`、`name`、`category`、`placement`（`onchart` 或独立面板）、`inputs`、`plots`、`calc` 等）。不使用 TypeScript 类型、JSX，**不要写 `import`**（原生 ES module 按文件加载，不经过打包器）。
2. 放到释放目录的指标文件夹：`%APPDATA%\openbitfun\data\miniapps\openalgo\app\strategies\indicators\`（对应后端相对路径 `strategies/indicators/`）。
3. 打开或回到 `/trading`，点开右侧指标选择器即可看到新指标（在 `Custom` 分类或按名称搜索），直接加载——**无需重启后端，也无需刷新页面**。
4. **权限与风险**：这类 `.js` 指标**不在沙箱中运行**，它在 OpenAlgo 页面源上带着你的登录会话执行，能调用 `/api/v1/`（包括读持仓、下单）并向外发数据。只放自己写的或逐行读过的可信代码，绝不随便放入陌生人给的脚本。若自定义指标的 `id` 与内置指标相同，会覆盖该内置指标。
5. **备份提醒**：`app/strategies/` 不在重释放保留清单内，升级或重跑展开前先备份该目录。

### 3. OpenScript 指标（Study）

1. 在 `/trading` 右侧栏点 **Scripts** → **New script**，类型选 **Study**，从模板开始改。
2. 按 `Ctrl+S` 保存并编译（保存即编译；若编译不过，编辑器下方控制台与行号槽会指出具体行与原因；源码无论如何都会落盘保存到 `strategies/openscript/<名称>.oscript`）。
3. 编译通过后点 **Add to chart**，叠加到当前图表上。OpenScript 研究指标也存于 `app/strategies/openscript/`，升级前同样记得备份。

## 五、策略与量化新手入门

### 第一步：券商接入与账户准备

1. 在 MiniApp 打开 `/setup` 完成管理员注册，然后在 `/broker` 或 `/broker/config` 选择券商，填入券商 API Key / API Secret 并保存，随后走页面引导完成券商登录与回调授权（回调地址 `REDIRECT_URL` 已在启动时按本次端口写好，到券商后台保持一致）。
2. OpenAlgo 是单管理员实例，同一时刻只有一个活跃券商会话；换券商或重登会替换会话。账户、密码与 API key 存在 `data/openalgo.db`，由 `.env` 中的 `API_KEY_PEPPER` 与 `FERNET_SALT` 保护，**不要手工改动这两个密钥**，否则会令库中加密数据无法解密。

### 第二步：行情、标的与期权链

- 打开 `/trading` 图表终端查看 K 线与深度；在指标选择器叠加指标。
- 做期权时先确认标的与交易所代码（如指数用 `NSE_INDEX`、个股期货用对应交易所），用 Option Chain（期权链）或 MCP 的 `get_option_chain`、`get_expiry_dates` 选到期日与行权价（ATM / ITM / OTM 偏移），用 `get_symbol_info` 确认实时 `lotsize` 后再换算手数与数量。

### 第三步：指标分析与信号验证

- 快速看盘叠加内置指标；想快速写自用指标且不希望给 JS 高权限，优先用 OpenScript **Study**；确需调用页面 `/api/v1/` 数据再用自定义 `.js` 指标。
- 也可用 MCP 的技术研究类工具（如 `calculate_indicator`、`get_trend_snapshot`、`get_support_resistance`）让 Agent 拉取计算结果辅助分析。

### 第四步：策略编写与回测

OpenScript 策略路线（推荐新手先做这条）：

1. `/trading` 右侧栏 **Scripts** → **New script** → 选 **Strategy**（策略模板）。
2. `Ctrl+S` 保存编译；编译报错先看控制台行号与提示修正。
3. 点 **Run on chart** 把策略跑在历史行情上：图上画出信号线与历史成交点，策略面板展示回测统计与成交明细。
4. 沙箱与实盘边界：OpenScript 沙箱内**没有网络请求和文件系统 API**，也不能随便触达浏览器内部；`Run on chart` 只是历史回测，**不会自动下实盘单**。要让策略真实运行，必须在策略部署/运行入口显式执行 **deploy** 与 **start**，实盘 Live 模式下才会真正报单，部署前务必人工复核交易逻辑与仓位。

Python 策略路线（适合复杂逻辑与定时调度）：

- 从右上角头像菜单打开 **Python Strategies**（路径 `/python`），或本地客户端直接用 OpenAlgo Python SDK（`openalgo` 包，`api(...)` 方法如 `placeorder`、`basketorder` 等）。
- 托管方式：点 **Add Strategy** 上传 `.py` 文件（上限 1 MB，也可复制页面内置 Example Strategy Template 修改），选交易所（决定节假日历与交易时段）并设置必填的调度时间（页面显示与调度均按 IST 印度标准时间），上传后在卡片上 **Start** 启动、**Stop** 停止，看日志确认进程持续存活（返回启动成功不等于脚本一直在跑）。脚本存于 `strategies/scripts/`，配置在 `strategies/strategy_configs.json`。

### 第五步：绩效解读与风控纪律

回测面板重点看三类指标：

- **Net Profit（净利润）**：策略在历史区间扣除回测设定成本后的累计净收益；单看净利润会掩盖波动与回撤，要结合收益率基数看。
- **Win Rate（胜率）**：盈利成交笔数占总平仓成交笔数的比例；高胜率不等于高收益（例如频繁小赚、偶尔大亏照样亏钱），要和盈亏比一起看。
- **Max Drawdown（最大回撤）**：净值从历史高点回落到随后低点的最大幅度，衡量你持仓过程中要承受的最大浮亏，回撤超过心理承受力的策略不宜实盘。

风控底线：

- 新手接入 MCP 建议先开 `OPENALGO_MCP_READ_ONLY: "1"`；OpenAlgo 自带的 Analyzer 模拟/沙盒模式可先跑模拟验证策略，确认逻辑与券商连接无误后再考虑极小额实盘。
- 单笔明确仓位上限与止损保护，避免一次性暴露过大风险；期权注意 `MIS`（日内）与 `NRML`（隔夜）的产品差异。
- 半自动（semi_auto）或人工确认模式下，订单状态未明时先查订单簿与持仓，绝不重复提交；任何超时带 `retry_safe: false` 的写调用先查单再决定下一步。

### NSH Agent + OpenAlgo MCP 辅助示例

前提：MiniApp 后端在跑、`openalgo` MCP 已填真 key 且已连接，会话为非极简模式（标准/极致/创造），可在输入框用 `@` 点名 OpenAlgo MCP。

1. 查行情与期权链（只读）：
   > `@OpenAlgo` 帮我拉一下 NIFTY 最新现货报价（`get_quote`），再查最近一个到期日的期权链（`get_option_chain`），列出 ATM 上下各 2 档的行权价与最新价，先只读不要下单。
2. 查账户资金与持仓（只读）：
   > `@OpenAlgo` 查一下我当前账户的可用资金（`get_funds`）、持仓簿（`get_position_book`）和今日委托单状态，汇总成中文表格；有超时或失败的项原样告诉我。
3. 起草 OpenScript 策略供人工复核（不让 Agent 下单）：
   > `@OpenAlgo` 结合 `calculate_indicator` 看一下 NIFTY 近期均线与波动情况，帮我起草一份 20/50 均线交叉带 ATR 止损的 OpenScript **Strategy** 源码；我自己粘贴到 `/trading` 的 Scripts 里 `Ctrl+S` 编译并用 Run on chart 回测复核，你全程不要调用任何下单工具。

风险提示：AI 输出、指标信号与历史回测结果仅供研究参考，**不构成投资建议**，回测表现不代表未来收益。期货、期权及杠杆交易风险极高，实盘下单与部署策略前务必人工复核标的、方向、手数、产品类型与券商连接状态。

### `cngm`（掘金 GM SDK 券商）

- 运行前提：本机已安装并启动掘金终端且登录账户在线（掘金服务默认监听 `127.0.0.1:7001`）；合成阶段将 `gm==3.0.185` 安装到 `app/gmdeps/`，并由独立 sidecar 子进程（OpenAlgo 自带 Python 3.12）隔离加载 C SDK 与纯 Python protobuf，不污染主进程环境。
- 登录方式：在 Select Broker（`/broker`）末尾选择 `CN GM (Goldminer)`（卡片 `data-testid="broker-card-cngm"`），填入掘金 **GM Token**；**Account ID** 交易与资金/持仓查询必填，纯行情可留空（后端按 `market-only` 处理）。已存库的旧密钥可直接点击 Login。
- 覆盖范围：A 股（`SH`/`SZ`）与国内期货（`SHFE`/`DCE`/`CZCE`/`CFFEX`/`INE`/`GFEX`）行情、历史 K 线（`1m`/`5m`/`15m`/`30m`/`1h`/`D`）、资金、持仓、下单/撤单与 WebSocket 推送；不支持原地改单，`modify_order` 如实返回不支持。
- 边界事实：掘金终端未启动、连接断开或 Token 无效时，登录如实返回 GM 真实错误（如无终端时 `GmError` 1001「无法连接到终端服务」），绝不伪造登录成功或假行情。

## 本地 1m 历史库与订单流 Delta 接口

- 落点：MiniApp 用户目录 `data/miniapps/openalgo/data/history_1m/` 下 `crypto_1m.db`（Binance UM 永续 1m，含真实 `taker_buy_volume`）与 `cn_futures_1m.db`（国内期货主力连续 1m）。该目录位于 `data/` 根下，跨 MiniApp 重释放保留。两库均为 SQLite WAL，表 `bars(symbol, exchange, ts, open, high, low, close, volume, taker_buy_volume, open_interest)`，主键 `(symbol, exchange, ts)`，`ts` 为 **UTC 毫秒**。
- 读取与聚合：`cnhistory` 的 `get_history` 对分钟周期（`1m`～`4h`）优先读本地 `history_1m`（1m 直读，其余按 UTC+8 桶边界聚合 OHLCV/OI），本地为空再回退原在线缓存链。聚合规则：`open` 首、`high` 最大、`low` 最小、`close` 尾、`volume`/`taker_buy_volume` 求和、`oi` 尾。
- Delta 口径：Binance 原始 1m 自带主动买成交量 `taker_buy_volume`，`buy_volume = taker_buy_volume`、`sell_volume = volume - buy_volume`、`delta = buy_volume - sell_volume = 2*buy - volume`，`cvd` 从返回窗口首根累加 `delta`。国内期货新浪免费 1m（`getFewMinLine?type=1`）只有最近约 1023 根滚动窗口且无主动买量，`taker_buy_volume` 存 NULL，`buy_volume/sell_volume/delta/cvd` 一律显式为 `null`（绝不估算伪造）；期货深历史与主动买量需在掘金终端登录并配置 GM Token 后由 `cngm` 补充。
- 接口：`GET /api/v1/orderflow`（代理默认 `http://127.0.0.1:18741` 转发后端）。参数 `symbol`（必填）、`exchange`（可选，默认自动匹配）、`interval`（`1m,5m,15m,30m,1h,4h,1d`）、`start`/`end`（支持 `YYYY-MM-DD`、ISO 时间、秒或毫秒时间戳，缺省最近 24 小时）。
  ```
  curl "http://127.0.0.1:18741/api/v1/orderflow?symbol=BTCUSDT&exchange=CRYPTO&interval=15m&start=2025-11-25&end=2025-11-26"
  ```
  Python 调用：
  ```python
  import requests
  r = requests.get("http://127.0.0.1:18741/api/v1/orderflow",
                   params={"symbol": "BTCUSDT", "exchange": "CRYPTO", "interval": "15m", "start": "2025-11-25"}, timeout=15).json()
  bars = r["bars"]
  ```
- 独立下载器 CLI（支持后台独立运行与断点续跑，已完成历史月份在 `meta` 表记 `done:<sym>:<YYYY-MM>` 直接跳过，当月与日 zip 增量补齐）：
  ```
  python -m broker.cnhistory.hist1m.download --root "<miniapp>/data/history_1m" --mode futures
  python -m broker.cnhistory.hist1m.download --root "<miniapp>/data/history_1m" --mode crypto --phase1 --log "<miniapp>/data/history_1m/download.log"
  python -m broker.cnhistory.hist1m.download --root "<miniapp>/data/history_1m" --mode all --all-history --max-symbols 50
  ```
  后端启动时自动包装 `socketio.run` 注册路由并拉起轻量后台 daemon：延迟 120 秒启动，每分钟（文件锁防重入）拉一轮国内主力期货 1m 新浪增量，每 30 分钟为库内已有加密标的补最近 3 天日 zip，不在后端内跑重型月 zip 全量。

## 许可证

### 许可证与源码合规

OpenLVPA 主体继承 OpenBitFun 的原许可（MIT，全文见 `LICENSE-MIT`，版权 `Copyright (c) 2026 CWing`）；其中与 OpenAlgo 相关的定制、MiniApp 改造与合成补丁部分遵循 GNU Affero General Public License v3.0 only（`AGPL-3.0-only`，全文见 `LICENSE-AGPL-3.0`）。

OpenLVPA 在机制上不修改 OpenAlgo 本体源码；所有针对 OpenAlgo 的合成补丁与 MiniApp 定制源码全部公开在 https://github.com/1688mengdie/openlvpa （及对应发布 tag/commit）中。任何获取本软件二进制或通过网络使用本定制功能的用户，均可从该公开仓库免费获取完整对应源代码（Corresponding Source，含全部补丁源码与构建脚本）。

所用 OpenAlgo 本体对应源码可从上游官方公开仓库 https://github.com/marketcalls/openalgo.git 获取，基线以本仓 `scripts/absorbed-sources.json` 声明的基线分支（`main`）最新 commit 为准（该文件声明 url 与 branch，未固定 commit 哈希）。上游版权与许可声明另见 `NOTICE`。

## 国内自定义券商（`cnhistory` / `cnquotes` / `cntqsdk`）

种子内置两个国内公开行情源券商与一个 TqSdk 期货柜台券商。在 OpenAlgo MiniApp 的 Select Broker 列表末尾选择对应券商即可登录，不改动原有 `.env` 的 `BROKER_API_KEY` 所属券商与 `REDIRECT_URL`。

### `cnhistory`（本地历史 K 线回测券商）

- 覆盖范围：A 股（`SH`/`SZ`/`BJ`）、指数、ETF 历史 K 线（日线/周线/月线取腾讯前复权，分钟线取东财，东财分钟不可用时回退腾讯分钟）；期货（`SHFE`/`DCE`/`CZCE`/`CFFEX`/`GFEX`）分钟与日线取新浪期货（主力连续代码如 `RB0`、`IF0`，具体合约代码自动转大写请求）。
- 支持周期：`1m`、`2m`、`3m`、`5m`、`10m`、`15m`、`20m`、`30m`、`1h`、`2h`、`D`、`W`、`M`（其中 `2m`/`3m`/`10m`/`20m`/`2h` 由本地基础 K 线聚合）。
- 本地缓存：SQLite 文件位于 MiniApp 运行目录下 `data/miniapps/openalgo/app/db/cnhistory_klines.db`（WAL 模式，`ranges` 表记录已拉区间；请求区间被本地覆盖时直接读库，不重复请求上游）。`app/db` 属持久保留目录，MiniApp 重释放后缓存不丢失。
- 覆盖判法：仅上游真实返回非空 K 线时按实际返回起点写入 `ranges` 覆盖区间；上游拉空或异常不记覆盖，请求区间内有本地缓存时直接返回本地行，断网可看已存历史。
- 自动预下载：后端启动后后台线程自动补齐主合约（若本地 `SH`/`SZ` 主合约缺失），并每天一次预下载约 250 只主流指数/股票/期货的日 K（近 12 个月）与常用分钟 K（5m/15m/30m/1h，股票免费分钟源单窗口约 320 根，实际回溯范围以落库为准），完成标记写 `app/db/.cnhistory_preload_YYYY-MM-DD`；落库仍在 `app/db/cnhistory_klines.db`。
- K 线页默认：前端默认交易所回退为 `SH`（下拉候选 `SH/SZ/SHFE/DCE/CZCE/CFFEX/INE/GFEX`），默认标的 `600519`（贵州茅台，`SH`，预下载池必含）。
- 代码格式：股票/指数/ETF 直接用 6 位数字（如 `600000`、`000001`、`510300`，上证指数 `000001` 用 `SH`、平安银行 `000001` 用 `SZ`）；期货用品种代码（如 `RB0`、`M0`）。
- 合约注册：执行 master contract 下载后，A 股全量（新浪公开列表 `hs_a`）、ETF（`etf_hq_fund`）、常用指数与各品种主力连续合约写入原生 `symtoken` 表，`validate_symbol_exchange` 与历史接口直接可用。
- 行情推送：自带 WebSocket 适配器（LTP / QUOTE / DEPTH），默认 2 秒轮询快照（环境变量 `CN_QUOTES_POLL_INTERVAL` 可调），不伪造逐笔成交。

### `cnquotes`（免费实时行情券商）

- 历史 K 线：直接复用 `cnhistory` 的抓取与本地 SQLite 缓存，看盘与回测共用同一份历史数据。
- 实时快照：A 股与 ETF 用腾讯 `qt.gtimg.cn`（支持单只与批量合并请求，五档盘口），期货用新浪 `hq.sinajs.cn`（商品期货四档盘口、第五档如实补 0；中金所按中金所子布局解析）。
- 免凭据登录：`api/auth_api.py` 的 `authenticate_broker` 返回固定公开会话 token（二元组）；种子启动脚本在 OpenAlgo 健康检查后用内嵌 Python 调用 `register_public_keys`，仅为 `cnhistory`、`cnquotes` 各自在原生加密表 `broker_keys` 中预存 `api_key='public'`（已存在则保留），绝不写全局 `.env` 的 `BROKER_API_KEY`。
- 会话保持：两者为免凭据公共行情源，长期会话不随日切过期（启动脚本仅在当前登录券商为 `cnhistory`/`cnquotes` 时豁免日切校验，不设全局 `DISABLE_SESSION_EXPIRY`，也不借用 `crypto` 类型）。

### `cntqsdk`（TqSdk 期货柜台交易券商）

- 会话日切：柜台会话按 OpenAlgo 原生日切语义处理，跨日需重新登录并重连 TqSdk。

- 覆盖范围：国内六大期货交易所 `SHFE`、`DCE`、`CZCE`、`CFFEX`、`GFEX`、`INE` 的期货合约（交易所代码由启动脚本以 `python -X utf8 -c` 引导在加载 `app.py` 前原地追加到 `VALID_EXCHANGES`，不修改 OpenAlgo 任何 `.py` 源码、不往内嵌 Python 写 `sitecustomize.py`）。合约代码用天勤本地格式（如 `rb2610`、`m2605`、`MA701` 或 `MA2601`、`IF2603`、`sc2701`），内部自动映射为 `SHFE.rb2610`、`CZCE.MA701` 等 TqSdk `交易所.合约` 代码。
- SDK 安装位置：种子合成阶段（`buildOpenAlgoRuntime`）用 `uv pip install --target <资源app>/tqdeps --no-deps` 只安装 `tqsdk`、`tqsdk_ctpse`、`tqsdk_sm`、`sgqlc`、`shinny_structlog` 五个包到 `app/tqdeps/`，复用 OpenAlgo 自带 `pandas`/`websockets`/`numpy` 等依赖、绝不改动内嵌 Python 的 `site-packages` 版本；`app/` 每次释放整树复制，`cntqsdk` 会话模块自动把 `app/tqdeps` 加入 `sys.path`。
- 快期认证凭据：在 OpenAlgo 的 Broker Configuration 中为 `CN TqSdk`（`cntqsdk`）保存 `api_key`（快期账户用户名）与 `api_secret`（快期账户密码）；也可由环境变量 `TQ_USERNAME`/`TQ_PASSWORD` 兜底。`cntqsdk` 不会预置 `public` 密钥；未填凭据或 TqSdk 连接/鉴权失败时 `authenticate_broker` 如实返回失败原因，绝不伪造登录成功。
- 交易账户模式（二选一）：在 `app/.env`（首次配置后镜像持久保留在运行目录 `data/.env`）配置 `TQ_BROKER_ID`、`TQ_ACCOUNT_ID`、`TQ_ACCOUNT_PASSWORD` 三个变量时，使用 `TqAccount` 直连期货公司实盘资金柜台；未配齐这三个变量时自动使用 `TqKq()` 快期远端模拟账户（真实快期模拟撮合服务器，可在快期客户端查看模拟账户，资金接口返回的 `account_mode` 会如实标明当前模式）。
- 行情与接口：历史 K 线（`get_kline_serial`）、实时单/多行情、五档盘口与 WebSocket 推送（`CntqsdkWebSocketAdapter`）全部来自 TqSdk 会话（需先完成该券商登录建立会话）；合约主数据通过新浪公开期货行情快照核验在交易的具体月份期货合约写入 `symtoken` 表（避免直接下载 384MB 的 TqSdk 全量合约文件）。
- 下单与改单：委托通过长驻 `TqApi` 会话 `insert_order` 真实发送至柜台，平仓按当前持仓自动选择 `CLOSE`/`CLOSETODAY`（无仓时 `OPEN`，也可显式传 `offset`）；中金所市价单用 `BEST`、郑商所与大商所市价单用 `limit_price=None`，上期所/能源中心市价若被柜台拒单会如实返回错单原因。`insert_order` 后等待报入确认（`is_online`/`is_error`），错单与超时均返回真实错误而不假报成功。TqSdk 不支持原地改单，`modify_order` 先真实下新单再撤原单并如实返回两步结果；`cancel_all_orders`、`close_all_positions`、订单簿/持仓簿/成交簿与资金查询均走真实 `TqApi` 接口。
- 风险提示：`cntqsdk` 是真实交易接口，接入实盘资金账户后会向期货柜台发送真实委托。请务必先在 `TqKq` 快期模拟模式下小单验证合约代码、开平方向与价格类型，确认无误后再配置实盘柜台参数；真实下单成交结果取决于柜台回报，代码不预填任何模拟成交。

