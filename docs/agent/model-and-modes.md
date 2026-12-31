# NSH 模型配置与会话模式

本文说明 OpenLVPA 桌面宿主（OpenBitFun NSH 2.0.0，下称 NSH）的模型配置入口、`config/app.json` 真实键名、内置会话模式边界，以及多 Agent 军团可用的派发工具。OpenAlgo MCP 服务配置见 [openalgo-mcp.md](./openalgo-mcp.md)，角色模板见 [agent-roles-and-prompts.md](./agent-roles-and-prompts.md)。

## 1. 用户配置根与 app.json

- 用户配置根 `<user_config_root>`：优先取环境变量 `OPENBITFUN_USER_ROOT`（`path_manager.rs:97–102`），未设置时默认 `%APPDATA%\openbitfun`（即 `C:\Users\<用户名>\AppData\Roaming\openbitfun`）。
- 主配置文件：`<user_config_root>/config/app.json`（`path_manager.rs:193–200`）。改手改文件前先完全退出 NSH，避免退出时被内存配置覆写；一般优先在界面设置页修改。

## 2. 模型配置

### 界面入口

打开 NSH **设置（Settings）→ 模型（Models）**（设置页 ID 为 `models`，见 `src/nsh-ui/src/settingsStore.ts` 的 `SettingsPageId`；MCP 设置页 ID 为 `mcp`）。

添加供应商连接时按界面字段填写：

| 配置项 | `ai.models` 元素键名 | 说明 |
|:--|:--|:--|
| 显示名称 | `name` | 界面显示名 |
| 模型唯一 ID | `id` | 自定义唯一字符串，供默认模型引用 |
| Provider 类型 | `provider` | 按界面所选协议类型，例如 `responses`（OpenAI Responses） |
| 模型名 | `model_name` | 发给上游 API 的模型标识 |
| Base URL | `base_url` | 供应商接口根地址 |
| 请求地址覆盖 | `request_url`（可选） | 需要完整 endpoint URL 时才填 |
| API Key | `api_key` | 供应商密钥，属敏感凭据，不要提交到仓库 |
| 上下文窗口 / 最大输出 | `context_window` / `max_tokens` | 整数 token 数 |
| 采样参数 | `temperature` / `top_p`（可选） | 留空使用供应商默认 |
| 启用与分类 | `enabled` / `category` | `enabled: true` 才会被选用 |

默认模型与备用模型写在 `ai.default_models`：`primary`（主模型）与 `fast`（快速模型，自定义 Subagent 默认使用 `model: fast`）。

最小 `app.json` 片段示例（在已有 JSON 对象中合并，不要整文件覆盖）：

```json
{
  "ai": {
    "models": [
      {
        "id": "main-chat",
        "name": "Main Chat",
        "provider": "responses",
        "model_name": "<供应商模型名>",
        "base_url": "https://api.example.com/v1",
        "api_key": "<在此填你的 API Key>",
        "enabled": true
      }
    ],
    "default_models": { "primary": "main-chat", "fast": "main-chat" }
  }
}
```

注意：`config-contracts` 的 `AIModelConfig` 不含旧版 `reasoning_mode` / `reasoning_effort` 字段；`service.rs:3332–3354` 对这两个已废弃字段会在启动配置迁移时报错，写入配置时删掉它们。

## 3. 内置会话模式对比

源码中的模式 `id` 即界面选择的模式标识（`src/crates/assembly/core/src/agentic/agents/definitions/modes/`）：

| 模式 `id` | 中文习惯称呼 | 源码 | 默认工具与编排能力 | 动态 MCP |
|:--|:--|:--|:--|:--|
| `Standard` | 标准 | `standard.rs:35` | `standard_harness_tools()`（`agents/mod.rs`）含 `AgentSpawn`、`AgentFork`、`AgentSendInput`、`AgentControl`、`AgentList`、`AgentWait` 及文件/命令工具 | 挂载（`include_dynamic_mcp_tools` 默认 `true`，`agents/mod.rs:257`） |
| `Ultimate` | 极致 | `ultimate.rs:83` | `AgentSpawn` 等全套派发工具 + `SessionControl`、`SessionMessage`、`SessionHistory`（`ultimate.rs:24–63`），面向高并发多任务拆解，API 调用并发更高 | 挂载 |
| `Creative` | 创造 | `creative.rs:50` | 在标准工具集上增加 MiniApp 创建/构建、界面自定义与桌面工具（`creative.rs:23–38`） | 挂载 |
| `Minimal` | 极简 | `minimal.rs:17–28, 54–55` | 只有 `Read`、`Edit`、`Write`、`ExecCommand`、`WriteStdin`、`ExecControl` | **不挂载**（`include_dynamic_mcp_tools() -> false`，`minimal.rs:64–65`） |
| `DeepResearch` | 深度研究 | `deep_research.rs` | 面向专题检索研究的内置模式 | 由模式定义决定 |

此外 `SessionControl`/`SessionMessage` 的会话类型枚举经种子补丁还接受 `Cowork`（见第 5 节）。

**极简（Minimal）硬边界**：Minimal 模式既没有 `AgentSpawn` / `SessionControl` / `SessionMessage` 等编排派发工具，也通过 `include_dynamic_mcp_tools() -> false` 不挂动态 MCP 工具（`query.rs:167–171` 在合并动态模式工具时读取该开关）。要在会话里调用 OpenAlgo MCP 或运行多 Agent 军团，必须选择 `Standard`、`Ultimate` 或 `Creative` 模式。

## 4. 自定义军团（agents 目录与发现）

- 用户级目录：`<user_config_root>/agents`，默认 `%APPDATA%\openbitfun\agents`（`path_manager.rs:208–210`）。
- 项目级目录：`<workspace>/.openbitfun/agents`（`path_manager.rs:555–558`）。
- 加载与覆盖：项目目录先于用户目录加载，按小写 `id` 先到先得去重（`custom_agent.rs:343–432`）。**项目级目录禁止 `kind: mode`**（`custom_agent.rs:378–386` 报 `"Project-scoped custom modes are not supported"`），只能放 `kind: subagent`；自定义 Mode 只能放用户级 `agents` 目录。
- 生效机制：Registry 开启文件监视（`file-watch` feature）时，用户级目录文件变更会触发 `CustomAgentLoadState` 标脏并在下次查询时重扫（`custom.rs` `ensure_user_custom_agents_loaded` / `scan_custom_agents`）；**每次派发前（特别是新开会话时）查询都会刷新 `<available_agents>`**（`query.rs:101, 325, 387, 494` 调用 `load_custom_agents`）。若宿主未开文件监视（非 `file-watch` 构建）或文件刚改未触发事件，`prepare()` 在无 `file-watch` 时恒返回 `true` 每次查询重扫（见 `custom.rs` `CustomAgentLoadState::prepare` 的 `#[cfg(not(feature = "file-watch"))]` 分支）；为确保新文件与 `tools` 变更干净加载，**新增/修改角色 `.md` 后新建会话即可，仍找不到时重启 NSH**。
- **内置量化 Agent 自动补缺释放**：宿主首次启动会把种子自带 5 个角色（`openlvpa-quant-coach` 为 `kind: mode` 新手引导总教练，`openlvpa-quant-analyst`、`openlvpa-quant-conductor`、`openlvpa-quant-risk`、`openlvpa-quant-execution` 为 `kind: subagent`）补缺释放到用户级 `<user_config_root>/agents/`（以 `.openlvpa-seeded-agents` 记录，只补缺、不覆盖用户编辑、不复活用户删除项）。用户可直接在原生界面编辑，无需手动复制安装。
- 关键提醒：自定义 Subagent 的 `tools` 是按当轮注册表精确匹配的白名单（上游 `validate_custom_agent_definition` 与 `query.rs` 均未改动），未在扫描时已注册表中的工具（含 MCP 未连接或未注册的工具）会被过滤并打印 `Invalid tools filtered out` 警告；默认 `OPENALGO_MCP_READ_ONLY=1` 时写工具在服务端不注册，扫描时 MCP 未连接会使内存工具集只剩 `Skill` 等非 MCP 工具；用户在原生 MCP 设置开启写权限并关闭只读（或首次连上 MCP）后，仅重连 MCP 不会自动重扫角色，须经原生重扫（`agents/` 文件变更、重载窗口或重启宿主）才可按已声明精确名称纳入内存工具集。**`tools` 不支持 `mcp__openalgo__*` 星号通配写法**，必须列具体工具全名（`mode` 类型默认 `include_dynamic_mcp_tools` 自动并入已注册 `mcp__` 工具，`query.rs:160-171`）。
- 内置角色技能子集：`agents/*.md` frontmatter 只配 `tools`（均含 `Skill`），不写 `skills` 键；5 席技能子集由 `config/app.json` 的 `ai.agent_profiles.<agent_id>.disabled_user_skills` 决定（种子在配置初始化仅补缺不覆盖，用户可直接改 JSON）。OpenAlgo MCP 本身亦由纯用户配置 `mcp_servers.mcpServers.openalgo` 补缺（不写死端口，连接时按 `openalgo-runtime.json` 的 `port` 解析），角色 `.md` 落用户 `agents/` 目录由原生扫描发现。

## 5. 军团派发工具真实契约

成品里**不存在名为 `Session` 的工具**（从 LNFU 移植的是 `Session` 工具派发处的 mode 枚举与 `AgentSpawn` 处的 subagent 类型扩展语义，落在上游参数/模式解析上，而不是一个叫 `Session` 的内置工具）。真实会话与派发工具为 `AgentSpawn`（入参 `agent_id`/`agent_type`/`prompt`，可选 `model_id`）、`AgentSendInput`、`AgentControl`、`AgentList`、`AgentWait` 与下述 `SessionControl`/`SessionMessage`：

### SessionControl（管理会话生命周期）

源码：`src/crates/assembly/core/src/agentic/tools/implementations/session_control_tool.rs:410–411, 445–474`。

参数：

- `action`（必填）：`"create"`、`"cancel"`、`"delete"`、`"rename"`、`"list"` 之一。
- `workspace`（可选/按动作）：工作区 ID 或绝对路径，`create` 时建议显式给绝对路径。
- `session_id`：`cancel` / `delete` / `rename` 必填。
- `session_name`：`create` / `rename` 使用。
- `agent_type`：仅 `create` 使用，默认 `"Standard"`。

种子补丁（`crates/wiring/seams.json` 对 `third_party/agent-sdk/.../engine/session_control.rs` 的 `SessionControlAgentType` 改造）把 `agent_type` 从固定枚举放开为透传解析：

- `"Standard"` / `"AGENTIC"` / `"agentic"` → `Standard`
- `"Cowork"` / `"COWORK"` / `"cowork"` → `Cowork`（成品保留独立 `Cowork` 类型，不再折叠进 Standard）
- `"DeepResearch"` / `"DEEPRESEARCH"` / `"deepresearch"` → `DeepResearch`
- 其它任意字符串原样透传（`Other(raw)`），交给 Agent Registry 解析已注册的 Mode 或 Subagent；schema 中旧的固定 `enum` 数组已由种子补丁移除（`seams.json` `crates` 对 `session_control_tool.rs` / `session_message_tool.rs` 的条目）。

示例（创建一个走内置 `openlvpa-quant-conductor` 角色的新会话）：

```json
{
  "action": "create",
  "workspace": "E:/quant-research",
  "session_name": "rb-multi-level-quant",
  "agent_type": "openlvpa-quant-conductor"
}
```

### SessionMessage（向会话发消息或按类型新建会话）

源码：`session_message_tool.rs:371–399`。

- 给已有会话追加指令：`message`（唯一必填）+ `session_id`，**此时不要传 `agent_type`**。
- 新建会话并发首条消息：`message` + `workspace`（绝对路径）+ `session_name` + `agent_type`。其 `SessionMessageAgentType` 同样经种子补丁放开为任意字符串透传给 Registry（`seams.json` 对 `SessionMessageAgentType` 的替换与移除 `enum` 两处补丁）。

```json
{
  "workspace": "E:/quant-research",
  "session_name": "rb-15m-analyst",
  "agent_type": "openlvpa-quant-analyst",
  "message": "对 rb 主力 15m 级别做量价时空分析，拉取真实 K 线与 OI/delta，只给本级别分析，不给买卖指令。"
}
```

### AgentSpawn（在当前会话派生子 Agent 并后台执行）

源码：`src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/schema.rs:156–196` `agent_spawn_input_schema()`，`additionalProperties: false`。

| 参数 | 必填 | 约束 |
|:--|:--|:--|
| `agent_id` | 是 | 本次子实例短标识，正则 `^[a-z][a-z0-9_-]{0,31}$`（最长 32 字符），如 `"rb-15m"` |
| `agent_type` | 是 | `<available_agents>` 中精确类型标识，自定义角色填其 `id`/`name`，如 `"openlvpa-quant-analyst"` |
| `prompt` | 是 | 交给该子 Agent 的完整任务说明与数据边界 |
| `model_id` | 否 | `inherit` / `primary` / `fast` 或 `ai.models` 中已配置的模型 `id` |

`AgentSpawn` **没有 `subagent_type` 参数，也没有 `action` 参数**（带 `action`/`subagent_type` 的是 `schema.rs` 中另一内部形态 `regular_input_schema`，不是 `AgentSpawn` 的输入契约）。调用后子任务后台运行并返回 `bg_task_id`，用 `AgentWait` 等待结果、`AgentSendInput` 追加指令、`AgentList` 查看列表、`AgentControl` 控制运行；种子补丁同时放开了子代理类型白名单校验与 swarm 深度/节点数/兄弟派发限制（`seams.json` 对 `agent_collaboration/execution.rs` 与 `coordination_store.rs` 的条目），使自定义角色与嵌套军团派发不被上游硬编码门禁拦截。

```json
{
  "agent_id": "rb-15m",
  "agent_type": "openlvpa-quant-analyst",
  "prompt": "只分析 rb2605 在 15m 级别的量价时空状态：调用 mcp__openalgo__get_historical_data（symbol=rb2605, exchange=SHFE, interval=15m, bars=120）与相关研究工具，缺 OI/delta 如实标 null。输出趋势/量能/OI/delta/时空位置/关键位/失效条件，不给直接买卖指令。",
  "model_id": "inherit"
}
```

三者区别一句话：`AgentSpawn` 在当前主会话下派生受主会话协调的子智能体（轻量军团主力，`agent_type` 直接传 `openlvpa-quant-analyst` 等自定义 subagent 的 `id`）；`SessionControl` 创建/取消/列出独立顶层会话；`SessionMessage` 跨会话投递指令或新建会话后跑独立会话。新手引导可先切到 `openlvpa-quant-coach`（`kind: mode`）会话，由它拆解并用 `AgentSpawn` 直派 4 个 `subagent`。内置角色转换细节见 [OpenAlgo 原生转换映射](./openalgo-native-conversion.md)。

## 相关文档

- [OpenAlgo 原生技能、工具与 Agent 转换映射](./openalgo-native-conversion.md)
- [OpenAlgo stdio MCP 配置](./openalgo-mcp.md)
- [Agent 角色文件与提示词配置](./agent-roles-and-prompts.md)
- [多 Agent 量化交易全链路实操](./multi-agent-trading-workflow.md)
- [首次启动与 API Key](../getting-started/first-run-and-apikey.md)
- [免责声明与风险提示](../../DISCLAIMER.md)
