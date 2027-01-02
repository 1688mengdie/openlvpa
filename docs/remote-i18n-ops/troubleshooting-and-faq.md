# 故障排查与常见问题 FAQ

本篇按「症状 → 底层原因 → 正确定位与处理」组织，覆盖 MCP、MiniApp 释放、后端启动、券商会话、指标数据、下单超时、进程残留、策略调度时区与远控访问。文中路径约定：

- `<用户配置根>`：默认 `%APPDATA%\openbitfun`（若设置了 `OPENBITFUN_USER_ROOT` 则为该变量值）
- `<MiniApp根>`：`<用户配置根>\data\miniapps\openalgo`

## 快速诊断清单

遇到任何异常，先按顺序核对这 6 项再动手改配置：

```
┌───────────────────────────────────────────────────────────────────────────┐
│  OpenLVPA 快速诊断清单                                                     │
├───────────────────────────────────────────────────────────────────────────┤
│  [ ] 1. 宿主桌面端是否在运行？OpenAlgo MiniApp 是从「空间」卡片打开的吗？     │
│  [ ] 2. <MiniApp根>\openalgo-runtime.json 存在吗？里面 port 是多少？         │
│  [ ] 3. MiniApp 后端在运行且 /health/status 通过吗（args 无需手写端口）？   │
│  [ ] 4. 会话模式是 Standard/Ultimate/Creative 还是 Minimal（极简不挂 MCP）？│
│  [ ] 5. 改完 MCP 配置后，在「设置 → MCP 服务器」点过启动/重连了吗？           │
│  [ ] 6. 券商会话是否过期/日切？日志 <MiniApp根>\logs\server.log 报了什么？   │
└───────────────────────────────────────────────────────────────────────────┘
```

## 故障速查总表

| # | 症状 | 首要根因方向 | 跳转 |
|:--|:--|:--|:--|
| 1 | Agent 会话里找不到 `openalgo` MCP 工具 / 工具数为 0 | 极简模式不挂 MCP，或后端未启动/端口未就绪/缺 Key、未点界面重连 | [FAQ-1](#faq-1) |
| 2 | MCP 只有 37 个工具，看不到 `place_order` 等 14 个工具 | 开了 `OPENALGO_MCP_READ_ONLY=1`，属正常保护 | [FAQ-2](#faq-2) |
| 3 | MCP 连上但某个工具集（如 `research`）缺失 | `OPENALGO_MCP_TOOLSETS` 裁剪或设错导致回退/空集 | [FAQ-3](#faq-3) |
| 4 | 直接改 `app.json` 后 MCP 仍连旧配置或进程没拉起 | 文件监听只重载配置不自动拉起新子进程，需界面重连 | [FAQ-4](#faq-4) |
| 5 | MiniApp 显示的还是旧版界面/旧词表 | `version`+`hash` 未变触发 Skip，或 `local_override` 保护 | [FAQ-5](#faq-5) |
| 6 | 打开了错误的 MiniApp 落点（版本混杂） | 共享用户根与自定义 `OPENBITFUN_USER_ROOT` 混用 | [FAQ-6](#faq-6) |
| 7 | OpenAlgo MiniApp 打不开、卡在启动错误页 | 托管 Python 启动失败、后端异常退出或健康检查未过 | [FAQ-7](#faq-7) |
| 8 | 动态端口占用/防火墙/安全软件拦截 | `free_port` 分配后绑定受限或安全软件拦截子进程 | [FAQ-8](#faq-8) |
| 9 | 掘金 `cngm` 登录失败或提示缺 Token | 本机 `gmterm-serv` 未启动/未登录，或 Token 过期与死桥 | [FAQ-9](#faq-9) |
| 10 | 天勤 `cntqsdk` 登录失败或模式不对 | 快期用户名密码错，或 `TqKq`/`TqAccount` 环境变量理解反了 | [FAQ-10](#faq-10) |
| 11 | 券商每天/隔段时间要重新登录 | 券商 Token 生命周期、日切规则或单会话互斥 | [FAQ-11](#faq-11) |
| 12 | 四象/乾坤指标不出线、显示「无主动买卖量数据」 | 缺真实 `oi`/`delta`，天勤历史估算未在线累积 | [FAQ-12](#faq-12) |
| 13 | 持仓量出现假 `P` 跳变，或需要读取本地 `aggTrades` 逐笔归档 | 跨所混接 OI，或误把 `aggTrades` 填进 `/api/v1/history` 的 `interval` 参数 | [FAQ-13](#faq-13) |
| 14 | 1m 本地库数据没更新 | 磁盘安全闸低于阈值暂停同步，或 cwd/目录写错 | [FAQ-14](#faq-14) |
| 15 | 下单超时返回 `retry_safe: false` | 写操作超时无幂等键，券商可能已收到单 | [FAQ-15](#faq-15) |
| 16 | 桌面或远控界面点了外链打不开 | 浏览器弹窗拦截或宿主 `openExternal` 权限受限 | [FAQ-16](#faq-16) |
| 17 | 退出后担心黑窗/孤儿进程残留 | 窗口未真正退出宿主，或需按精确路径辨认 MiniApp `python.exe` | [FAQ-17](#faq-17) |
| 18 | 策略定时到点不跑或差了 2.5 小时 | 调度硬编码 IST（`Asia/Kolkata`），比北京时间晚 2.5 小时 | [FAQ-18](#faq-18) |
| 19 | 升级重释放后自写策略脚本/OpenScript 不见了 | 受守卫保护的目录不会被重释放清理；优先排查手工误删、整目录重置或未命中守卫的自定义位置 | [FAQ-19](#faq-19) |
| 20 | 远控手机/浏览器打开报网络连接失败 | 误用旧 `127.0.0.1` 直连链接，未走 NSH 原生 `window.app` 桥 | [FAQ-20](#faq-20) |
| 21 | 文档/免责声明/AGPL 完整源码入口在哪 | 右下角常驻链接、仓库文档与 `DISCLAIMER.md` | [FAQ-21](#faq-21) |
| 22 | `desktop:dev` 关窗不退出或 Ctrl+C 退出码为 1 | 默认最小化到托盘，或强制中断 runner 的既定退出码 | [FAQ-22](#faq-22) |

---

## MCP 连接与工具权限

### FAQ-1：MCP 连不上、工具数为 0 或启动报错退出 {#faq-1}

**症状**：在 Agent 会话中 `@` 提及 MCP 找不到 `openalgo`，或工具列表里没有任何 `openalgo` 工具，MCP 卡片显示 `Failed` 或状态消息提示缺少端口 / API Key / 脚本路径。

**底层原因与逐项排查**：

1. **当前会话处于极简模式（Minimal）**：
   - 源码 `modes/minimal.rs` 中 `include_dynamic_mcp_tools() -> false`，默认工具只有 `Read, Edit, Write, ExecCommand, WriteStdin, ExecControl`，**极简模式设计上就不挂载动态 MCP 工具，也没有军团派发工具**。
   - **处理**：新建会话时把会话模式切换为 `Standard`（标准）、`Ultimate`（极致）或 `Creative`（创造），再测试 MCP。
2. **`args` 参数数量或层级写错（预置是 3 个元素）**：
   - 预置配置 `args` 为 **3 个元素**：`["<MiniApp根>/openalgo_start.py", "--mcp", "<MiniApp根>/app/mcp/mcpserver.py"]`。
   - 原生 `app/mcp/mcpserver.py` 是 **100% 上游原文、零补丁**：它要求 `sys.argv[1]` 是平台 API Key、`sys.argv[2]` 是后端 host URL，自身在 `len(sys.argv) < 3` 时会直接抛 `ValueError`，且**不读取 `API_KEY` 环境变量**。若绕过包装器直接 `mcpserver.py` 无参或只带 1 个参数启动，就会触发这个原生参数报错。
   - 正常预置启动的是包装器 `openalgo_start.py --mcp`：包装器函数 `run_mcp` 在子进程内读 `<MiniApp根>/openalgo-runtime.json` 的 `port` 并校验 `/health/status` 返回 `serviceId == "openalgo"`，设置当前进程 `os.environ["HOST_SERVER"]`（**只读消费 `.env`，绝不把 `HOST_SERVER` 写回 `app/.env`**），从本地数据库解密平台 API Key 后把 `sys.argv` 组装成 3 项（原生 `argv[1]` API Key、`argv[2]` 真实运行端口 base URL）同进程执行原生 `mcpserver.py`。
   - 不要往 `args` 里手填明文 API Key 或写死的 `http://127.0.0.1:<某固定端口>`，也不要只改 `mcpserver.py` 路径而漏掉 `--mcp`。
3. **`command` 路径不对**：`command` 必须指向 MiniApp 自带的托管 Python `<MiniApp根>\python\python.exe`，不要用系统 `python.exe`（系统 Python 没装 `tqsdk`、数据库与 OpenAlgo 运行依赖，会报 `ModuleNotFoundError`）。
4. **配置文件层级嵌套写错**：
   - 手工修改文件为 `<用户配置根>\config\app.json`（Windows 默认 `%APPDATA%\openbitfun\config\app.json`），外层键是 `"mcp_servers": { "mcpServers": { "openalgo": { ... } } }`。
   - 在 NSH 界面 **设置 → MCP 服务器 → JSON 视图** 里编辑，顶层只有 **`{"mcpServers": { ... }}`**（不带外层 `mcp_servers`）。两处结构混用会导致嵌套多一层或缺一层，MCP 服务无法识别。
5. **MCP 状态 `Failed`：查看 `statusMessage` 里的三条双语提示逐项处理**：
   包装器 `openalgo_start.py` `run_mcp` 在进入 `mcpserver.py` 之前若检查失败，会向 stderr 写一条中英双语提示并以退出码 `1` 结束进程，原生握手失败进入 `MCPServerStatus::Failed`（不会回退 `5000`，也不会用假 Key 伪造连接）。宿主 `src/crates/services/services-integrations/src/mcp/server/process.rs` 的 `stderr_tail` 会收集 stderr 尾部 2048 字节并在握手失败 EOF 收尾后拼入 `status_message`，前端通过 `statusMessage` 展示在原生详情弹窗。点击服务器名称区域或右侧「… → 详情」打开详情弹窗，按提示处理：

   | `statusMessage` 中出现的提示（英文对照） | 具体含义 | 处理方法 |
   |:--|:--|:--|
   | `OpenAlgo MCP 服务脚本不存在，请检查 MCP 配置路径。`（`MCP server script not found; check the MCP configuration path.`） | `args` 中第三个元素指向的 `mcpserver.py` 文件不存在（例如 MiniApp 尚未释放、路径写错或手动删了文件） | 确认已打开过一次 OpenAlgo MiniApp 完成释放；核对 `args` 中 `openalgo_start.py` 与 `app/mcp/mcpserver.py` 的绝对路径均存在后重连 |
   | `OpenAlgo 后端未在运行时记录端口上线，请先打开 OpenAlgo MiniApp 待后端启动后再重连 MCP。`（`OpenAlgo backend is offline on the runtime port; open the MiniApp and retry MCP connection.`） | `openalgo-runtime.json` 缺失、`port` 不在 `1..65535` 内，或该端口上 `/health/status` 未返回 HTTP `200`/`503` 且 JSON `serviceId == "openalgo"`（后端没启动、还在启动中或已停止；仅业务健康 `fail` 的 503 仍算在线） | 打开 OpenAlgo MiniApp 等后端自启完成、确认 `openalgo-runtime.json` 已写入合法 `port` 后，到 **设置 → MCP** 对 `openalgo` 点**重连** |
   | `未找到可用的 OpenAlgo 用户 API Key，请先完成 /setup 建号并在 /apikey 获取 API Key 后再重连 MCP。`（`OpenAlgo API Key unavailable; finish /setup and create an API key on /apikey, then reconnect MCP.`） | 数据库 `api_keys` 表还没有可用记录、密文为空，或 `.env` 的 `API_KEY_PEPPER`/`FERNET_SALT` 与建库时不一致导致解密失败 | 打开 MiniApp 在 `/setup` 创建管理员账户（上游建号时自动生成平台 API Key），登录后到 `/apikey` 查看确认 Key 存在；若是改动了 `.env` 密钥导致旧库解不开，见 [目录与备份](directories-and-backup.md)；随后点**重连** |

6. **端口顺延或换 Key 后旧会话连不上**：MCP 子进程的 `base_url` 与 Key 在进程启动时确定，运行中不会每次调用自动刷新。若后端重启导致端口顺延，或你在 `/apikey` 重新生成了 API Key，直接到 **设置 → MCP** 对 `openalgo` 点一次**重连**（`Failed` 状态自动重试有上限，点手动重连会拉起全新包装器进程读取最新 `port` 与 Key）。

**标准 MCP 配置参考模板（预置配置；界面 JSON 视图用，直接手改 `config/app.json` 时外面再包一层 `"mcp_servers": {...}`）**：

```json
{
  "mcpServers": {
    "openalgo": {
      "type": "stdio",
      "command": "<MiniApp根绝对路径>/python/python.exe",
      "args": [
        "<MiniApp根绝对路径>/openalgo_start.py",
        "--mcp",
        "<MiniApp根绝对路径>/app/mcp/mcpserver.py"
      ],
      "workingDirectory": "<MiniApp根绝对路径>/app",
      "env": {
        "OPENALGO_MCP_READ_ONLY": "1",
        "OPENALGO_MCP_TOOLSETS": "orders,account,marketdata,research,utility"
      },
      "enabled": true,
      "autoStart": true
    }
  }
}
```

### FAQ-2：MCP 只见 37 个工具，没有 `place_order`、`analyzer_toggle` 等 {#faq-2}

**症状**：MCP 能正常连上，`tools/list` 返回 **37** 个工具而不是源码里统计的 51 个。

**底层原因**：由用户或默认模板配置了 `"OPENALGO_MCP_READ_ONLY": "1"` 的正常保护结果。`mcpserver.py` 判断真值集合为 `{"1","true","yes","on"}`（不区分大小写），把 `write=True` 或 `destructive=True` 的 **14 个写工具**过滤掉，且这些工具**根本不注册进 `tools/list`**（不是调用时才报权限错误）：

- `orders` 工具集全部 11 个（含 `place_order`、`place_smart_order`、`place_basket_order`、`modify_order`、`cancel_order`、`cancel_all_orders`、`close_all_positions`、`analyzer_toggle` 等；注意 `analyzer_toggle` 因改动账户模式被归为写工具）；
- `utility` 工具集里的 3 个外发告警工具（`send_telegram_alert`、`send_slack_alert`、`send_discord_alert`）。

**处理**：

- 做研究、看盘与军团量价分析时，**建议保持只读开启**，可用工具是 `orders` 之外的 37 个只读工具（含 `account` 9 个、`marketdata` 17 个、`research` 9 个、`utility` 2 个）。
- 若确认需要在受控环境中让 Agent 用写工具：先在 Analyzer 模拟模式下验证，再到 MCP 配置 `env` 中移除 `OPENALGO_MCP_READ_ONLY`（或设为 `"0"`），保存后重连 MCP。实盘环境不建议对 Agent 关闭只读保护，配合 `semi_auto` 人工审批。

### FAQ-3：想按工具集裁剪工具，结果工具数变 0 或比预期少 {#faq-3}

**底层原因**：`OPENALGO_MCP_TOOLSETS` 是逗号分隔的 toolset 白名单，只接受以下 **5 个精确名字**（自动转小写、去空格）：

- `orders`（11 个，全写）
- `account`（9 个，全只读）
- `marketdata`（17 个，全只读）
- `utility`（5 个，其中 3 个写）
- `research`（9 个，全只读）

行为细节：

- 若解析后的有效集合为空（例如全是拼错的名字），代码**回退为全部 5 个 toolset**，同时把未知名字记入 `UNKNOWN_TOOLSETS`。
- 若有效集合非空，未列出的 toolset 里的工具**全部不注册**。
- 与只读叠加举例：`OPENALGO_MCP_TOOLSETS="orders"` 且 `OPENALGO_MCP_READ_ONLY="1"` 时，`orders` 11 个全是写工具被过滤光，**最终注册 0 个工具**。

**处理**：研究型军团推荐配置 `"OPENALGO_MCP_TOOLSETS": "marketdata,account,research,utility"`（若再开只读，`utility` 只留 2 个只读工具），或直接不设 `OPENALGO_MCP_TOOLSETS` 只用 `OPENALGO_MCP_READ_ONLY=1` 获得全部 37 个只读工具。

### FAQ-4：直接手改 `config/app.json` 后 MCP 还是旧参数 {#faq-4}

**底层原因**：宿主对 `app.json` 的文件监听会重新加载配置文本，但**不会自动拉起或替换新增/变更的 MCP stdio 子进程**。旧子进程仍在内存里用旧 `args` 跑，直到被显式 reconcile/重启。

**处理**：打开 NSH **设置 → MCP 服务器**，找到 `openalgo` 卡片点击 **停止 / 启动**（或 **重连 / 重启**）按钮；或者进入该页面的 **JSON 视图编辑器** 粘贴 `{"mcpServers": {...}}` 后点保存，由前端保存动作触发 MCP reconcile。修改后让 Agent 先调只读的 `get_openalgo_version` 或 `analyzer_status` 验证新连接真实可用。

## MiniApp 版本、释放与后端启动

### FAQ-5：升级安装后打开 MiniApp 显示的还是旧版界面 {#faq-5}

**底层原因（源码精确机制）**：

1. **`.builtin-manifest.json` 的 `version` + `hash` 命中 Skip**：内置播种器比较落点 `<MiniApp根>\.builtin-manifest.json` 里的 `version` 与 `hash` 和安装包内置资产是否完全一致，完全一致就 `Skip` 不重写。
2. **本地定制覆盖标记 `local_override`**：若你之前用创造模式或自定义工具改过内置 MiniApp 源文件并触发了 `local_override` 标记，`builtin.rs` 会返回 `PreservedLocalOverride` **按设计保留本地版本不覆盖**，只在详情里显示有新版本可更新。
3. **打开的不是同一个落点**：修改或查看的可能是 A 目录（例如开发模式或自定义 `OPENBITFUN_USER_ROOT` 启动的实例），而正式桌面端读的是共享目录 `%APPDATA%\openbitfun\data\miniapps\openalgo`。

**处理步骤（安全、不删共享根）**：

1. 先核实当前 MiniApp 的真实目录：查看正在运行的桌面进程环境或打开 `<MiniApp根>`（默认 `%APPDATA%\openbitfun\data\miniapps\openalgo`）查看 `.builtin-manifest.json` 与 `source\ui.js` 的修改时间。
2. 在 NSH 中打开「空间」→ 点 OpenAlgo 卡片菜单进入 **详情 / Manage**，查看版本信息及是否标记了本地修改（`local_override`）。
3. 若确认是自己不再需要的 `local_override` 本地改动，在详情页通过宿主提供的「恢复内置版本 / 重置为内置」类入口清除本地覆盖标记（或在备份后按 [目录与备份](directories-and-backup.md) 第 6.3 节仅重置 `data\miniapps\openalgo` 这一个目录，让新版安装包完整重释放）。
4. **禁止**为刷新界面而删除整个 `%APPDATA%\openbitfun` 用户配置根——那会连同你的 `agents\`、模型配置、`config\app.json` 均被一并删除。

### FAQ-6：不确定自己打开的 MiniApp 目录与版本落点 {#faq-6}

**定位方法**：OpenAlgo 是共享用户配置目录，任何宿主只要 `dataNamespace` 是 `openbitfun` 且没设 `OPENBITFUN_USER_ROOT`，都用同一个目录。若你在跑 `pnpm run desktop:dev -- --isolated-data` 或自己设了环境变量的开发实例，它的用户配置根在 checkout 内 `.openbitfun/desktop-dev/` 下（或你指定的目录）。

**核实命令（只读，不修改任何文件）**：

```powershell
# 查看默认共享落点的版本清单与运行端口
$MiniRoot = Join-Path $env:APPDATA 'openbitfun\data\miniapps\openalgo'
Get-Content (Join-Path $MiniRoot '.builtin-manifest.json') -Raw
Get-Content (Join-Path $MiniRoot 'openalgo-runtime.json') -Raw
Get-Item (Join-Path $MiniRoot 'source\ui.js') | Select-Object FullName, LastWriteTime, Length
```

对比界面中看到的版本/界面布局与 `ui.js` 最后修改时间是否吻合本次安装时间。

### FAQ-7：OpenAlgo MiniApp 打不开、提示启动失败或一直转圈 {#faq-7}

**底层原因**：壳层 `Host` 每 3 秒经 worker `http` 探活 `/health/status`（超时 4000ms），探活离线时每 5 秒节流调一次 `worker.js` 的 `ensureBackend`；`ensureBackend` 不阻塞等待后端就绪，发现未上线时按 8 秒冷却 `spawn`（`windowsHide: true`、`detached: true`、`unref`）拉起 `python/python.exe openalgo_start.py` 后立即返回 `{ ok: false, starting: true }`，冷启动完成后由 supervisor 写入 `status: "ready"` 使后续探活恢复 `ready`。若一直未就绪，通常说明 `openalgo_start.py` 返回非零退出码或后端进程起来后在 `/health/status` 身份探针通过前崩溃。

**正确定位步骤**：

1. **优先查看 MiniApp 自身日志（直接报错来源）**：
   - `<MiniApp根>\logs\server.log`：Flask-SocketIO 后端子进程的真实 stdout/stderr，Python 异常堆栈（缺模块、数据库损坏、密钥解密失败、端口绑定失败）都写在这里。
   - `<MiniApp根>\logs\supervisor.log`：后端 supervisor 进程的启动/拉起日志。
   - `<MiniApp根>\app\log\` 下 OpenAlgo 应用自身的日志文件（按日期/类型命名）。

   用 PowerShell 快速看最后 50 行（只读）：

   ```powershell
   $MiniRoot = Join-Path $env:APPDATA 'openbitfun\data\miniapps\openalgo'
   Get-Content (Join-Path $MiniRoot 'logs\server.log') -Tail 50
   Get-Content (Join-Path $MiniRoot 'logs\supervisor.log') -Tail 30
   ```

2. **检查后端子进程是否存活**：查看 `openalgo-runtime.json` 中的 `child_pid`、`supervisor_pid` 与 `port`，确认对应进程是否存在：

   ```powershell
   $rt = Get-Content (Join-Path $env:APPDATA 'openbitfun\data\miniapps\openalgo\openalgo-runtime.json') -Raw | ConvertFrom-Json
   Get-Process -Id $rt.child_pid, $rt.supervisor_pid -ErrorAction SilentlyContinue
   ```

3. **健康检查接口自测（在桌面本机 PowerShell 里跑，不是手机）**：用上面读到的 `$rt.port` 测试本机回环健康接口（预期返回包含 `"serviceId":"openalgo"` 的 JSON）：

   ```powershell
   Invoke-RestMethod "http://127.0.0.1:$($rt.port)/health/status" -TimeoutSec 5
   ```

4. **常见具体原因对应处理**：
   - `.env` 权限只读或被杀毒软件锁定导致首次写密钥失败：确保 MiniApp 目录可写（装在 `%LOCALAPPDATA%\Programs` 和用户配置目录下通常不会有权限问题，若手动改过 ACL 请恢复当前用户完全控制）。
   - 磁盘满或 `app/db` 损坏：查看 `server.log` 是否有 `database is malformed` 或磁盘写入失败，按 [目录与备份](directories-and-backup.md) 恢复备份。
   - 释放目录残缺（例如外部杀毒软件隔离了 `python\` 下某个 DLL 或 `python.exe`）：确认 `<MiniApp根>\python\python.exe` 与 `<MiniApp根>\app\app.py` 都存在；缺失时恢复隔离项后按 6.3 节只重置 `openalgo` MiniApp 目录触发完整重释放。

### FAQ-8：端口占用、防火墙或安全软件拦截后端 {#faq-8}

**底层原因**：OpenAlgo 后端通过 `socket.bind(("127.0.0.1", 0))` 向操作系统申请一个空闲端口，由 OS 直接分配可用端口号，因此**不存在固定 `18741` 被占导致顺延失败的问题**（后端也不监听 `0.0.0.0`，只默认绑 `127.0.0.1`）。但仍有两类真实干扰：

- 第三方「端口保护/ARP 防火墙/HIPS」类安全软件拦截未知签名的 `python.exe` 监听本地 socket 或拦截 WebSocket（默认 `WEBSOCKET_PORT` `8765`）；
- 安全软件实时扫描对 `python\Lib\site-packages` 大量文件首次读取限速，导致 60 秒启动超时。

**处理**：把 `<MiniApp根>\python\python.exe` 与 `<MiniApp根>\app` 加入安全软件的受信任/白名单目录；确认防火墙允许本机回环（127.0.0.1）通信，然后重新打开 MiniApp 触发 `openalgo_start.py` 重启。

### FAQ-9：掘金 `cngm` 登录失败、提示 Token 错误或连接被拒 {#faq-9}

**症状与底层原因**：

- 报错「请输入 GM Token（api_key）或启动并登录本机掘金终端后重试」：表示未在 Broker Configuration 填 `BROKER_API_KEY`（GM Token），且自动调 `local_token` 从本机掘金终端取 token 也未获取到——**通常为本机掘金终端 `gmterm-serv` 未启动或未登录**。
- 报错含 `connection refused`、`10061`、`serv_addr`、`bridge process exited`、`broken pipe`、`无法连接到终端服务`：说明掘金本地 RPC 终端服务地址不可达或桥接子进程曾经退出。

**处理步骤**：

1. 启动本机**掘金量化终端**并使用掘金账号登录（启动 OpenLVPA 不会自动启动掘金终端）。
2. 打开任务管理器或用 PowerShell 确认掘金终端服务进程存在（进程名常见为 `goldminer3.exe`、`gmterm-serv.exe`）：

   ```powershell
   Get-Process | Where-Object { $_.ProcessName -match 'goldminer|gmterm' } | Select-Object ProcessName, Id, StartTime
   ```

3. 掘金插件的 `gm_session.py` 已带**死桥复用修复**：检测到上述断连特征会重建桥接，不需要手工杀 Python；但前提仍是掘金终端本身在线。确认掘金终端登录后，回到 OpenAlgo `/broker` **重新发起一次 `cngm` 登录**。
4. 若仍失败，到掘金终端「系统设置 / 密钥管理」确认或复制 GM Token，在 OpenAlgo **Broker Configuration → `cngm`** 中显式填入 API Key 字段（`api_key`），`api_secret` 填 `account_id`（可选，留空默认处理）后保存再登录。
5. 检查历史 `oi` 与 `delta` 是否全为 `null` 时：确认掘金行情权限与交易所代码（`SHFE`/`DCE` 等）匹配，不要用掘金不支持的股票指数交易所代码查期货。

### FAQ-10：天勤 `cntqsdk` 登录失败或分不清模拟/实盘 {#faq-10}

**底层原因与处理**：

1. **账号密码含义**：`cntqsdk` 界面上的 API Key（`BROKER_API_KEY`）和 Secret（`BROKER_API_SECRET`）是**天勤（快期）账户的用户名和密码**（传给 `TqAuth`），不是期货公司资金账号密码。填反或拿期货资金账号填进去会导致 `TqAuth` 鉴权失败。
2. **`TqKq`（快期模拟）与 `TqAccount`（实盘）切换在 `app/.env`**：
   - `app\.env` 中 `TQ_BROKER_ID`、`TQ_ACCOUNT_ID`、`TQ_ACCOUNT_PASSWORD` **三个都非空**才进入 `TqAccount` 实盘模式；任一留空即回退 `TqKq()` 模拟模式。
   - 若实际模式与预期模拟/实盘不符，立即打开 `<MiniApp根>\app\.env` 检查这三行 `TQ_*` 值，修正后重启 OpenAlgo MiniApp 后端再登录。
   - 天勤账号密码独立登录，**不需要掘金终端运行**；不启动掘金终端不影响 `cntqsdk` 行情与持仓量链路。
3. **网络与时间同步**：天勤服务器对本地系统时间偏差敏感。若系统时间慢/快几分钟导致握手或行情异常，在 Windows「日期和时间设置」开启自动同步时间后再重试。

### FAQ-11：券商经常提示要重新登录，或切券商后行为异常 {#faq-11}

**底层原因**：

- **Token 生命周期与日切**：期货券商会话通常每日结算后（日切）或券商服务器维护后作废；掘金 GM Token 到期、天勤日切重连都会导致旧会话失效。OpenAlgo 自身的网页登录状态还没过期时，券商 Token 也可能已失效。
- **10 分钟登录窗口**：从 `/broker` 点「Login with ...」生成的一次性登录状态有效期只有 **10 分钟**，且只能用一次、要求同一浏览器来源。超时后再次访问或转发他人访问均会被拒绝（提示「This broker login was not started from OpenAlgo...」）。
- **单实例单活跃券商会话**：OpenAlgo 一个实例同一时间只连一个券商账户。在 `/broker` 切换券商时若有旧策略或 Agent 在后台持续调接口，切换中途失败会保留旧会话。

**处理**：到 `/broker` 重新发起登录；日切或收盘后先暂停 Python 策略/OpenScript 部署与 MCP 写操作，完成重新登录、确认 Dashboard 资金刷新后再恢复。

## 指标、OI 与 1m 数据

### FAQ-12：四象/乾坤指标不出线、空白或表格显示「无主动买卖量数据」 {#faq-12}

**底层原因（代码口径）**：四象和乾坤都严格遵循「缺真实数据不伪造、不补零」。它们的 `P`（OI 差分）与 `N`（`delta`）任何一方为 `null` 时，`JD = P + N` 和 `JK = P - N` 都不会计算（保持 `null`）。在 OpenAlgo 指标契约里 `null` 代表缺口（gap），图表不绘制连续线。

**逐项定位**：

1. **当前合约本身不支持 `oi`/`delta`**：股票现货、指数没有期货持仓量概念，部分指标选择器（如原生 Open Interest）对 cash/index 直接抑制 OI；四象/乾坤需要选期货合约或加密永续合约。
2. **天勤 `delta` 是实时盘口估算，不补更早历史**：
   - `delta_est.py` 只有当报价里同时有有效最新价 `ltp`、买一 `bid`、卖一 `ask` 且满足 `ask >= bid` 时，才按「成交价 ≥ 卖一记主动买、≤ 买一记主动卖」累积进 `cn_delta_est.db`。
   - 刚启动天勤会话时，**今天早盘更早的几小时如果后端不在线就没有快照记录**，那段历史的 `delta` 就是缺口。保持天勤会话在线累积（四象/乾坤每 30 秒刷新一次），看实时新形成的 K 线或较晚时段。
   - 确认估算库文件已在生成：`<MiniApp根>\app\db\history_1m\cn_delta_est.db`（若设了 `OPENALGO_1M_DIR` 则在对应目录）。
3. **掘金 `oi` 有但 `delta` 无**：掘金插件保证主连与普通合约历史带真实 `oi`，但某次历史响应若缺 `delta` 字段，四象/乾坤同样会因 `N === null` 显示缺口。此时先检查是否已登录 `cngm` 会话（未登录券商时数据源路由可能回退到 `cnhistory` 公共源，公共源历史未必有完整 `delta`）。
4. **打开方式检查**：确认指标添加在期货合约的 `/charts` 图表上，且网络面板/后端日志没有鉴权失败（`/api/v1/history` 需要有效会话或 `apikey`；在 MiniApp 内由前端 `apiClient` 显式携带 `useAuthStore.apiKey` 作为 `apikey`（`AuthSync`/`syncBrokerSession` 会从 `/auth/session-status` 同步），若用外部网页直连则必须自己传 `apikey`）。

**注意**：不得将 `null` 改成 `0` 以强制显示曲线——`0` 会被当成真实的零变动数值，违背量价持仓分析的真实语义（见 [四象与乾坤专篇](../strategy/sixiang-qiankun.md)）。

### FAQ-13：持仓量出现假 `P` 跳变，或找不到 `/api/v1/orderflow` 接口 {#faq-13}

**底层原因**：

- **假 `P` 跳变**：把不同交易所或不同合约的 OI 序列拼在一起做差分（例如 A 段用币安 OI、B 段切到 OKX 或本地空档补 0）会算出虚假的巨额增减仓 `P`。OpenLVPA 的 OI 历史与实时快照来自同一交易所同一接口体系：三家原生历史 OI 端点最小粒度均为 `5m`（无原生 `1m` OI 端点），查询 `1m` K 线时用**同所 `5m` OI 最近真实观测**在 30 分钟陈旧上界内步进对齐（不插值、不补零、不跨所，超界或早于首个观测处为 `null`），合并后非空 OI 回写本地 `feed_klines`（写库前过磁盘安全闸）。外部脚本拼接数据时须保证 `symbol`、合约月份与交易所来源一致。
- **`/api/v1/orderflow` 404**：OpenAlgo 不存在名为 `/api/v1/orderflow` 的原生路由。取 K 线与持仓量统一走原生 `POST /api/v1/history`（默认 `data_type` 为 K 线模式），取逐笔成交用同接口传 `data_type="aggTrades"` 或读本地 SQLite 归档函数 `get_agg_trades`/`query_agg_trades`，不要请求或新增私有旁路路由。
- **`interval` 传 `aggTrades` 报周期校验失败**：上游 `SUPPORTED_INTERVALS` 为原生 23 项（`1s`/`5s`/`10s`/`15s`/`30s`/`45s`/`1m`/`2m`/`3m`/`5m`/`10m`/`15m`/`20m`/`30m`/`1h`/`2h`/`3h`/`4h`/`D`/`W`/`M`/`Q`/`Y`），`HistorySchema` 与 `/api/v1/history` **不接受 `interval="aggTrades"` 周期**。查逐笔成交应传 `interval: "5m"`（任一合法 K 线周期，用于通过 schema 校验但不参与逐笔分桶）并加 `"data_type": "aggTrades"`。

**正确做法**：

- **查 K 线与 OI**：调用原生 **`POST /api/v1/history`**（MiniApp 页面内由 `window.app.call('http')` 桥转发），参数带 `symbol`、`exchange`、`interval`、`start_date`、`end_date`，`interval` 传 `"1m"`、`"5m"`、`"1h"`、`"D"` 等上述原生周期；缺真实 `oi` 时返回 `null` 而非补 `0`。
- **读逐笔 `aggTrades` 归档**：逐笔数据落本地 SQLite 库 `<1m数据目录>/crypto_1m.db` 的 `agg_trades(symbol, trade_id, ts, price, qty, is_buyer_maker)` 表（`<1m数据目录>` 默认 `<MiniApp根>/app/db/history_1m/`，设了 `OPENALGO_1M_DIR` 时以其为准）。HTTP 读取调 `POST /api/v1/history`，body 携带有效 `apikey`、必填的 `symbol` 与 `exchange`（`HistorySchema` 中 `exchange` 为 `required=True`）、`interval: "5m"`、`start_date`/`end_date` 与 `"data_type": "aggTrades"`（触发 `services/history_service.py` 逐笔分支调 `get_agg_trades` 按需归档并返回 JSON）。本地 Python 读取用 `broker.cnhistory.hist1m.read.get_agg_trades(symbol, start_ms, end_ms, root=None)`（先归档区间再读）或 `query_agg_trades(symbol, start_ms=None, end_ms=None, root=None, limit=None)`（仅读已归档）：`symbol` 传 Binance 原生格式如 `"BTCUSDT"`，`start_ms`/`end_ms` 传毫秒时间戳；返回 DataFrame 的 `timestamp` 为秒级、OHLC 同为该笔成交价、`volume` 为成交量 `qty`、`oi` 为 `None`、`side` 按 `is_buyer_maker` 推出 `buy`/`sell`，无记录时返回带完整列的空 DataFrame。归档由后台 `sync_1m` 在磁盘安全闸 `disk_ok`（默认至少保留 20 GiB，由 `OPENALGO_MIN_FREE_GB` 调整）内持续同步，数据不足时先保持后端在线让归档累积，不伪造更早逐笔。

### FAQ-14：本地 1m 历史库很久没新增 K 线 {#faq-14}

**底层原因与排查**：

1. **磁盘安全闸触发（最常见）**：同步器 `sync_1m.py` 每轮跑之前都检查 `disk_ok`——目标盘可用空间必须 ≥ `OPENALGO_MIN_FREE_GB`（默认 **20 GiB**）。低于阈值时日志会打警告 `1m sync paused: free disk ... below threshold` 并暂停写入以保护磁盘。查看 `<MiniApp根>\logs\server.log` 有无这行警告，清理磁盘或把 `OPENALGO_1M_DIR` 指向空间充足的大盘（改环境变量后需重启后端）。
2. **同步节奏理解偏差**：`sync_1m.start_background()` 是 daemon 循环线程——启动后 **sleep 5 秒**开始首轮，每轮结束后 **sleep 60 秒**再跑下一轮。它没有「延迟 120 秒」「每 30 分钟拉日 zip/月 zip」的机制，增量延迟约 1 分钟级。
3. **目录错误**：默认落点是 `<MiniApp根>\app\db\history_1m\` 下的 `crypto_1m.db` 和 `cn_futures_1m.db`，不是 `data\history_1m\`。若手动运行过下载脚本但没设 `--root` 对齐 `default_dir()`，可能下载到了别处。手动下载务必先 `cd` 到 `<MiniApp根>\app` 再运行 `<MiniApp根>\python\python.exe -m broker.cnhistory.hist1m.download`。

## 下单、外链与进程

### FAQ-15：MCP 下单超时返回 `retry_safe: false`（或 `verify_first: true`） {#faq-15}

**底层原因**：`mcpserver.py` 中写操作遇到 `httpx.TimeoutException` 或 OpenAlgo SDK 返回 `timeout_error` 时，`_fail`/`_write_result` 返回 `retry_safe=False, verify_first=True`。因为下单请求**没有客户端幂等键**，超时可能是「券商已成交但响应在路上丢了」，盲目重发会造成重复下单。（对比：只读操作超时 `retry_safe=True`；`connection_error` 表示连接未建立、请求未提交，可安全重试。）

**处理步骤（严格按顺序）**：

1. **绝不立刻重发同一个 `place_order` / `place_smart_order` / `place_basket_order`**。
2. 调用只读工具核查真实状态（这些只读工具在 `OPENALGO_MCP_READ_ONLY=1` 下也能用）：
   - `get_order_book`：查委托簿里是否已多出这笔委托、状态是 pending 还是 complete；
   - `get_trade_book`：查成交簿里是否已有对应成交记录；
   - `get_position_book`：查持仓数量是否已发生相应变化；
   - 若响应里给到了具体 `order_id` 且返回指引 `verify_with` 指定了 `get_order_status`，按指定工具传该 `order_id` 精确查单。
3. 核对完毕后，由用户本人决定是否需要补单、撤单（`cancel_order`）或平仓。若同时打开了 `semi_auto` 模式，实盘单会先进入 Action Center 等待审批，检查 Action Center 队列也可确认订单是否已发出。

### FAQ-16：界面上的官方论坛、GitHub 或「完整源码 (AGPL-3.0)」外链打不开 {#faq-16}

**底层原因与处理**：

- 外链代码统一调用 `window.app.system.openExternal(raw)`（原生桥 `bridge_builder.rs`），依赖宿主「允许打开外部链接」权限（`meta.json` 中 `permissions.host.open_external` 为 `true`）。
- **在远控（手机/远端浏览器）下**：若系统或浏览器拦截了未直接由用户点击手势触发的弹窗（例如外链藏在异步回调后），允许该站点的「弹出式窗口和重定向」后**手动再点一次链接**。
- **在桌面下**：检查系统默认浏览器是否已设置；Windows 默认浏览器异常时可先设置默认浏览器再试。
- 右下角「完整源码 (AGPL-3.0)」链接是固定在页面右下角的独立 DOM（不随内部路由切换消失）。若它临时没出现，刷新 MiniApp 界面即可重新挂载。

### FAQ-17：黑窗与退出后孤儿 `python.exe` 进程残留 {#faq-17}

**现行种子已有的防护（源码事实）**：

- **全程无黑窗**：`openalgo_start.py` 定义 `_CREATE_NO_WINDOW = subprocess.CREATE_NO_WINDOW`，启动后端和 supervisor 子进程均带该标志；宿主 `shell.exec` 的 `create_command` 本身也是原生无窗口创建。MCP stdio 子进程保持原生 `Stdio::piped()`，由原生 `spawn_stderr_drain` 持续排空 stderr（字节丢弃，前 32 块写 `debug!` 日志），防止 stderr 管道缓冲写满造成死锁；子进程窗口由宿主原生 `CREATE_NO_WINDOW` 保证不弹出。
- **按代唯一 Job Object 与 supervisor 双句柄等待**：每次 `launch()` 启动新后端时生成 `full_job_name = base_job_name + "." + secrets.token_hex(8)` 生成 `inst_token = secrets.token_hex(16)` 传给 `supervise(port, host_pid, job_full_name, inst_token)`（校验 `Local\OpenLVPA.OpenAlgo.` 前缀），后端子进程放进该**本代独占**命名 Job Object（设 `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`），**supervisor 自身不放进 Job**；`openalgo-runtime.json` 记录 `job_name`、`supervisor_pid`、`child_pid`。supervisor 用 `WaitForMultipleObjects` 只等待后端子进程句柄与 `OPENLVPA_HOST_PID` 对应的宿主进程句柄（**不绑定 JS worker 进程句柄**）；宿主退出或后端子进程退出唤醒 supervisor 进入 `finally`：先 `TerminateJobObject` 终止本代 Job 内整棵后端子进程树，再 `child.wait(timeout=5)`（失败兜底 kill），随后仅在 `openalgo-runtime.json` 的 `token` 等于本代 `inst_token` 时删除该文件，最后关闭句柄与日志文件。由于 Job 按代唯一且 `StartupMutex`（`base_job_name + ".StartupMutex"`）跨代共用，旧 supervisor 的 `finally TerminateJobObject` 绝不会误杀新代后端。若 supervisor 意外被强杀，Job 最后一个句柄关闭时内核仍按 `KILL_ON_JOB_CLOSE` 回收本代后端子进程。
- **worker RPC 非长阻塞与前端退避自愈**：worker 的 `ensureBackend` 不循环等待后端健康，发现未上线时按 8 秒冷却 `spawn`（`detached` + `windowsHide` + `stdio: ignore` + `unref`）拉起 `openalgo_start.py` 后立即返回 `{ ok: false, starting: true }`；`openalgo_start.py` 内 `StartupMutex` 与 `starting` 状态检查保证并发 spawn 不会重复拉起多个后端。`http`/`backendInfo` 在后端未就绪时立即返回 503（`OPENALGO_BACKEND_STARTING`）或抛错，不占满 worker 单次 RPC 预算。壳层 `Host` 每 3 秒经 worker `http` 探活 `/health/status`（超时 4000ms），HTTP 200 或 503 且响应体 JSON `serviceId === 'openalgo'` 即恢复 `ready`（不误调 `ensureBackend`；worker 后端未就绪返回的 503 `OPENALGO_BACKEND_STARTING` 无 `serviceId` 字段，不会误判为在线），否则进入非 ready 状态并每 5 秒节流调用一次 `ensureBackend`，因此后端崩溃或冷启动未完成时界面自动重拉恢复。
- **后端随宿主存续，不被 worker 池管理误杀**：宿主 `miniapp_worker_stop`（如 `close_view` 最后一个视图 detach 触发 `stop_instance`）只调 `pool.stop` → `JsWorker::kill` 终止 JS worker，**不会调用 `openalgo_stop.py`**。宿主 `JsWorkerPool`（容量 5，空闲 3 分钟 reaper 回收、LRU 淘汰、revision 替换）对池化 worker 的回收**不会连带停止后端**：后端是界面行情与交易托管策略、量化 Agent 经 MCP 共用的底座，关标签页、池空闲回收或 Agent 调 MCP 期间均不会被非预期中断。
- **手动停止链路与按代清理**：`worker.js` 不导出 `stopBackend` RPC（避免与前端自启探活状态冲突），需要手动停止后端时直接运行种子自带的 `openalgo_stop.py`（`<MiniApp根>/python/python.exe <MiniApp根>/openalgo_stop.py`）。若 MiniApp 标签页仍开着且探活发现后端离线，`Host` 的自动恢复探活会按前端自启定标在下次探活时重新拉起后端；需彻底停止后端时，请先关闭 OpenAlgo MiniApp 标签页（远控端也关闭对应页面），再运行 `openalgo_stop.py`。`openalgo_stop.py` 独立运行时先持 `base_job_name + ".StartupMutex"`（最多等 15 秒，超时返回退出码 1 不强杀），从 runtime 读 `job_name`（缺失回退 `base_job_name`）先 `TerminateJobObject` 终止本代 Job 内 child，再 `WaitForMultipleObjects`（`bWaitAll=False`，最多 8000ms，配合 `GetExitCodeProcess` 退出码 `259` 核查仍存活进程）让旧 supervisor 因 child 退出自然走 `finally` 清理退出，仅对仍未退出且镜像严格等于 `<MiniApp根>\python\python.exe` 的进程才 `TerminateProcess` 兜底并再等 2000ms，最后仅当 runtime 文件内容未变或已不存在才删除。`launch()` 持同一 `StartupMutex` 内以 `run_stop(25)`（传 `--under-mutex`）调 `openalgo_stop.py` 且 `timeout=25`、返回码为 0 才判成功；停止失败写 `OPENALGO_STOP_FAILED` 并返回退出码 1，绝不带着旧实例未停就 unlink runtime 强起新后端。两种路径都不会误杀 MCP `mcpserver.py` 或其它独立 Python 进程。
- **MCP 进程独立稳定**：OpenAlgo 启停脚本只处理自己 Job 与上述 PID，**从不无差别强杀 MCP 的 `mcpserver.py` 进程或其它 Python 进程**。MCP 的 stdio 生命周期由 NSH MCP 管理器管理。

**正确退出方式**：

- **退出宿主（正常关闭桌面主窗口或菜单退出）**会自动终止后端：supervisor 感知 `OPENLVPA_HOST_PID` 句柄信号进入 `finally` 执行 `TerminateJobObject` 回收本代 Job 内后端并清理 `openalgo-runtime.json`。仅关闭 OpenAlgo MiniApp 标签页或 worker 池回收只会停 JS worker，**后端继续存活**供交易托管与 MCP 使用；如需主动停后端并终止 MCP 访问，先关闭所有 OpenAlgo MiniApp 标签页，再手动运行 `openalgo_stop.py`（若标签页仍开着，前端 `Host` 探活会按自启定标重新拉起后端）。后端在宿主存续期间若异常退出，只要界面处于打开状态，`Host` 探活与 `ensureBackend` 会自动重拉恢复（界面关闭但后端崩溃时，下次打开界面会自动拉起）。

**若怀疑异常残留，先按命令行精确辨认，严禁无差别强杀**：

> **严禁执行** `taskkill /IM python.exe /F` 或 `Get-Process python | Stop-Process -Force`！本机可能同时跑着掘金桥接、其它 MiniApp 或你的 MCP `mcpserver.py`，无差别杀 Python 会误杀它们。

正确的做法是用 WMI/CIM 按**可执行路径或命令行精确匹配当前 `<MiniApp根>`** 来辨认（先只看不动，确认无误后再决定结束）：

```powershell
$PyDir = Join-Path $env:APPDATA 'openbitfun\data\miniapps\openalgo\python'
# 第一步：只列出 ExecutablePath 位于该 MiniApp 自带 python\ 目录下的 python.exe（不杀任何进程）
$procs = Get-CimInstance Win32_Process -Filter "Name = 'python.exe'" | Where-Object {
  $_.ExecutablePath -and $_.ExecutablePath.StartsWith($PyDir, [System.StringComparison]::OrdinalIgnoreCase)
}
$procs | Select-Object ProcessId, ParentProcessId, ExecutablePath, CommandLine | Format-List

# 第二步：只有确认上面列出的 PID 全部是该 MiniApp 的后端残留（例如已是孤儿、宿主早已退出）时，
# 核对 PID 列表后按明确 PID 结束（把下面数组换成你亲眼核对过的 PID）
# $confirmedPids = @(12345, 12346)
# foreach ($pidToStop in $confirmedPids) { Stop-Process -Id $pidToStop -Force }
```

上面的 `StartsWith` 精确匹配该 MiniApp 自带的 `python\` 目录（如 `C:\Users\Administrator\AppData\Roaming\openbitfun\data\miniapps\openalgo\python\python.exe`），不会命中其它软件或其它 MiniApp 的 Python。若需重启干净的 MCP 进程，优先在 **设置 → MCP 服务器** 点停止/启动卡片按钮。

## 策略、释放与远控

### FAQ-18：Python 策略定时时间到点不触发，或者比预期晚了/早了 2.5 小时 {#faq-18}

**底层原因（硬编码 IST）**：`blueprints/python_strategy.py` 源码写死 `IST = pytz.timezone("Asia/Kolkata")`，`BackgroundScheduler` 与 `CronTrigger` 全部使用该时区。OpenScript 的 24h `HH:MM` 调度（`openscript.md` 说明）同样按 IST 解释。**它既不是服务器本地时区，也不能通过参数改成北京时间。**

印度标准时间 IST 是 UTC+5:30，北京时间（UTC+8）比 IST 快 **2.5 小时**——例如在北京时间 09:00 操作时，若按北京时间填写 `09:00`，调度器会在 IST 09:00（即北京时间 **11:30**）才触发，整整晚了 2.5 小时。

**换算方法与实例**：**页面填写的 `schedule_start` / `schedule_stop` = 期望的北京时间 − 2 小时 30 分**。

| 期望北京时间（UTC+8） | 应填入页面的 IST 时间（`HH:MM`） | 场景示例 |
|:--|:--|:--|
| `09:00` | `06:30` | 国内期货日盘开盘前后启动策略 |
| `10:15` | `07:45` | 国内商品期货第一节休息（小节的跨段休市注意按交易所日历核对策略逻辑） |
| `21:00` | `18:30` | 国内期货夜盘开盘（21:00）前启动 |
| `23:00` | `20:30` | 部分品种夜盘收盘时段 |
| `09:30` | `07:00` | A 股连续竞价开始 |

**其它检查点**：

- 检查 `strategy_configs.json` 里的 `schedule_days`（如 `["mon","tue","wed","thu","fri"]`）是否包含今天，注意国内期货夜盘跨自然日零点归属问题（周五夜盘与周一凌晨在交易所交易日归属上和自然周几不同，调度器按自然星期的 IST 日期跑，重要夜盘建议核对日期并在脚本内用交易所交易日历判断，例如 `cnhistory`/合约元数据节假日判断工具 `check_holiday`/`get_holidays`）。
- 确认策略开关 `is_running` / `is_scheduled` 状态正确，运行日志看 `<MiniApp根>\app\log\strategies\` 下对应脚本日志。

### FAQ-19：升级或重释放后，自写的 Python 策略、OpenScript 或 `strategy_configs.json` 不见了 {#faq-19}

**底层原因（精确规则）**：内置释放函数 `seed_openalgo_runtime` 只调用 `openalgo_sync_tree` 做复制覆盖，同步前检查 `openalgo_user_path` 守卫，命中守卫的路径**跳过同步**；**没有旧版目录清理步骤，同步过程从不删除用户目录里多余的文件**。

所以：

- **会保留、不会被重释放覆盖**：`app/strategies/` 整个第一层目录子树（含 `scripts/` 自写 Python 脚本、`openscript/` 源码、`openscript_*.json` 调度配置、`indicators/` 里的自写 `.js` 指标——仅同步结束后同名 `sixiang.js`、`qiankun.js` 两个内置指标文件会被显式强制覆写）、任意层级 `strategy_configs.json` 与 `.env`，以及 `app/data/`、`app/db/`、`app/log/`、`app/logs/`、`app/keys/` 等守卫保护目录。
- **可能被同名文件覆盖（但仍不会被删除）**：未命中 `openalgo_user_path` 守卫且与新版源同名同相对路径的文件。

**处理与长期防护**：

1. 若确认文件是在 `app/strategies/scripts/`、`app/strategies/openscript/` 或 `strategy_configs.json` 原位置丢失，优先排查是否被手工误删、执行过第 6.3 节整目录重置（删除整个 MiniApp 落点再释放），或是否被放在了未命中守卫的自定义路径；有外部备份则从备份拷回原位（或在界面重新导入/保存编译）。
2. 重释放本身不会删除上述守卫保护目录中的策略与配置；仍建议把重要脚本与配置定期备份到 MiniApp 目录之外的项目仓库（如私有 git 仓库）或外部备份盘，以防误操作与磁盘故障。

### FAQ-20：远控手机或浏览器打开 MiniApp 提示网络连接失败 / 请求 `127.0.0.1` 失败 {#faq-20}

**底层原因**：正常内置 MiniApp 界面（当前 `ui.js` 内联的 React bundle）所有回环请求都会被 `entry.tsx` 拦截并走 `window.app.call('http', ...)`，**不会从手机浏览器直连 `127.0.0.1`**。若遇到手机浏览器直连 `127.0.0.1` 失败，只可能是以下三种情况之一：

1. **直接访问了旧的 URL**（如收藏夹里的 `http://127.0.0.1:18741/...` 或桌面端口 `http://192.168.x.x:.../charts`）：这绕过了 MiniApp `srcdoc` + `window.app` 桥。OpenAlgo 后端默认只绑 `127.0.0.1`，手机直接访问该 IP 无法连接。**必须从远控客户端里的 NSH「空间」→ OpenAlgo MiniApp 卡片进入**。
2. **加载的还是旧版残留的 HTML/JS 缓存**：浏览器缓存了旧版页面或旧 `compiled.html`。在手机浏览器强刷（清缓存）该远控 WebUI 页面，或在桌面关闭 MiniApp 后按 FAQ-5 确认新版已释放再试。
3. **远控连接本身断了或设备上下文选错**：桌面电脑休眠断网、宿主关闭，或者远控端当前选中的设备上下文不是运行 OpenAlgo 的那台桌面电脑。检查桌面端在线状态（「设置 → 设备与聊天应用」看该设备是否在线），确认远端打开的是桌面设备上的「空间」。

补充：外部券商 OAuth 登录按钮经 `system.openExternal` 打开后端 `/broker` 页，其回环地址边界（远控客户端本机 `127.0.0.1` 与宿主本机浏览器授权）与局域网 `HOST_SERVER` 配置前提见 [远控与多端访问](remote-access.md) 第 3.1 节。

补充：**WebSocket 行情或提醒在远控端延迟高**时，先检查桌面到券商行情源的网络与远控链路质量，不必也不能在手机上手工去连 `127.0.0.1:8765`——WebSocket 也是 `worker.js` 在桌面代为连接再推送的。

### FAQ-21：文档入口、免责声明入口与 AGPL 完整源码链接位置 {#faq-21}

**真实落点位置**：

- **OpenAlgo MiniApp 界面内**：
  - 右下角常驻「完整源码 (AGPL-3.0)」链接，点击经 `system.openExternal` 在浏览器打开 `https://github.com/1688mengdie/openlvpa`。该仓库即 OpenLVPA 公开对应源码仓（包含全部合成补丁源码、MiniApp 定制源码与构建脚本，履行 AGPL-3.0 提供对应源码的义务）。
  - 界面内官方论坛、OpenAlgo 上游 GitHub（`https://github.com/marketcalls/openalgo`）等外链保持上游原样，经 `system.openExternal` 打开。
- **安装包与释放目录内的许可文件**：
  - MiniApp `app\` 目录下随释放带有 `LICENSE-MIT`、`LICENSE-AGPL-3.0`、`NOTICE` 以及许可说明文件 `OPENALGO_LICENSE.txt`（明确主体 MIT、OpenAlgo 部分 `AGPL-3.0-only` 无自定义附加条款，以及上游与本仓库对应源码地址）。
- **仓库与 `.lvpa` 文档体系**：
  - 免责声明专篇：仓库根 [DISCLAIMER.md](../../DISCLAIMER.md)（中文正文附英文要点，说明不构成投资建议、期货/期权/加密衍生品杠杆可能损失全部本金、MCP 建议开只读、第三方接口风险与 AS IS 担保免责）。
  - 文档导航总入口：[docs/INDEX.md](../INDEX.md)；新手入门、AGENT 配置与策略指南、README 中均提供指向免责声明的入口。
  - 在仓库源码或 `.lvpa` 成品中查看文档时直接打开这些 `.md` 文件即可；MiniApp 界面内的「完整源码 (AGPL-3.0)」链接在桌面与远控中均可经原生桥打开仓库主页进而浏览文档。

### FAQ-22：`desktop:dev` 开发模式点关闭按钮不退出，或 Ctrl+C 退出码为 1 {#faq-22}

**底层原因（上游原生继承行为）**：Windows/Linux 主窗口点关闭按钮默认按 `app.close_button_behavior`（默认 `minimize_to_tray`，见 `config-contracts/src/types.rs:219-221,271-274`）最小化到系统托盘，并不退出宿主进程。而直接向 `desktop:dev` 终端按 Ctrl+C 属于强制中断 runner，上游 `scripts/desktop-nsh-dev.mjs` 中断分支按 `status ?? (signal ? 1 : 0)` 以退出码 `1` 结束——这是中断退出码而非构建失败（实测 0 孤儿进程、无黑窗残留）。

**正常退出方式**：走系统托盘图标右键退出或应用菜单退出（也可把 `app.close_button_behavior` 设为 `quit` 再关窗）；退出后子进程树由原生清理链回收。

## 常见问题与后续步骤

- 按上述步骤仍定位不到根因：先收集 `<MiniApp根>\logs\server.log` 末尾 100 行、MCP 连接报错摘要（**脱敏掉 API Key、Token 和密码后再发**），到 `https://github.com/1688mengdie/openlvpa/issues` 提 Issue（安全漏洞请按 [SECURITY.md](../../SECURITY.md) 走 GitHub 私密 Security Advisory，不要在公开 Issue 贴凭据）。
- 继续阅读：[目录与备份](directories-and-backup.md)（弄清重释放保留边界）、[OpenAlgo MCP 配置](../agent/openalgo-mcp.md)（核对完整参数与工具清单）。
