# Agent 提示词与角色文件配置

NSH 支持用 Markdown 文件（YAML frontmatter + 正文提示词）自定义 Mode 与 Subagent。OpenLVPA 已内置 5 个量化军团原生 Agent（1 个 `mode` 主 Agent + 4 个 `subagent`），随种子合成并由宿主首次启动自动补缺释放到用户级 `agents/` 目录，开箱即可被 `AgentSpawn` 直接派发。本指南说明文件位置、真实解析字段、内置角色与参考模板。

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
| `tools` | YAML 字符串数组或逗号分隔字符串 | 可选 | Subagent 缺省为 `["LS", "Read", "Glob", "Grep"]`（`custom_agent.rs:36`）；显式写列表时精确替换该默认表 |
| `readonly` | bool | 可选 | Subagent 默认 `true`，Mode 默认 `false`；它本身不剔除 MCP 写工具，写工具是否可用由 `tools` 与 MCP 侧 `OPENALGO_MCP_READ_ONLY` 决定 |
| `review` | bool | 可选 | 仅 Subagent；为 `true` 时强制 `readonly=true` 并按只读工具表二次过滤可写工具 |
| `model` | string | 可选 | Subagent 默认 `"fast"`，Mode 默认 `"primary"`；也可填 `ai.models` 里已配模型 id，非法 id 回退默认 |
| `user_context_policy` | 字符串数组 | 可选 | 元素限 `workspace_context`、`workspace_instructions`、`project_layout`、`memory_summary`（`custom_agent.rs:688–717`） |

四条最容易踩坑的源码事实：

1. **`description` 必填**：网上常见的「`description` 可选」说法与本版源码不符，缺它整份文件不会注册。
2. **不要写 `prompt` 键**：frontmatter 里没有 `prompt` 字段，提示词正文写在第二个 `---` 之后。
3. **`skills` 不是原生 frontmatter 字段**：`custom_agent.rs` 不解析 `skills` 键，写它无效；技能由 `tools` 中的 `Skill`/`FindSkill` 工具加载，并在正文限定允许加载的技能子集。
4. **Subagent 只取显式声明的 MCP 工具**：`AgentRegistry::get_agent_tool_policy` 对 `SubAgent`/`Hidden` 取 `entry.agent.default_tools()`（`query.rs:184–196`），不走 Mode 的 `merge_dynamic_mode_tools` 全量并入（`query.rs:160–171` 会把所有已连接 `mcp__` 工具并入 Mode）。种子在 `SubAgent`/`Hidden` 分支保留 `default_tools()` 中 `mcp__` 前缀且当前已在原生工具注册表（`get_all_registered_tool_names()`）里的项（「声明集 ∩ 已注册集」），不塞入未声明的 MCP 工具。所以子 Agent 要用 OpenAlgo MCP，必须在 frontmatter `tools` 里显式列出 `mcp__openalgo__<工具名>` 精确全名，并在调用前连上 MCP；MCP 未连接或 `OPENALGO_MCP_READ_ONLY=1` 未注册写工具时对应项当轮滤空，MCP 重连注册后后续轮次自动恢复。`kind: mode` 角色即便显式写了 `tools`，非 MCP 工具按列表收敛，`merge_dynamic_mode_tools` 仍会动态并入全部已注册的 `mcp__*` 工具。

MCP 工具全名规则（`third_party/agent-sdk/src/crates/runtime/src/tool_contracts/mcp_tool_bridge.rs:7–28` 的 `build_mcp_tool_bridge_name`）：`"mcp__" + normalize(server_id) + "__" + normalize(tool_name)`，其中非 ASCII 字母数字/`_`/`-` 的字符替换为 `_`。`server_id` 即 MCP 配置 `mcpServers` 的键名（`MCPServerConfig.id`），配置键为 `openalgo` 时 `get_quote` 在 NSH 内的全名是 **`mcp__openalgo__get_quote`**。`tools` **不支持星号通配符**（不要写 `mcp__openalgo__*` 当工具项）。加载校验 `validate_custom_agent_definition`（`custom_agent.rs:448`）会过滤未注册的普通工具名（`readonly: true` 本身不剔除 MCP 工具，仅 `review: true` 才按 `readonly_tools` 过滤）；种子在该处仅放宽一处：带 `mcp__` 前缀但扫描时 MCP 尚未连接、尚未进已注册表的工具名不被当 invalid 剔除，且磁盘 `.md` 从不被写回修改。因此 MCP 未连接时角色里的 `mcp__openalgo__<具体工具名>` 声明也会保留，连上 MCP 后新建会话即可调用；若配置键改成别的名字，全名前缀随之改变，需同步改角色 `tools`。

## 3. 内置量化军团角色与参考模板

### 3.1 5 个自动释放的内置原生 Agent

种子资产位于 `crates/seams/edge/assets/agents/`，由 `lvpa_edge::quant_eco::seed_quant_agents` 在 `AppState::new_async` 早期自动补缺释放到 `<user_config_root>/agents/`（默认 `%APPDATA%\openbitfun\agents`）。释放器以 `.openlvpa-seeded-agents` 记录已提供文件名：**只补缺省、不覆盖用户编辑、不复活用户删除项**。用户可在 NSH 原生 Agent 管理界面查看、编辑或删除它们。

| 释放文件（唯一来源） | `id`（`AgentSpawn` 的 `agent_type`） | `kind` | `readonly` | 角色定位 |
|:--|:--|:--|:--|:--|
| [openlvpa-quant-coach.md](../../crates/seams/edge/assets/agents/openlvpa-quant-coach.md) | `openlvpa-quant-coach` | `mode` | `false`（默认） | 量化交易新手引导主 Agent / 总教练：带新手完成券商登录、API Key 与 MCP 检查、首笔 Analyzer 模拟单，并按军团拆解派发任务（军团派发主责） |
| [openlvpa-quant-analyst.md](../../crates/seams/edge/assets/agents/openlvpa-quant-analyst.md) | `openlvpa-quant-analyst` | `subagent` | `true`（默认） | 单级别量价时空分析席（可并行多个实例，按品种/级别分席，只给量价时空分析不给买卖信号） |
| [openlvpa-quant-conductor.md](../../crates/seams/edge/assets/agents/openlvpa-quant-conductor.md) | `openlvpa-quant-conductor` | `subagent` | `true`（默认） | 跨级别收敛汇总席：汇总各单级别结论为唯一走势研判与条件情景（不持派发工具） |
| [openlvpa-quant-risk.md](../../crates/seams/edge/assets/agents/openlvpa-quant-risk.md) | `openlvpa-quant-risk` | `subagent` | `false` | 风控与模拟复核席：核对资金、持仓、保证金敞口、在途委托、Analyzer 状态与只读开关（提示词自律且 `tools` 仅含只读 MCP） |
| [openlvpa-quant-execution.md](../../crates/seams/edge/assets/agents/openlvpa-quant-execution.md) | `openlvpa-quant-execution` | `subagent` | `false` | 下单呈报与查单席：生成订单草稿、人工确认后走原生链下单，`retry_safe: false` 先查单不重发 |

`AgentSpawn` 在成品工具注册表（`materialization.rs:122`）中实例化为 `AgentSpawnTool`（`agent_control.rs:171–173` 取 `agent_spawn_input_schema()`），入参为 `agent_id`/`agent_type`/`prompt`（可选 `model_id`），**入参类型键是 `agent_type`**（`schema.rs:157-182` 中 `type: "string"`，不是 `subagent_type`；带 `subagent_type`/`action` 的是 `AgentExecutionTool` 的 `regular_input_schema()`），`execution.rs` 按动态 `get_agents_types` 校验。自定义 subagent 默认 enabled、`visibility_policy: public`，非 Swarm planner 父会话下无需父 Agent 声明白名单即可直接派发（`agent_collaboration/mod.rs:112-130`、`query.rs:357-363`）。

### 3.2 角色工具清单（与释放源 frontmatter 逐项一致）

仓内唯一来源是 `crates/seams/edge/assets/agents/`，不再另存文档目录下的角色副本。各文件 frontmatter 的 `tools` 如下（逐项照录，无星号通配符）：

- `openlvpa-quant-coach`（`kind: mode`）：`AgentSpawn, AgentSendInput, AgentControl, AgentList, AgentWait, SessionMessage, SessionControl, Skill, FindSkill, AskUserQuestion, OpenBitFunControl, MiniAppBrowser`（显式非 MCP 工具白名单，不含文件读写/Shell/代码检索；作为 Mode，`merge_dynamic_mode_tools` 会原生动态并入当前全部已注册的 `mcp__*` 工具，MCP 侧仍受 `OPENALGO_MCP_READ_ONLY` 与 `OPENALGO_MCP_TOOLSETS` 约束）
- [openlvpa-quant-analyst.md](../../crates/seams/edge/assets/agents/openlvpa-quant-analyst.md)（`kind: subagent`）：`Skill, mcp__openalgo__search_instruments, mcp__openalgo__get_symbol_info, mcp__openalgo__get_index_symbols, mcp__openalgo__get_quote, mcp__openalgo__get_multi_quotes, mcp__openalgo__get_historical_data, mcp__openalgo__get_available_intervals, mcp__openalgo__get_market_depth, mcp__openalgo__calculate_indicator, mcp__openalgo__get_trend_snapshot, mcp__openalgo__get_momentum_snapshot, mcp__openalgo__get_volatility_snapshot, mcp__openalgo__get_support_resistance, mcp__openalgo__get_option_chain, mcp__openalgo__get_option_greeks, mcp__openalgo__get_option_symbol`
- [openlvpa-quant-conductor.md](../../crates/seams/edge/assets/agents/openlvpa-quant-conductor.md)（`kind: subagent`）：`Skill, mcp__openalgo__get_quote, mcp__openalgo__get_multi_quotes, mcp__openalgo__get_historical_data, mcp__openalgo__get_market_depth, mcp__openalgo__multi_timeframe_analysis, mcp__openalgo__correlation_beta, mcp__openalgo__get_funds, mcp__openalgo__get_position_book`
- [openlvpa-quant-risk.md](../../crates/seams/edge/assets/agents/openlvpa-quant-risk.md)（`kind: subagent`）：`Skill, mcp__openalgo__get_funds, mcp__openalgo__calculate_margin, mcp__openalgo__get_position_book, mcp__openalgo__get_open_position, mcp__openalgo__get_holdings, mcp__openalgo__get_order_book, mcp__openalgo__get_order_status, mcp__openalgo__get_trade_book, mcp__openalgo__analyzer_status, mcp__openalgo__get_symbol_info, mcp__openalgo__get_quote, mcp__openalgo__get_timings, mcp__openalgo__check_holiday, mcp__openalgo__validate_order_constants`
- [openlvpa-quant-execution.md](../../crates/seams/edge/assets/agents/openlvpa-quant-execution.md)（`kind: subagent`）：`mcp__openalgo__get_funds, mcp__openalgo__calculate_margin, mcp__openalgo__get_position_book, mcp__openalgo__get_open_position, mcp__openalgo__get_holdings, mcp__openalgo__get_order_book, mcp__openalgo__get_order_status, mcp__openalgo__get_trade_book, mcp__openalgo__analyzer_status, mcp__openalgo__get_symbol_info, mcp__openalgo__get_timings, mcp__openalgo__validate_order_constants, mcp__openalgo__place_order, mcp__openalgo__place_smart_order, mcp__openalgo__place_basket_order, mcp__openalgo__modify_order, mcp__openalgo__cancel_order, mcp__openalgo__cancel_all_orders`（预置 MCP `OPENALGO_MCP_READ_ONLY=1` 时 6 个写工具在 MCP 侧根本不注册，当轮被「声明集 ∩ 已注册集」滤掉，本席只做只读校验与草稿呈报；用户确认后需在原生 MCP 设置把 `OPENALGO_MCP_READ_ONLY` 改为 `"0"`（或删掉该项）、确保 `OPENALGO_MCP_TOOLSETS` 含 `orders` 并重连 MCP，写工具才在下一轮可用；超时 `retry_safe: false` 先查单绝不盲目重发）。

各角色技能子集由正文指定并用 `Skill` 工具加载（不写无效的 `skills` frontmatter 键）：coach 限 `quant-onboarding`/`openalgo-mcp`/`quant-analysis`/`quant-risk`，analyst 与 conductor 限 `quant-analysis`（analyst 确需查 MCP 用法时可加载 `openalgo-mcp`），risk 限 `quant-risk`，execution 不列非 MCP 工具。

完整转换映射见 [OpenAlgo 原生转换映射](./openalgo-native-conversion.md)。

### tools 字段的取舍

- Subagent 不写 `tools`：能合法加载，但只有默认的 `LS`、`Read`、`Glob`、`Grep` 四个工具，调不了 OpenAlgo MCP，也派不了下级子席。
- Subagent 显式写 `tools`：精确替换默认表（不自动并入 `[LS, Read, Glob, Grep]`）。内置 4 个 subagent 均显式写了最小职责工具集，不持有文件读写/Shell/代码检索工具；派发工具（`AgentSpawn` 等）只放在 `openlvpa-quant-coach`（`kind: mode`）的显式工具表里。
- Mode 显式写 `tools`：非 MCP 工具按列表收敛，但 `merge_dynamic_mode_tools` 仍会动态并入全部已注册 `mcp__*` 工具（coach 因此能直接做只读事实核对，写工具可见性仍由 MCP 只读档控制）。

## 4. 生效与自定义步骤

### 默认：零手动安装，直接使用

宿主首次启动已完成 5 个内置角色到 `%APPDATA%\openbitfun\agents\` 的补缺释放。新建 `Standard`（标准）或 `Ultimate`（极致）会话即可在 `<available_agents>` 看到 4 个 `subagent`，直接以 `agent_type` 派发；也可在原生模式/Agent 选择入口选用 `openlvpa-quant-coach`（`mode`）。若角色要用 OpenAlgo MCP，确认 NSH **设置 → MCP** 里 `openalgo` 服务处于已连接状态（若未启动后端或未建号，先按 [OpenAlgo stdio MCP 配置](./openalgo-mcp.md) 启动后端并点重连）。

### 自定义方式一：修改用户级 `.md` 或新增自有角色

直接编辑 `%APPDATA%\openbitfun\agents\` 下的对应 `.md` 改提示词或 `tools`（改内置文件不会被后续补缺释放覆盖；若用户主动删除该文件，`.openlvpa-seeded-agents` 也不会让它复活）。也可在该目录新增其他 `.md` 文件（自定义 `id`，不要与已有 `id` 冲突）。

### 自定义方式二：项目级放置（只限当前工作区）

把 `kind: subagent` 的角色文件放到 `<workspace>/.openbitfun/agents\` 下。项目级禁止 `kind: mode`（`openlvpa-quant-coach` 这类 `mode` 只能放用户级 `agents/` 目录）。同名 `id` 项目级先于用户级加载而覆盖用户级。

### 生效确认

保存 `.md` 后**新开一个会话**（选择 `Standard` 或 `Ultimate` 模式）即可在 `<available_agents>` 看到对应 `id`。若新会话仍看不到，重启 NSH 并检查：

1. frontmatter 是否首行 `---`、第二个 `---` 闭合；
2. `name` 与 `description` 是否都非空；
3. 项目级是否误写了 `kind: mode`；
4. `id` 是否与项目级/其他角色冲突（项目先加载，先到先得）；
5. `tools` 是否误写了 `mcp__openalgo__*` 星号通配（通配符不是合法工具全名，应改成具体工具名）；若普通工具名被过滤，看 NSH 日志的 `Invalid tools filtered out` 警告核对工具名拼写。

## 5. 调用方式与参数示例

### 用 `AgentSpawn` 派生子席（同一会话军团内推荐）

`agent_type` 填角色的 `id`（本批模板为 `openlvpa-quant-*` 小写英文 id，非中文显示名 `name`），`agent_id` 用短的小写实例名：

```json
{
  "agent_id": "rb-15m",
  "agent_type": "openlvpa-quant-analyst",
  "prompt": "任务：分析 rb2605（exchange=SHFE）15m 单级别量价时空。先调 mcp__openalgo__get_historical_data 拉 15m bars=120，并按需调用只读行情工具。只给本级别量价时空分析，不给买卖指令；缺 OI 或 delta 明确写 null 及原因。",
  "model_id": "fast"
}
```

子席后台运行返回 `bg_task_id` 后，用 `AgentWait` 等回结果，或用 `AgentSendInput` 补充要求（如追加指定时段窗口）。派发主责归 `openlvpa-quant-coach`（`kind: mode`，显式工具表含 `AgentSpawn`）或 `Standard` / `Ultimate` 主会话；4 个内置 `subagent` 的 `tools` 均不含派发工具，不自行派单下级子席。成品里不存在名为 `Session` 的工具，跨会话协作使用 `SessionMessage`/`SessionControl`。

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

注意 `kind: subagent` 与 `kind: mode` 的语义差别：`kind: mode` 角色是会话顶层模式（`include_dynamic_mcp_tools` 默认开启，自动并入动态 `mcp__` 工具，`readonly` 默认 false），如内置 `openlvpa-quant-coach` 适合当新手引导与总教练会话模式；`kind: subagent` 适合作为 `AgentSpawn` 的 `agent_type` 或在 `SessionControl`/`SessionMessage` 的 `agent_type` 中按 Registry 解析派发。内置其余 4 个角色选 `kind: subagent` 是为了能被 `AgentSpawn` 直接并行派发。

## 相关文档

- [OpenAlgo 原生技能、工具与 Agent 转换映射](./openalgo-native-conversion.md)
- [模型配置与会话模式](./model-and-modes.md)
- [多 Agent 量化交易全链路实操](./multi-agent-trading-workflow.md)
- [OpenAlgo stdio MCP 配置](./openalgo-mcp.md)
- [远程访问与多端打开](../remote-i18n-ops/remote-access.md)
- [免责声明](../../DISCLAIMER.md)
