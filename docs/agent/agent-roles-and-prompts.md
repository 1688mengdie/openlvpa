# Agent 提示词与角色文件配置

NSH 支持用 Markdown 文件（YAML frontmatter + 正文提示词）自定义 Mode 与 Subagent。本指南说明文件位置、真实解析字段与发现机制，并提供 4 个可直接复制的 OpenLVPA 量化军团角色模板。

## 1. 放置目录与优先级

以下目录均由源码 `path_manager.rs` 与 `custom_agent.rs` 确定：

| 级别 | 目录 | 允许 `kind` | 说明 |
|:--|:--|:--|:--|
| 用户级 | `<user_config_root>/agents`（默认 `%APPDATA%\openbitfun\agents`，若设 `OPENBITFUN_USER_ROOT` 则随其变化，`path_manager.rs:97–102, 208–210`） | `mode`、`subagent` | 对所有工作区可见；自定义 Mode 只能放这里 |
| 项目级 | `<workspace>/.openbitfun/agents`（`path_manager.rs:555–558`） | **仅 `subagent`** | `kind: mode` 会被跳过并记录错误 `"Project-scoped custom modes are not supported"`（`custom_agent.rs:378–386`） |

扫描器递归/扫描目录下的 `.md` 文件（`custom_agent.rs:586–592` 起解析 YAML frontmatter，第二个 `---` 后的全部 Markdown 文本即 system prompt）。加载顺序为先项目后用户，按小写 `id` 先到先得去重（`custom_agent.rs:343–432`）：同名 `id` 的项目级角色会覆盖用户级同名角色。

## 2. frontmatter 真实字段契约

解析代码：`third_party/agent-sdk/src/crates/runtime/src/engine/custom_agent.rs` 的 `from_front_matter_fields`（字段读取约 `L148–223` 与 `L619–657`）。

| 字段 | 类型 | 必填性 | 默认与说明 |
|:--|:--|:--|:--|
| `name` | string | **必填非空** | 角色显示名与默认标识 |
| `description` | string | **必填非空** | 源码 `from_front_matter_fields` 在缺 `description` 或为空时返回 `MissingDescription` 拒绝加载（`custom_agent.rs:167` 附近），并写入 `<available_agents>` 供主会话选型 |
| `kind` | `"mode"` 或 `"subagent"` | 可选 | 默认 `"subagent"`；不是 `mode:` 键 |
| `id` | string | 可选 | 缺省由 `name` 派生；建议显式写小写英文稳定 id，`AgentSpawn` 的 `agent_type` 引它最稳 |
| `schema_version` | integer | 可选 | 默认走当前 schema |
| `tools` | YAML 字符串数组或逗号分隔字符串 | 可选 | Subagent 缺省为 `["LS", "Read", "Glob", "Grep"]`（`custom_agent.rs:36`） |
| `readonly` | bool | 可选 | Subagent 默认 `true`，Mode 默认 `false` |
| `review` | bool | 可选 | 仅 Subagent；为 `true` 时强制 `readonly=true` 并按只读工具表二次过滤可写工具 |
| `model` | string | 可选 | Subagent 默认 `"fast"`，Mode 默认 `"primary"`；也可填 `ai.models` 里已配模型 id，非法 id 回退默认 |
| `user_context_policy` | 字符串/枚举 | 可选 | 上下文注入策略 |

三条最容易踩坑的源码事实：

1. **`description` 必填**：网上常见的「`description` 可选」说法与本版源码不符，缺它整份文件不会注册。
2. **不要写 `prompt` 键**：frontmatter 里没有 `prompt` 字段，提示词正文写在第二个 `---` 之后。
3. **Subagent 不会自动挂动态 MCP 工具**：`AgentRegistry::get_agent_tool_policy` 对 `SubAgent`/`Hidden` 只取 `entry.agent.default_tools()`（`query.rs:184–196`），不走 Mode 的 `merge_dynamic_mode_tools`（`L167–171`）。所以子 Agent 要用 OpenAlgo MCP，必须在 frontmatter `tools` 里显式列出 `mcp__openalgo__<工具名>` 全名。同时加载时校验名单来自 `get_all_registered_tool_names()`（`registry/custom.rs` `scan_custom_agents`），未注册工具会被过滤掉。

MCP 工具全名规则（`third_party/agent-sdk/src/crates/runtime/src/tool_contracts/mcp_tool_bridge.rs:5–29` 的 `build_mcp_tool_bridge_name`）：`"mcp__" + normalize(server_id) + "__" + normalize(tool_name)`，其中非 ASCII 字母数字/`_`/`-` 的字符替换为 `_`。`server_id` 即 MCP 配置 `mcpServers` 的键名（`MCPServerConfig.id`），配置键为 `openalgo` 时 `get_quote` 在 NSH 内的全名是 **`mcp__openalgo__get_quote`**。加载校验 `validate_custom_agent_definition`（`custom_agent.rs:434–497`）只按 `get_all_registered_tool_names()` 过滤未注册工具名（`readonly: true` 本身不剔除 MCP 工具，仅 `review: true` 才按 `readonly_tools` 过滤）；若在 MCP 服务未连接时加载角色，`mcp__openalgo__*` 尚未注册会被过滤，需连上 MCP 后新建会话或重启 NSH。若配置键改成别的名字，全名前缀随之改变，需同步改角色 `tools`。

## 3. 本指南附带的 4 个角色模板

角色模板放在种子仓库 `docs/agent/roles/` 下，不会自动写入程序目录，需要用户复制安装：

| 模板文件 | `id` / `name`（`agent_type` 填它） | 角色定位 | `tools` 范围（与各角色文件 frontmatter 一致） |
|:--|:--|:--|:--|
| [openlvpa-quant-conductor.md](./roles/openlvpa-quant-conductor.md) | `openlvpa-quant-conductor` | L1 量化总指挥 / 跨级别收敛席：拆任务、汇总单级别结论为唯一走势研判与条件情景 | `Read` + 子派发工具 5 个（`AgentSpawn`/`AgentWait`/`AgentSendInput`/`AgentControl`/`AgentList`）+ 行情只读 MCP 工具 2 个（`get_quote`/`get_symbol_info`） |
| [openlvpa-quant-analyst.md](./roles/openlvpa-quant-analyst.md) | `openlvpa-quant-analyst` | 单级别量价时空分析席（可并行多个实例，按品种/级别分席） | 行情/研究只读 MCP 工具（10 个，不含文件工具） |
| [openlvpa-quant-risk.md](./roles/openlvpa-quant-risk.md) | `openlvpa-quant-risk` | 风控与持仓复核席：核对资金、持仓、保证金敞口与 Analyzer 状态 | 账户/持仓复核只读 MCP 工具 8 个 + 行情只读 2 个（共 10 个，不含文件工具） |
| [openlvpa-quant-execution.md](./roles/openlvpa-quant-execution.md) | `openlvpa-quant-execution` | 执行呈报席：生成订单草稿 JSON、核对 `retry_safe` 与人工确认前置条件 | 行情/账户只读核对 MCP 工具 8 个（含 `validate_order_constants`，**不预置下单写工具**，不含文件工具） |

所有模板统一为 `kind: subagent`、`readonly: true`。执行呈报席的 `tools` 故意只放只读核对工具，从机制上防止角色子智能体绕过人工闸门直接下单；用户确认后的下单动作由主会话（或用户在 MiniApp 界面）在核对订单草稿后调用原生写工具或 `/api/v1/*` 完成。若用户希望单独会话直接具备下单写权限，可自行在会话中于 `tools` 增补对应写工具，但仍须遵守人工确认纪律。

### `tools` 写不写 `tools` 的取舍

- 不写 `tools`：能合法加载，但 Subagent 只有默认的 `LS`、`Read`、`Glob`、`Grep` 四个工具，调不了 OpenAlgo MCP，也派不了下级子席。
- 本批模板显式写了最小必要工具名，既通过加载校验又做到最小权限。

## 4. 安装与生效步骤

### 方式一：复制到用户级目录（推荐，所有项目可用）

PowerShell 命令示例（把 `<仓库路径>` 换成本地 `openlvpa` 仓库路径；如设置了 `OPENBITFUN_USER_ROOT` 则用对应路径）：

```powershell
$dest = Join-Path $env:APPDATA 'openbitfun\agents'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item '<仓库路径>\docs\agent\roles\openlvpa-quant-*.md' $dest -Force
Get-ChildItem $dest -Filter 'openlvpa-quant-*.md'
```

若角色要用 OpenAlgo MCP：先确认 OpenAlgo MiniApp 后端已启动，并在 NSH **设置 → MCP** 里 `openalgo` 服务为已连接（这样 `mcp__openalgo__*` 工具已注册进全局工具表）。

### 方式二：项目级放置（只限当前工作区）

把四个文件复制到 `<workspace>/.openbitfun/agents\` 下。这 4 个模板均为 `kind: subagent`，符合项目级限制；若要把角色改成 `kind: mode`，只能放到用户级 `%APPDATA%\openbitfun\agents\`。

### 生效确认

保存/复制 `.md` 后**新开一个会话**（选择 `Standard` 或 `Ultimate` 模式）即可在工具上下文的 `<available_agents>` 中看到对应 `id`。文件监视触发重扫时（或新会话触发 `load_custom_agents` 时）会重读文件；若新会话仍看不到，重启 NSH 并检查：

1. frontmatter 是否首行 `---`、第二个 `---` 闭合；
2. `name` 与 `description` 是否都非空；
3. 项目级是否误写了 `kind: mode`；
4. `id` 是否与用户级/内置已有角色冲突（项目先加载，先到先得）；
5. 若只是 `tools` 里的 MCP 工具没生效，检查 NSH 日志是否有 `[Custom agent ...] Invalid tools filtered out` 警告——通常是写角色时 MCP 尚未连接，连上 MCP 后重新打开会话或重启 NSH 让 Registry 重扫即可。

## 5. 调用方式与参数示例

### 用 `AgentSpawn` 派生子席（同一会话军团内推荐）

`agent_type` 填角色的 `id`（本批模板与 `name` 一致），`agent_id` 用短的小写实例名：

```json
{
  "agent_id": "rb-15m",
  "agent_type": "openlvpa-quant-analyst",
  "prompt": "任务：分析 rb2605（exchange=SHFE）15m 单级别量价时空。先调 mcp__openalgo__get_historical_data 拉 15m bars=120，并按需调用只读行情工具。只给本级别量价时空分析，不给买卖指令；缺 OI 或 delta 明确写 null 及原因。",
  "model_id": "fast"
}
```

子席后台运行返回 `bg_task_id` 后，用 `AgentWait` 等回结果，或用 `AgentSendInput` 补充要求（如追加指定时段窗口）。若由 `openlvpa-quant-conductor` 这类带子派发能力的角色作为主会话运行，它内部同样用 `AgentSpawn` 派单级别分析席。

### 用 `SessionControl` / `SessionMessage` 走独立会话军团

新建一个以该角色类型运行的独立会话并发首条指令（`agent_type` 透传给 Registry 解析已注册 Subagent）：

```json
{
  "workspace": "E:/quant-research",
  "session_name": "l1-quant-conductor",
  "agent_type": "openlvpa-quant-conductor",
  "message": "请接收以下研究目标并按军团编制拆解派发：rb 主力与 IF 主力未来一周的量价时空结构及条件情景。各单级别席只分析本级别，不给买卖信号。"
}
```

后续向该会话追加指令用 `SessionMessage` 传 `session_id` + `message`（不要同时传 `agent_type`）。查看已有会话列表用 `SessionControl` 传 `{"action": "list"}`。

注意 `kind: subagent` 与 `kind: mode` 的语义差别：`kind: mode` 角色是会话顶层模式（`tools` 走 `merge_dynamic_mode_tools` 合并动态 MCP 工具，`readonly` 默认 false），适合放用户级 `agents` 目录当军团总指挥会话模式；`kind: subagent` 适合作为 `AgentSpawn` 的 `agent_type` 或在 `SessionControl`/`SessionMessage` 的 `agent_type` 中按 Registry 解析派发。本批 4 个模板选 `kind: subagent` 是为了既能被 `AgentSpawn` 直接调用，也能由主会话显式指定派发。

## 相关文档

- [模型配置与会话模式](./model-and-modes.md)
- [多 Agent 量化交易全链路实操](./multi-agent-trading-workflow.md)
- [OpenAlgo stdio MCP 配置](./openalgo-mcp.md)
- [远程访问与多端打开](../remote-i18n-ops/remote-access.md)
- [免责声明](../../DISCLAIMER.md)
