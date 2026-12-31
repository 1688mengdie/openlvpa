# 订单类型详解：市价、限价、SL、SL-M、产品与 GTT 触发单

> - 来源：`docs/userguide/11-order-types/README.md` 与 `docs/prompt/order-constants.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/11-order-types/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 1. 四种基础价格类型总览

OpenAlgo 普通下单（`/api/v1/placeorder`）的 `pricetype` 只取四个值：`MARKET`、`LIMIT`、`SL`、`SL-M`。

### 1.1 市价单 `MARKET`

- **行为**：按当前市场可成交价尽快成交，不需要传 `price`（传 `0`）。
- **适用**：追求立刻进出场、合约流动性好、对一两个最小跳动价格差不敏感的场景，或快速平仓。
- **风险**：剧烈波动或流动性稀薄时**滑点大**；交易所/券商的价格保护带或流动性不足也可能导致无法立即全部成交，所以发完仍要查订单状态。
- **示例**：

```json
{
  "apikey": "your-key",
  "strategy": "OrderTypeExample",
  "symbol": "SBIN",
  "exchange": "NSE",
  "action": "BUY",
  "quantity": "100",
  "pricetype": "MARKET",
  "product": "MIS"
}
```

### 1.2 限价单 `LIMIT`

- **行为**：只在指定价格或更优价格成交。买入限价 ≤ 指定价成交；卖出限价 ≥ 指定价成交。
- **示例**：现价 625，挂 `price: "620"` 买入 → 跌到 620 成交；若直接闪跌到 615，按撮合规则以 620 或更优价格成交（优先吃卖盘更低价）；若价格一直不跌到 620，订单保持 Pending 直至成交、撤单或收盘失效。
- **参数**：必须传 `price`，且价格应为合约最小跳动 `tick` 的整数倍。
- **适用**：想控制成本/出场价、挂单等回调或反弹、大单拆挂减少冲击。
- **风险**：行情一去不回头时**可能完全踏空**，需要监控和必要时改单/撤单。

```json
{
  "apikey": "your-key",
  "strategy": "OrderTypeExample",
  "symbol": "SBIN",
  "exchange": "NSE",
  "action": "BUY",
  "quantity": "100",
  "pricetype": "LIMIT",
  "price": "620",
  "product": "MIS"
}
```

### 1.3 止损限价单 `SL`（Stop-Loss Limit）

- **行为**：平时处于休眠挂单状态，当市场价格触及 **`trigger_price`（触发价）** 时，激活一张 **`price`（限价）** 的限价单进入订单簿排队。
- **两个价格的分工**：
  - `trigger_price`：决定「什么时候把单子激活发出去」。
  - `price`：决定「激活后最高/最低愿意按什么价格成交」。
- **买入止损方向惯例**：做多保护或向上突破追买时，`trigger_price` 相对方向设定；举例「现持多单成本 625，想在跌到 620 时止损离场」属于 SELL 方向保护：`action: "SELL"`, `trigger_price` 设如 `"620"`, `price` 设如 `"619.5"`（保护卖出下限）。
- **最大坑点**：激活后只是限价单，**不保证成交**！如果价格跳空直接穿过你的 `price` 区间（例如触发在 620，但瞬间跌到 618 挂单 619.5 卖不出），单子会挂在订单簿里无法成交，止损失败。因此触发价与限价之间要留出合理缓冲带，不能设成完全相等后又遇到高速跳空。

### 1.4 止损市价单 `SL-M`（Stop-Loss Market）

- **行为**：同样等价格触及 `trigger_price` 后激活，但激活后转成**市价单**立即去吃市场对手价。
- **参数**：传 `trigger_price`（`price` 可给 `"0"`），不需要限价 `price`。
- **对比 SL**：
  - `SL`：有最坏价格上限约束，但可能成交不了（剩仓风险）。
  - `SL-M`：优先保证触发后离场，但在跳空或流动性枯竭时实际成交价可能明显差于触发价（滑点风险）。
- **券商支持边界**：并非所有券商或交易所都开放 `SL-M`（部分市场对市价/止损市价有临时限制），不支持时券商或插件会返回明确错误，应退用 `SL` 并加缓冲，或改用本地条件监控 + `MARKET` 方案。

## 2. 产品类型（`product`）怎么选

| `product` | 名称 | 一般含义与风险 |
|---|---|---|
| `MIS` | Intraday（日内） | 使用日内杠杆/保证金优惠，券商通常会在收盘前强制自动平仓（square-off）；不适合想拿隔夜的仓位 |
| `NRML` | Normal（普通/隔夜） | 期货与期权的标准持仓产品，按全额/标准期货保证金占用，可隔夜持有（仍需满足券商隔夜风控） |
| `CNC` | Cash & Carry | 现货股票现金持有产品（上游印度现货语义），不涉及期货杠杆 |

注意：日内强制平仓时间按各交易所与券商规则执行（Analyzer 里的默认 square-off 时间也按交易所区分，见 `analyzer-mode.md`）。国内期货特定品种没有印度式 `MIS` 盘中强平惯例，下单前确认插件对该 `product` 的映射（映射到上期所/大商所投机套保标志等），实盘时以券商返回为准。

## 3. GTT（Good Till Triggered，长期有效触发单）

GTT 是独立于 `MARKET`/`LIMIT`/`SL`/`SL-M` 的**持久触发工作流**：单子不是马上进交易所订单簿，而是存在触发条件，满足条件后才触发发单。

- 支持单触发或 OCO（一取消另一，常用于止盈+止损二选一）触发（具体取决于接口与券商）。
- 查询与管理入口在 **Orderbook 页面的 GTT 标签页**：显示活跃触发（active）以及已触发/已取消的历史记录（triggered/cancelled）。
- **Analyzer 模拟**：支持模拟 GTT 触发——用实时最新价（LTP）判断是否触发，触发后在模拟账本下一张模拟订单。
- **实盘可用性取决于券商插件**：上游核实 GTT 挂单能力门当前只在 **Dhan 和 Zerodha** 开放，其他不支持券商走 `/api/v1/placegttorder` 会由服务能力门返回 **HTTP 501**。在 OpenLVPA 国内数据源上，不要假设支持 GTT，调用前先确认插件能力。
- `semi_auto` 模式下：`placegttorder` 可进入 Action Center 审批，但改 GTT、撤 GTT 等破坏性操作在 `semi_auto` 实盘模式下被服务直接拦截。

## 4. 下单前四个自问

1. 我要的是「立刻成交」（MARKET/SL-M 触发后）还是「价格优先、宁可不成交」（LIMIT/SL）？
2. 如果是止损，`trigger_price` 和 `price` 有没有设反？（卖出止损触发价通常应高于或等于激活后的卖出限价下限，检查买卖方向与现价高低关系，以券商校验为准）。
3. 这个价格是不是 `tick size` 的整数倍？数量是不是整数手？
4. 下完单去订单簿确认状态了吗？限价/止损单触发前显示 Pending/Rejected 是常态，不是接口坏了。
