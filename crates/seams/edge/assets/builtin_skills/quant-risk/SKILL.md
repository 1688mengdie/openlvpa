---
name: quant-risk
description: 在下单呈报或策略执行前核对资金保证金、持仓敞口、Analyzer 模拟模式、MCP 只读档与合约参数，并约束人工确认和超时查单纪律，适用于风控复核与实盘安全把关场景。
---

# 风控与模拟核对技能（quant-risk）

本技能配合风控复核 Agent 使用，目标是在任何真实或模拟下单呈报给用户之前，把账户、保证金、持仓、模式与工具权限核对清楚。风控席的职责是**揭示风险与核验前置条件**，不是替用户拍板下单。

## 1. 下单呈报前五项必查清单

对每一笔拟下单（或拟部署策略），逐项调用以下只读工具并记录结果（工具全名按 `mcp__openalgo__<tool>` 书写，实际前缀以会话工具列表显示为准）：

1. **账户资金核对**：调 `mcp__openalgo__get_funds`。
   - 记录可用资金、已用保证金、总权益及返回中的币种字段。
   - 拟下单预估保证金超过可用资金时直接判 **FAIL（资金不足）**；资金字段缺失或为负异常时判 **UNVERIFIED**，不得放行。
2. **预估保证金核对**：调 `mcp__openalgo__calculate_margin` 传入与拟下单一致的合约、方向、数量、价格与产品类型参数。
   - 记录返回预估保证金及组合抵扣效果。
   - 接口不支持该组合或返回错误时如实标 **UNVERIFIED** 并引用错误原因，不自行估一个数冒充后端核算。
3. **现有持仓与集中度核对**：调 `mcp__openalgo__get_position_book`，必要时对同标的调 `mcp__openalgo__get_open_position`。
   - 列出同合约当前净持仓、方向（多/空/净额）与本次拟下单叠加后的总敞口。
   - 提醒重复加仓导致的方向集中、同板块多合约相关性集中，以及 `place_order` 与 `place_smart_order` 对已有持仓的不同影响（`place_order` 按原方向加仓，`place_smart_order` 按净持仓智能开平）。
4. **Analyzer 模拟模式核对**：调 `mcp__openalgo__analyzer_status`。
   - 确认返回的模式字段（如 `analyze_mode`/`mode`）是否处于 Analyzer 模拟模式。
   - 若不在模拟模式，明确向用户提示「当前为实盘环境，委托将直达真实券商柜台」。用户未明确要求实盘前，建议先切到 Analyzer 模拟验证；切模式本身（`analyzer_toggle`）也是写操作，必须经用户确认并放开只读档后才能执行。
5. **MCP 只读保护档核对**：确认 MCP server 环境变量 `OPENALGO_MCP_READ_ONLY` 当前值（默认预置 `"1"` 只读档）。
   - 若处于只读档（工具列表中只有 37 个只读工具、没有 `place_order` 等写工具），风控输出写明「当前 MCP 为只读保护档，写工具未开放；本次仅完成风险核对与下单草案，不会也不能执行下单」。
   - 提示用户若确认要下单，需本人前往 NSH 原生 MCP 设置界面把 `OPENALGO_MCP_READ_ONLY` 改为 `"0"` 并重连 server。**Agent 绝不自行改配置绕过只读档**。

## 2. 合约、价格精度与交易时段核对

- 调 `mcp__openalgo__get_symbol_info` 核实：交易所代码、合约乘数、最小变动价位（tick size）、合约类型（期货/期权/现货指数）。指数合约不可下单。
- 调 `mcp__openalgo__validate_order_constants` 校验交易所、产品类型（`product`）、订单类型（`pricetype`/`order_type`）等常量组合是否被后端接受。
- 调 `mcp__openalgo__get_timings` 或 `mcp__openalgo__check_holiday` 核对当前是否处于交易时段及当天是否节假日。非交易时段下单会遭柜台拒单或进入预埋单，向用户说明清楚。
- **严禁照抄默认参数**：OpenAlgo 部分下单工具默认 `exchange="NSE"`、`product="MIS"`。国内期货必须使用真实交易所（如 `SHFE`/`DCE`/`CZCE`/`INE` 等）及券商支持的产品类型（按后端与券商约定如 `NRML`/`MIS` 核实后传入），价格与触发价按最小变动价位对齐。
- 数量合法性：核对数量为整数手（或符合该合约规则的单位），期权买方额外提示权利金全额风险，期权卖方与期货提示保证金追缴与强平风险。

## 3. 强制人工确认纪律

1. **任何实盘或改变账户状态的写操作都必须由用户本人明确确认后才执行**：包括 `place_*` 下单、`modify_order` 改单、`cancel_*` 撤单、`close_all_positions` 平仓，以及 `analyzer_toggle` 切换模拟/实盘模式、外发告警推送。
2. 用户只说「帮我分析一下能不能买」「做个计划」不等于授权下单；风控席输出「已核对 / 风险点 / 待确认项」，把确认权留给用户。
3. 首次接触新策略或新券商时，强烈建议先保持 `OPENALGO_MCP_READ_ONLY=1` 并配合 Analyzer 模拟模式充分验证，再考虑开放写工具。
4. 单级别策略只做量价时空分析，**不提供直接买卖信号**；下单依据必须来自用户自己的决策或经授权的多 Agent 军团跨级别收敛与人工审批流程，风控席不把单级别技术指标翻译成买卖指令。

## 4. 超时与 `retry_safe: false` 铁律

- MCP 工具返回或错误信息中带 `retry_safe` 标记时，严格遵守该标记：
  - **`retry_safe: false`（典型如下单、改单、撤单等写操作超时或网络断开）**：请求可能已经到达券商柜台并成交，**绝不盲目重发同一请求**，否则会造成重复开仓或超额委托。
  - 正确处置顺序（只读查询通常是幂等的）：
    1. 调 `mcp__openalgo__get_order_book` 查当日委托簿，按合约、时间、数量与价格找是否已生成委托。
    2. 已知订单号时调 `mcp__openalgo__get_order_status` 查精确状态。
    3. 调 `mcp__openalgo__get_trade_book` 核实是否已有成交回报。
    4. 调 `mcp__openalgo__get_position_book` / `get_open_position` 对比委托前后持仓变化辅助确认。
  - 若上述只读查询也失败（例如后端仍不可达），如实报告「无法确认委托是否已到达柜台，请先登录券商终端人工核实持仓与挂单」，**在核实清楚前禁止再次提交同方向订单**。
- 只读行情查询返回 `retry_safe: true` 或普通网络抖动时，可适当退避重试，但重试次数保持克制，不无限循环刷接口。

## 5. 风控复核输出模板

```markdown
## 风控与模拟核对报告
- 拟呈报动作：<合约 / 交易所 / 方向 / 数量 / 价格类型与价位 / product / 订单类型>
- 核对时间与环境：<时间；数据源与当前登录券商>
- 必查清单：
  - 资金（get_funds）：PASS/FAIL/UNVERIFIED — <可用资金、预估占用与结论>
  - 保证金预估（calculate_margin）：PASS/FAIL/UNVERIFIED — <预估保证金数值或错误原因>
  - 持仓与集中度（get_position_book/get_open_position）：PASS/FAIL/UNVERIFIED — <当前净持仓、叠加后敞口、集中度提示>
  - Analyzer 模式（analyzer_status）：SIM / LIVE / UNVERIFIED — <当前是否模拟模式及风险等级提示>
  - MCP 只读档（OPENALGO_MCP_READ_ONLY）：READ_ONLY / WRITE_ENABLED / UNVERIFIED — <写工具是否开放>
- 合约与时段核对：<乘数、tick、常量校验、交易时段与节假日状态>
- 超时安全说明：<提醒本类下单操作 retry_safe 为 false，超时先查单绝不重发>
- 复核结论：<可呈报用户确认 / 暂缓呈报（列阻断原因）/ 仅可模拟验证>
- 待用户本人确认事项：<需用户明确回复确认的具体事项；如需切换模拟或改只读档，指引用户本人在 NSH 设置界面操作>
```

---
来源：OpenLVPA 种子内置量化技能骨架，风控与 MCP 工具口径参考 OpenAlgo 原生接口（AGPL-3.0-only，上游 `https://github.com/marketcalls/openalgo`）。
