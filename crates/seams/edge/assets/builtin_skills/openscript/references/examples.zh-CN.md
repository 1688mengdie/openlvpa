<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/openscript 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# OpenScript 七个已验证示例（中文注释合辑）

以下 7 个完整脚本对应上游 `openalgo-script@0.9.0` 已验证可编译的示例，注释已中文化并精简。**全部都需要在 OpenAlgo `/charts` 的 OpenScript 编辑器中粘贴并按 `Ctrl+S` 编译保存**，才会生成运行所需的 `<name>.oscript.program.json`。

## 1. `study-bands`：纯画图指标（Study，不持仓不下单）

要点：前 `len-1` 根 `sma`/`stdev` 预热期返回缺失（`none`），布林带自然断开而不画在 0 轴；`plot` 返回句柄供 `fill` 使用（传标题字符串报 `OS3020`）；想按条件隐藏填充色，把颜色参数写成 `shade ? aqua : none`，不要把 `plot`/`fill` 放进 `if`（报 `OS3006`）。

```text
version 1
len = input(20, "Length", min = 2, max = 500)
mult = input(2.0, "Width", min = 0.1, max = 10)
shade = input(true, "Shade between the bands")

study("Deviation bands", overlay = true, precision = 2)

mid = sma(close, len)
width = stdev(close, len) * mult
upper = mid + width
lower = mid - width

plot(mid, "Mean", gray)
top = plot(upper, "Upper", aqua, width = 2)
bottom = plot(lower, "Lower", aqua, width = 2)
fill(top, bottom, shade ? aqua : none, opacity = 0.08)
```

## 2. `long-only`：只做多（在仓或空仓，绝不做空）

要点：进场守卫 `pos.isFlat` 保证幂等（不会越加越多），离场守卫 `pos.isLong`；`close(tag = "Long")` 只平 `"Long"` 开的仓。

```text
version 1
fastLen = input(10, "Fast length", min = 1, max = 200)
slowLen = input(30, "Slow length", min = 1, max = 500)
lots = input(1, "Quantity", min = 1)

strategy("Long only cross", overlay = true, qty = lots)

fast = ema(close, fastLen)
slow = ema(close, slowLen)

plot(fast, "Fast", aqua, width = 2)
plot(slow, "Slow", orange, width = 2)

if crossUp(fast, slow) and pos.isFlat
    buy(qty = lots, tag = "Long")

if crossDown(fast, slow) and pos.isLong
    close(tag = "Long")
```

## 3. `short-only`：只做空（均值回归上轨反手向下，回中轨平仓）

要点：`sell` 开空、`close` 平空；守卫分别是 `pos.isFlat` 与 `pos.isShort`（从多头示例复制只改函数名却忘了改守卫，会出现只开不平）。预热期 `crossDown` 因参数缺失而不触发，无需额外守卫。

```text
version 1
len = input(20, "Length", min = 2, max = 500)
mult = input(2.0, "Band width", min = 0.1, max = 10)
lots = input(1, "Quantity", min = 1)

strategy("Short only fade", overlay = true, qty = lots)

mid = sma(close, len)
width = stdev(close, len) * mult
upper = mid + width

plot(mid, "Mean", gray)
plot(upper, "Upper", red, width = 2)

if crossDown(close, upper) and pos.isFlat
    sell(qty = lots, tag = "Short")

if crossUp(close, mid) and pos.isShort
    close(tag = "Short")
```

## 4. `stop-and-reverse`：多空反手（常驻场内）

要点：`supertrend(factor, atrLen)` 返回 `[line, direction]`，**方向 `-1` 代表上涨、`1` 代表下跌**。`lots + abs(pos.size)` 一张单完成平旧开新并锁定目标手数 `lots`。`not bar.isFirst` 防止第 0 根因无前值而误反手。注意此反手逻辑本身在服务端 runner 可用。

```text
version 1
atrLen = input(10, "ATR length", min = 1, max = 200)
factor = input(3.0, "Factor", min = 0.1, max = 20)
lots = input(1, "Quantity", min = 1)

strategy("Stop and reverse", overlay = true, qty = lots)

s = supertrend(factor, atrLen)
band = s[0]
dir = s[1]
isLong = dir < 0

turnedUp = not bar.isFirst and isLong and not isLong[1]
turnedDown = not bar.isFirst and not isLong and isLong[1]

plot(bar.isFirst ? none : band, "Supertrend", isLong ? lime : red, width = 2)

if turnedUp
    buy(qty = lots + abs(pos.size), tag = "Up")

if turnedDown
    sell(qty = lots + abs(pos.size), tag = "Down")
```

## 5. `intraday-session`：日内交易（进场窗口 + 收盘强平）

要点：`window` 默认 `"0925-1500"` 是脚本自定的进场窗口（格式 `HHMM-HHMM`，星期 1=周一…7=周日），不等于交易所 session。`session.isLastBar` 是值不是函数（加 `()` 报 `OS2010`），且**服务端 runner 拒启**——部署到服务端时把下面那段 `if session.isLastBar` 换成文件开头注释里的时钟版本：

```text
if not session.isIn("0915-1515")
    close()
```

`close()` 不带 tag 平掉全部持仓，空仓时调用不发任何单，无需先判 `pos.isFlat`。完整 `/charts` 回测版如下：

```text
version 1
fast = input(9, "Fast length", min = 1, max = 200)
slow = input(21, "Slow length", min = 2, max = 400)
window = input("0925-1500", "Entry window")
lots = input(1, "Quantity", min = 1)

strategy("Intraday crossover", overlay = true, qty = lots)

fastLine = sma(close, fast)
slowLine = sma(close, slow)

plot(fastLine, "Fast", aqua, width = 2)
plot(slowLine, "Slow", orange, width = 2)

canEnter = session.isIn(window)
goLong = crossUp(fastLine, slowLine) and canEnter
goShort = crossDown(fastLine, slowLine) and canEnter

// 部署到服务端 runner 时，将下两行替换为：if not session.isIn("0915-1515") / close()
if session.isLastBar
    close()

if goLong and not pos.isLong
    buy(qty = lots + abs(pos.size), tag = "Long")

if goShort and not pos.isShort
    sell(qty = lots + abs(pos.size), tag = "Short")
```

## 6. `stop-and-target`：突破入场 + 止损止盈距离 + 按风险算手数（仅回测用）

要点：`highest(high, 20)[1]` 取**本根之前**的 20 根最高点（不加 `[1]` 含本根永远突破不了）。`order.qtyForRisk` 未实现（`OS2020`），手数手算 `max(1, floor(risk / stopDistance))`。`order.bracket` 的 `loss`/`profit` 是**价格距离**（不是价格绝对值），必须在入场同根挂上。⚠️ **`order.bracket` 会被服务端部署 runner 拒启，只能 `/charts` 回测**；要部署请改为每根 bar 自己判断止损止盈价位并 `close(tag = "Break")`。

```text
version 1
atrLen = input(14, "ATR length", min = 1, max = 200)
stopMult = input(2.0, "Stop, in ATRs", min = 0.1, max = 10)
targetMult = input(3.0, "Target, in ATRs", min = 0.1, max = 20)
risk = input(2000, "Risk per trade", min = 1)

strategy("Risk sized breakout", overlay = true, qty = 1)

span = atr(atrLen)
priorHigh = highest(high, 20)

plot(priorHigh, "20 bar high", orange)

broke = close > priorHigh[1]

if broke and pos.isFlat
    stopDistance = span * stopMult
    targetDistance = span * targetMult
    units = max(1, floor(risk / stopDistance))
    buy(qty = units, tag = "Break")
    order.bracket("Break", loss = stopDistance, profit = targetDistance)
```

## 7. `mtf-ema-crossover`：跨周期 EMA 交叉研究指标（Study，适合 5m 图）

要点：`ema` 写在 `req.timeframe(...)` **内部**，算的是 15m / 1h 自己 K 线的均线；默认 `mode = "confirmed"` 只读已收盘粗周期值，不重绘、不偷看未来。预热需约 20 根小时线（约三个交易日）才有交叉。`var` 记住交叉价位与方向，`signal` 画标签（`at`/`shape`/`color` 须为固定值，颜色直接写字面量或 input），超过 `levelBars` 根后画 `none` 隐藏阶梯线以免压扁价格坐标。跨周期读取若部署到服务端须满足整倍数约束；细周期读取如遇 `"1m"` 拼写不拉取问题可写裸分钟数 `"1"`。

```text
version 1
fastTf    = input("15m", "Fast timeframe", kind = "interval")
fastLen   = input(20, "Fast EMA length", min = 1, max = 500)
slowTf    = input("1h", "Slow timeframe", kind = "interval")
slowLen   = input(20, "Slow EMA length", min = 1, max = 500)
showLevel = input(true, "Show the last crossing level")
levelBars = input(75, "Crossing level length, in bars", min = 1, max = 5000)

study("MTF EMA crossover", overlay = true, precision = 2)

fastEma = req.timeframe(fastTf, ema(close, fastLen))
slowEma = req.timeframe(slowTf, ema(close, slowLen))

plot(fastEma, "Fast EMA", aqua, width = 2, style = "step")
plot(slowEma, "Slow EMA", orange, width = 2, style = "step")

bullish = crossUp(fastEma, slowEma)
bearish = crossDown(fastEma, slowEma)

var crossLevel: number = none
var side = 0
var sinceCross = 0
sinceCross = sinceCross + 1

if bullish
    crossLevel = slowEma
    side = 1
    sinceCross = 0
    signal("BUY " + text(slowEma, 2), color = lime, at = "below", shape = "label")

if bearish
    crossLevel = slowEma
    side = -1
    sinceCross = 0
    signal("SELL " + text(slowEma, 2), color = red, at = "above", shape = "label")

plot(showLevel and sinceCross < levelBars ? crossLevel : none, "Last crossing level",
     color = side > 0 ? lime : red, width = 1, style = "step")
```
