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
| `tools` | YAML 字符串数组（`tools:\n  - ...`，类型 `Option<Vec<String>>`） | 可选 | Subagent 缺省为 `["LS", "Read", "Glob", "Grep"]`（`custom_agent.rs:36`）；显式写列表时精确替换该默认表 |
| `readonly` | bool | 可选 | Subagent 默认 `true`，Mode 默认 `false`；它本身不剔除 MCP 写工具，写工具是否可用由 `tools` 与 MCP 侧 `OPENALGO_MCP_READ_ONLY` 决定 |
| `review` | bool | 可选 | 仅 Subagent；为 `true` 时强制 `readonly=true` 并按只读工具表二次过滤可写工具 |
| `model` | string | 可选 | Subagent 默认 `"fast"`，Mode 默认 `"primary"`；也可填 `ai.models` 里已配模型 id，非法 id 回退默认 |
| `user_context_policy` | 字符串数组 | 可选 | 元素限 `workspace_context`、`workspace_instructions`、`project_layout`、`memory_summary`（`custom_agent.rs:688–717`） |

四条最容易踩坑的源码事实：

1. **`description` 必填**：网上常见的「`description` 可选」说法与本版源码不符，缺它整份文件不会注册。
2. **不要写 `prompt` 键**：frontmatter 里没有 `prompt` 字段，提示词正文写在第二个 `---` 之后。
3. **frontmatter 不写 `skills` 键**：上游 `create-agent/SKILL.md:57` 明确技能选择属于应用设置而非角色文件字段，`custom_agent.rs` 也不解析该键。各席可用技能子集走原生应用配置 `config/app.json` 的 `ai.agent_profiles.<agent_id>.disabled_user_skills`（与 **设置 → Agents → 技能** 卡同一机制，`mode_overrides.rs` / `registry.rs` 对主 Agent 与 subagent 均按 `agent_type` 过滤 `Skill` 加载与发现）。角色 `tools` 含 `Skill` 即可加载已开启的技能；子集开启/关闭由配置决定，不依赖正文自律。
4. **Subagent 的 MCP 工具按精确白名单与当轮注册表解析**：`AgentRegistry::get_agent_tool_policy` 对 `SubAgent`/`Hidden` 取 `entry.agent.default_tools()`（`query.rs:184–196`，上游原生实现未改动），不走 Mode 的 `merge_dynamic_mode_tools` 全量并入（`query.rs:160–171` 会把所有已注册 `mcp__` 工具并入 Mode）。所以子 Agent 要用 OpenAlgo MCP，必须在 frontmatter `tools` 里显式列出 `mcp__openalgo__<工具名>` 精确全名；原生加载校验 `validate_custom_agent_definition` 会按扫描时的已注册工具表 `get_all_registered_tool_names()` 过滤未注册项（`readonly: true` 本身不剔除 MCP 工具，仅 `review: true` 才按 `readonly_tools` 过滤），磁盘 `.md` 从不被写回修改。默认 `OPENALGO_MCP_READ_ONLY=1` 时 14 个写工具在服务端不注册，原生校验会将其从内存工具集过滤；若扫描时 MCP 尚未连接，内存工具集只保留 `Skill` 等已注册非 MCP 工具；用户在原生 MCP 设置开启写权限并关闭只读（或首次连上 MCP）后，仅重连 MCP 不会自动重扫角色，须经原生重扫（`agents/` 文件变更、重载窗口或重启宿主）才会按已声明的精确名称重新纳入内存工具集。`kind: mode` 角色即便显式写了非 MCP `tools`，`merge_dynamic_mode_tools` 仍按 `include_dynamic_mcp_tools` 自动并入已注册的 `mcp__*` 工具。

MCP 工具全名规则（`third_party/agent-sdk/src/crates/runtime/src/tool_contracts/mcp_tool_bridge.rs:7–28` 的 `build_mcp_tool_bridge_name`）：`"mcp__" + normalize(server_id) + "__" + normalize(tool_name)`，其中非 ASCII 字母数字/`_`/`-` 的字符替换为 `_`。`server_id` 即 MCP 配置 `mcpServers` 的键名（`MCPServerConfig.id`），配置键为 `openalgo` 时 `get_quote` 在 NSH 内的全名是 **`mcp__openalgo__get_quote`**。`tools` **不支持星号通配符**（不要写 `mcp__openalgo__*` 当工具项）；若配置键改成别的名字，全名前缀随之改变，需同步改角色 `tools`。

## 3. 内置量化军团角色与参考模板

### 3.1 5 个自动释放的内置原生 Agent

种子资产位于 `crates/seams/edge/assets/agents/`，由 `lvpa_edge::quant_eco::seed_quant_agents` 在 `AppState::new_async` 早期自动补缺释放到 `<user_config_root>/agents/`（默认 `%APPDATA%\openbitfun\agents`）。释放器以 `.openlvpa-seeded-agents` 记录已提供文件名：**只补缺省、不覆盖用户编辑、不复活用户删除项**。用户可在 NSH 原生 Agent 管理界面查看、编辑或删除它们。

| 释放文件（唯一来源） | `id`（`AgentSpawn` 的 `agent_type`） | `kind` | `readonly` | 角色定位 |
|:--|:--|:--|:--|:--|
| [openlvpa-quant-coach.md](../../crates/seams/edge/assets/agents/openlvpa-quant-coach.md) | `openlvpa-quant-coach` | `mode` | `false`（默认） | 量化交易新手引导主 Agent / 总教练：带新手完成券商登录、API Key 与 MCP 检查、首笔 Analyzer 模拟单，并按军团拆解派发任务（军团派发主责） |
| [openlvpa-quant-analyst.md](../../crates/seams/edge/assets/agents/openlvpa-quant-analyst.md) | `openlvpa-quant-analyst` | `subagent` | `true`（默认） | 单级别量价时空分析席（可并行多个实例，按品种/级别分席，只给量价时空分析不给买卖信号） |
| [openlvpa-quant-conductor.md](../../crates/seams/edge/assets/agents/openlvpa-quant-conductor.md) | `openlvpa-quant-conductor` | `subagent` | `true`（默认） | 跨级别收敛汇总席：汇总各单级别结论为唯一走势研判与条件情景（不持派发工具） |
| [openlvpa-quant-risk.md](../../crates/seams/edge/assets/agents/openlvpa-quant-risk.md) | `openlvpa-quant-risk` | `subagent` | `true` | 风控与模拟复核席：核对资金、持仓、保证金敞口、在途委托、Analyzer 状态与只读开关（`readonly: true` 且 `tools` 仅含只读 MCP） |
| [openlvpa-quant-execution.md](../../crates/seams/edge/assets/agents/openlvpa-quant-execution.md) | `openlvpa-quant-execution` | `subagent` | `false` | 下单呈报与查单席：生成订单草稿、人工确认后走原生链下单，`retry_safe: false` 先查单不重发 |

`AgentSpawn` 在成品工具注册表（`materialization.rs:122`）中实例化为 `AgentSpawnTool`（`agent_control.rs:171–173` 取 `agent_spawn_input_schema()`），入参为 `agent_id`/`agent_type`/`prompt`（可选 `model_id`），**入参类型键是 `agent_type`**（`schema.rs:157-182` 中 `type: "string"`，不是 `subagent_type`；带 `subagent_type`/`action` 的是 `AgentExecutionTool` 的 `regular_input_schema()`），`execution.rs` 按动态 `get_agents_types` 校验。自定义 subagent 默认 enabled、`visibility_policy: public`，非 Swarm planner 父会话下无需父 Agent 声明白名单即可直接派发（`agent_collaboration/mod.rs:112-130`、`query.rs:357-363`）。

### 3.2 角色工具清单（与释放源 frontmatter 逐项一致）

仓内唯一来源是 `crates/seams/edge/assets/agents/`，不再另存文档目录下的角色副本。各文件 frontmatter 的 `tools` 如下（逐项照录，无星号通配符）：

- `openlvpa-quant-coach`（`kind: mode`）：`AgentSpawn, AgentSendInput, AgentWait, AgentList, SessionMessage, Skill`（非 MCP 工具仅保留派发、会话消息与技能加载，不含文件读写/Shell/代码检索/浏览器控制；作为 Mode，`merge_dynamic_mode_tools` 按 `include_dynamic_mcp_tools` 原生自动并入当前全部已注册的 `mcp__*` 工具，MCP 侧仍受 `OPENALGO_MCP_READ_ONLY` 与 `OPENALGO_MCP_TOOLSETS` 约束）
- [openlvpa-quant-analyst.md](../../crates/seams/edge/assets/agents/openlvpa-quant-analyst.md)（`kind: subagent`）：`Skill, mcp__openalgo__search_instruments, mcp__openalgo__get_symbol_info, mcp__openalgo__get_index_symbols, mcp__openalgo__get_quote, mcp__openalgo__get_multi_quotes, mcp__openalgo__get_historical_data, mcp__openalgo__get_available_intervals, mcp__openalgo__get_market_depth, mcp__openalgo__calculate_indicator, mcp__openalgo__get_trend_snapshot, mcp__openalgo__get_momentum_snapshot, mcp__openalgo__get_volatility_snapshot, mcp__openalgo__get_support_resistance, mcp__openalgo__get_option_chain, mcp__openalgo__get_option_greeks, mcp__openalgo__get_option_symbol`
- [openlvpa-quant-conductor.md](../../crates/seams/edge/assets/agents/openlvpa-quant-conductor.md)（`kind: subagent`）：`Skill, mcp__openalgo__get_quote, mcp__openalgo__get_multi_quotes, mcp__openalgo__get_historical_data, mcp__openalgo__get_market_depth, mcp__openalgo__multi_timeframe_analysis, mcp__openalgo__correlation_beta, mcp__openalgo__get_funds, mcp__openalgo__get_position_book`
- [openlvpa-quant-risk.md](../../crates/seams/edge/assets/agents/openlvpa-quant-risk.md)（`kind: subagent`，`readonly: true`）：`Skill, mcp__openalgo__get_funds, mcp__openalgo__calculate_margin, mcp__openalgo__get_position_book, mcp__openalgo__get_open_position, mcp__openalgo__get_holdings, mcp__openalgo__get_order_book, mcp__openalgo__get_order_status, mcp__openalgo__get_trade_book, mcp__openalgo__analyzer_status, mcp__openalgo__get_symbol_info, mcp__openalgo__get_quote, mcp__openalgo__get_timings, mcp__openalgo__check_holiday, mcp__openalgo__validate_order_constants`
- [openlvpa-quant-execution.md](../../crates/seams/edge/assets/agents/openlvpa-quant-execution.md)（`kind: subagent`，`readonly: false`）：`Skill, mcp__openalgo__get_funds, mcp__openalgo__calculate_margin, mcp__openalgo__get_position_book, mcp__openalgo__get_open_position, mcp__openalgo__get_holdings, mcp__openalgo__get_order_book, mcp__openalgo__get_order_status, mcp__openalgo__get_trade_book, mcp__openalgo__analyzer_status, mcp__openalgo__get_symbol_info, mcp__openalgo__get_timings, mcp__openalgo__validate_order_constants, mcp__openalgo__place_order, mcp__openalgo__place_smart_order, mcp__openalgo__place_basket_order, mcp__openalgo__modify_order, mcp__openalgo__cancel_order, mcp__openalgo__cancel_all_orders`（预置 MCP `OPENALGO_MCP_READ_ONLY=1` 时 6 个写工具在 MCP 侧根本不注册，原生加载校验会将其从内存工具集过滤，本席只做只读校验与草稿呈报；用户确认后需在原生 MCP 设置把 `OPENALGO_MCP_READ_ONLY` 改为 `"0"`（或删掉该项）、确保 `OPENALGO_MCP_TOOLSETS` 含 `orders` 并重连/重载 MCP，写工具注册并重扫加载后才可用；超时 `retry_safe: false` 先查单绝不盲目重发）。

各角色技能子集走原生 `ai.agent_profiles.<agent_id>.disabled_user_skills` 配置（`.md` frontmatter 不写 `skills`，`tools` 均含 `Skill`）。种子在配置初始化（`ConfigManager::load_or_create_config` 钩子调 `quant_eco::default_quant_agent_profiles`）**仅当 `ai.agent_profiles` 尚无该 agent_id 的 key 时**补缺写入 `profile_id` 与 `disabled_user_skills`，已有同名 profile 一律不覆盖，用户可直接改 `app.json`（改前退出 NSH）：
- `openlvpa-quant-coach`：开启 `quant-onboarding`、`openalgo-mcp`（关闭其余 7 个量化内置技能）。
- `openlvpa-quant-analyst`：开启 `openalgo-mcp`、`quant-analysis`、`chart-indicator`、`backtesting`（关闭其余 5 个）。
- `openlvpa-quant-conductor`：开启 `openalgo-mcp`、`quant-analysis`（关闭其余 7 个）。
- `openlvpa-quant-risk`：开启 `openalgo-mcp`、`quant-risk`（关闭其余 7 个）。
- `openlvpa-quant-execution`：开启 `openalgo-mcp`（关闭其余 8 个）。

上述技能 key 前缀均为 `user::openbitfun-system::`，因这 9 个技能不在上游 `BUILTIN_SKILL_SPECS` 表内、`default_enabled` 均为 `true`，故只需写 `disabled_user_skills` 关闭子集外技能（`enabled_user_skills` 留空）。4 个 subagent 的原生 UI 只给 mode 显示「技能」卡，因此由种子写入 `config/app.json` 配置补缺，用户可直接编辑该 JSON。

完整转换映射见 [OpenAlgo 原生转换映射](./openalgo-native-conversion.md)。

### tools 字段的取舍

- Subagent 不写 `tools`：能合法加载，但只有默认的 `LS`、`Read`、`Glob`、`Grep` 四个工具，调不了 OpenAlgo MCP，也派不了下级子席。
- Subagent 显式写 `tools`：精确替换默认表（不自动并入 `[LS, Read, Glob, Grep]`）。内置 4 个 subagent 均显式写了最小职责工具集，不持有文件读写/Shell/代码检索工具；派发工具（`AgentSpawn` 等）只放在 `openlvpa-quant-coach`（`kind: mode`）的显式工具表里。
- Mode 显式写 `tools`：非 MCP 工具按列表收敛，但 `merge_dynamic_mode_tools` 仍会动态并入全部已注册 `mcp__*` 工具（coach 因此能直接做只读事实核对，写工具可见性仍由 MCP 只读档控制）。

## 4. 生效与自定义步骤

### 默认：零手动安装，直接使用

宿主首次启动已完成 5 个内置角色到 `%APPDATA%\openbitfun\agents\` 的补缺释放。新建 `Standard`（标准）或 `Ultimate`（极致）会话即可在 `<available_agents>` 看到 4 个 `subagent`，直接以 `agent_type` 派发；也可在原生模式/Agent 选择入口选用 `openlvpa-quant-coach`（`mode`）。若角色要用 OpenAlgo MCP，确认 NSH **设置 → MCP** 里 `openalgo` 服务处于已连接状态（若未启动后端或未建号，先按 [OpenAlgo stdio MCP 配置](./openalgo-mcp.md) 启动后端并点重连）。若 4 个 `subagent` 在 MCP 连接前已被扫描加载，其内存工具集已剔除未注册的 `mcp__openalgo__*`（磁盘 `.md` 不变），须再经原生重扫（改动 `agents/` 下文件、重载窗口或重启宿主）后再派发，重连 MCP 本身不会自动恢复子席内存工具集。

### 自定义方式一：修改用户级 `.md`、调整技能子集或新增自有角色

直接编辑 `%APPDATA%\openbitfun\agents\` 下的对应 `.md` 改提示词或 `tools`（改内置文件不会被后续补缺释放覆盖；若用户主动删除该文件，`.openlvpa-seeded-agents` 也不会让它复活）。也可在该目录新增其他 `.md` 文件（自定义 `id`，不要与已有 `id` 冲突）。调整某角色的可用技能子集则退出 NSH 后修改 `<user_config_root>/config/app.json` 的 `ai.agent_profiles.<agent_id>.disabled_user_skills`（只补缺省不覆盖用户改动，因此删 profile 键后重启 NSH 会重新补缺，改 `disabled_user_skills` 列表本身不会被覆盖）。

### 自定义方式二：项目级放置（只限当前工作区）

把 `kind: subagent` 的角色文件放到 `<workspace>/.openbitfun/agents\` 下。项目级禁止 `kind: mode`（`openlvpa-quant-coach` 这类 `mode` 只能放用户级 `agents/` 目录）。同名 `id` 项目级先于用户级加载而覆盖用户级。

### 生效确认

保存 `.md` 后**新开一个会话**（选择 `Standard` 或 `Ultimate` 模式）即可在 `<available_agents>` 看到对应 `id`。若新会话仍看不到，重启 NSH 并检查：

1. frontmatter 是否首行 `---`、第二个 `---` 闭合；
2. `name` 与 `description` 是否都非空；
3. 项目级是否误写了 `kind: mode`；
4. `id` 是否与项目级/其他角色冲突（项目先加载，先到先得）；
5. `tools` 是否误写了 `mcp__openalgo__*` 星号通配（通配符不是合法工具全名，应改成具体工具名）；若工具名未在扫描时已注册表内，看 NSH 日志的 `Invalid tools filtered out` 警告核对工具名拼写或先连接对应 MCP。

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

`openlvpa-quant-coach` 的显式 `tools` 含 `SessionMessage`（可直接跨会话投递或新建独立会话），未声明 `SessionControl`；需要 `SessionControl`（列会话、取消、删除等生命周期管理）时在 `Standard` / `Ultimate` 主会话中调用，或由用户确认后在 coach 的 `tools` 列表补上 `SessionControl`。

新建一个以该角色类型运行的独立会话并发首条指令（`agent_type` 透传给 Registry 解析已注册 Subagent，可在 `Standard` / `Ultimate` 会话用 `SessionControl` 或在 coach 会话用 `SessionMessage`）：

```json
{
  "workspace": "E:/quant-research",
  "session_name": "l1-quant-conductor",
  "agent_type": "openlvpa-quant-conductor",
  "message": "请接收以下研究目标并按军团编制拆解派发：rb 主力与 IF 主力未来一周的量价时空结构及条件情景。各单级别席只分析本级别，不给买卖信号。"
}
```

后续向该会话追加指令用 `SessionMessage` 传 `session_id` + `message`（不要同时传 `agent_type`；coach 自身具备此工具）。查看已有会话列表用 `SessionControl` 传 `{"action": "list"}`（由含 `SessionControl` 的 `Standard` / `Ultimate` 主会话执行）。

注意 `kind: subagent` 与 `kind: mode` 的语义差别：`kind: mode` 角色是会话顶层模式（`include_dynamic_mcp_tools` 默认开启，自动并入动态 `mcp__` 工具，`readonly` 默认 false），如内置 `openlvpa-quant-coach` 适合当新手引导与总教练会话模式；`kind: subagent` 适合作为 `AgentSpawn` 的 `agent_type` 或在 `SessionControl`/`SessionMessage` 的 `agent_type` 中按 Registry 解析派发。内置其余 4 个角色选 `kind: subagent` 是为了能被 `AgentSpawn` 直接并行派发。

## 相关文档

- [OpenAlgo 原生技能、工具与 Agent 转换映射](./openalgo-native-conversion.md)
- [模型配置与会话模式](./model-and-modes.md)
- [多 Agent 量化交易全链路实操](./multi-agent-trading-workflow.md)
- [OpenAlgo stdio MCP 配置](./openalgo-mcp.md)
- [远程访问与多端打开](../remote-i18n-ops/remote-access.md)
- [免责声明](../../DISCLAIMER.md)
