<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/openscript 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# OpenScript 策略形态与运行边界

## 1. Study 与 Strategy 先选一个，不是开关参数

```text
study("Bollinger bands", overlay = true)       // 只画图；没有 pos，也不能下单
strategy("Breakout", overlay = true, qty = 1)  // 策略；可以下单，也可以 plot
```

- `study()` 文件里写 `pos`、`buy`、`sell`、`close(tag)` 或 `order.*` 直接报 `OS7001`。
- 如果用户既要画图又要交易，写 `strategy()`——策略同样能 `plot`/`fill`。只有 `study` 能作为普通指标加进 `/charts` 指标列表；策略从 Scripts/Strategies 面板运行或部署。
- 0.8.0 起 `/charts` 支持 study 按每根 bar 计算颜色给色带染色（如 `shade ? aqua : none`），也支持多个 `table` 各自放不同 `position` 角落（两个表格同角落会叠在一起）。
- `table` 写超出声明行列的单元格能通过编译，但在写入的那根 bar 运行时抛 `OS4008`（报行、列与网格形状），声明表格尺寸要与实际写入一致。

## 2. 七种典型形态与对应决策

| 需求 | 参考示例（见 `examples.md`） | 必须做的决策 |
|:--|:--|:--|
| 只做多 | `long-only` | 什么时候离场（没有反向空仓可翻） |
| 只做空 | `short-only` | 对称离场条件；回测不模拟融券借货成本与召回 |
| 多空反手（stop and reverse） | `stop-and-reverse` | 反手单的数量如何覆盖旧仓 |
| 带止损止盈 | `stop-and-target` | 止损/目标距离，以及由风险金额算手数（**仅回测**，服务端拒 `order.bracket`） |
| 日内交易收盘前平仓 | `intraday-session` | 进场窗口不等于交易所全天 session（`session.isLastBar` 服务端拒启） |
| 纯画图指标 | `study-bands` | 确认是否本就不该下单 |
| 跨周期均线交叉 | `mtf-ema-crossover` | 均线跑在哪个周期上、粗周期 bar 何时算确认 |

### 只做多（Long only）

```text
if crossUp(fast, slow) and pos.isFlat
    buy(qty = lots, tag = "Long")

if crossDown(fast, slow) and pos.isLong
    close(tag = "Long")
```

- 进场查 `pos.isFlat`，出场查 `pos.isLong` 而不是 `not pos.isFlat`：避免逻辑意外持空时被多头离场条件平掉。
- `close(tag = ...)` 带的是**开仓时同一个 tag**：只平该 tag 开的那部分仓位。加一个 `tag` 对应的订单从没下过，编译报 `OS7016`（例如没下过 `"Square off"` 的单却写 `close(tag = "Square off")`）。要平整腿全部持仓而不按 tag 区分时用无参 `close()`。

### 只做空（Short only）

```text
if crossDown(close, upper) and pos.isFlat
    sell(qty = lots, tag = "Short")

if crossUp(close, mid) and pos.isShort
    close(tag = "Short")
```

均值回归做空通常在回到中轨 `mid` 时离场，而不是死等对面下轨。注意回测模型不含融券成本、可借券检查或强制召回；对现货递延做空结果会偏乐观。

### 反手（Stop and reverse）

```text
buy(qty = lots + abs(pos.size), tag = "Up")    // 一张单：先平旧仓再开新仓，目标净仓 lots
// 或
order.reverse()                                // 两张单：新仓数量等于旧仓原数量
```

- 两者只在当前持仓恰好等于 `lots` 时结果一致。若中途加仓过或用户改了 `lots` 输入，`order.reverse()` 延续旧仓手数，而 `lots + abs(pos.size)` 强制回到目标 `lots`。想清楚要哪句话再选。
- 必须守卫首根 bar：`not bar.isFirst`，否则第 0 根没有 `[1]` 历史，翻转判断可能误成立并在回测第一根就开仓。

### 止损止盈与按风险算手数（仅回测形态）

```text
order.bracket("Break", loss = stopDistance, profit = targetDistance)
units = max(1, floor(risk / stopDistance))
```

- 止损止盈**挂在入场同一根**，不要等下一根再挂——中间隔一根的跳空风险没有保护。
- `order.bracket` 的参数是 `loss` 与 `profit`（**距入场价的价格距离**，单位是标的价格点），不是 `stop`/`target` 参数名（写错报 `OS3002`）。
- `order.qtyForRisk` 是 planned 未实现函数，调用报 `OS2020`；按风险算手数就手写除法 `floor(risk / stopDistance)`。
- 要在服务端实盘/模拟部署运行的策略**不能用 `order.bracket` 或 `exit`**。改为在每根 bar 自己判断价格是否触及止损/目标位，触及则调用 `close(tag = ...)` 或 `close()`。

### 日内收盘前平仓：两个时钟不要混

```text
canEnter = session.isIn("0925-1500")   // 脚本自己规定的进场窗口
if session.isLastBar                   // 标的计划 session 的最后一根 bar（值，不是函数）
    close()
```

- `session.isIn` 参数格式是 `"HHMM-HHMM"`，可带 `:12345` 星期后缀（1=周一…7=周日），如 `"0925-1500:12345"`。结束早于开始表示跨午夜窗口。拼写不合法（如 `"925-1500"` 或 `":8"`）**也能编译**，只是每根 bar 结果都是缺失（假），导致永不进场且无任何报错。
- `session.isLastBar` 是值不是函数，写 `session.isLastBar()` 报 `OS2010`。它在计划 session 的最后一根成立（即使当天提前收市），不依赖收盘后再冒出一根新 bar。
- **服务端 runner 不支持 `session.isLastBar`**。部署到服务端运行的日内策略改为按脚本时钟平仓，放在逻辑最前面并无条件执行（空仓时 `close()` 不发单，不需要加 `pos.isFlat` 判断）：
  ```text
  if not session.isIn("0915-1515")
      close()
  ```
- `session.isFirstBar` 本身是服务端唯一支持的 session 布尔事实，但若交易所日历没有该 session 记录也会被拒。

## 3. 当前版本未实现（planned，调用报 `OS2020`）的能力

- 运行中读自身净值/回撤/胜率等：`pos.equity`、`pos.netProfit`、`pos.maxDrawdown`、`pos.winRate`、`pos.profitFactor`、`pos.tradeCount`、`pos.openProfit`、`pos.maxProfit`、`pos.maxLoss`、`pos.entries`、`pos.barsHeld`、`pos.entryTime` 等。
- 多腿组合声明：全部 `leg.*` 未实现；写 `leg = ...` 参数报 `OS3023`。多腿期权结构应使用 OpenAlgo `/strategy` 模块（MCP 侧可用 `place_options_multi_order` 接口，但仍须风控与人工确认）。
- 查询订单状态：`order.status`、`order.filled`、`order.avgFill`、`order.working`、`order.id`、`order.modify`、`order.oco`、`order.pending`、`order.rejection` 均未实现。
- 移动止损指令 `leg.trail` 未实现；跟踪止损只能每根 bar 自己算线位再判断 `close`。
- 账本规则 `book.*`（`book.dailyLoss`、`book.squareOffAtExpiry`、`book.exitAt` 等）全部未实现。

## 4. 服务端部署运行器（server runner）拒启清单

策略部署到合约上后跑在服务端 Python runner 而非浏览器图表里。以下写法**在 `/charts` 能编译、能回测，但 Start 时直接拒绝启动**并在运行日志写原因：

1. `exit` 与 `order.bracket`：runner 不能把止损和目标作为单张附加单发出，拒绝裸发入场。
2. `session.isLastBar` 以及除 `session.isFirstBar` 外的 session 状态。改用 `session.isIn` 窗口时钟。
3. `req.symbol`（读取其它合约）：runner 不提供其它标的 bar，报 `OS6006`。
4. 策略里的 `draw.*` 绘图对象或 `table` 表格：runner 不提供该能力，报 `OS6006`（普通 `plot`、`fill` 与 `signal` 标记允许）。
5. 按现金金额或净值百分比计算的数量（`qtyType` 非 `units` 或 `lots`）：runner 只发整数单位或手数。
6. `product = "overnight"` 而部署设置未显式选产品：部署时显式选 `CNC`、`NRML` 或 `MIS`。
7. 读取非部署周期整数倍的盘中周期：比部署周期粗且非整数倍报 `OS6015`，更细报 `OS6002`。运行日志只给代码不给具体周期名，且「重新保存脚本」的提示解决不了问题，必须改脚本周期或改部署周期。
8. `req.timeframe` 的图表兼容问题：0.9.0 中比图表细且能整除图表周期的写法如 `"1m"` 配在 5m 图上，在 `/charts` 实时图上可能因拼写与 base 相同而不拉取而全缺失（`req.error` 有记录），而写成纯分钟数 `"1"` 会正常拉取；回测则会正常拉取。部署到服务端时仍要求目标周期是部署周期整数倍。

## 5. 接近资金前的四步检查

1. **编译通过**：只代表编译器接受源码，一根 bar 未跑。
2. **`/charts` 回测（Run on chart）**：读交易明细表而非只看权益曲线；检查是否存在 `"lookahead"` 读取（`OS8005` 警告）——它让策略在粗周期第一根 bar 就拿到该粗周期最终收盘价，实盘不可能提前知道。
3. **Analyzer 模拟模式（Sandbox）运行**：确认全局 Analyzer 开关处于模拟档，观察实际发出的委托与期望信号是否一致。脚本的下单目的地由平台 Analyzer/Live 开关决定，同一编译产物既可进 Sandbox 也可进实盘券商。
4. **实盘最小手数**：只有模拟验证无误且用户明确授权后进行。运行期间若全局 Analyzer/Live 目的地发生切换，runner 会拒发下一笔订单并停止运行，要求人工核对持仓与模式。

### 生命周期按钮速记

- **Pause**：停止运行进程，保留已有持仓。
- **Stop（Close and stop）**：平掉本部署持仓并停止进程。
- **Remove**：仅删除已停止部署的配置与调度，不平仓。
- 关闭浏览器/刷新页面不会停止服务端已部署策略；修改 `inputs` 后须重启部署生效。
