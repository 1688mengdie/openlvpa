<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/openscript 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# OpenScript 内建库完整名录（对齐 `openalgo-script@0.9.0`）

来源编译器共定义 **350 个名称、分 13 组，另有 19 种颜色常量**。其中 **95 个在本版本标记为 planned（未实现）**，在下方明确列出——调用它们一律报 `OS2020`，即使自动补全或文档里能看到名字。名字出现在本清单不代表已实现，写代码前核对本页的「未实现」清单。

## 预热期（Warmup）读法

有状态函数在攒够历史之前返回缺失（`none`）。`sma(close, 20)` 在第 0～18 根缺失、第 19 根（索引 `len - 1`）首次出值。缺失会传播（对缺失做算术仍是缺失，**不是 0**），所以预热期内的比较与信号自然不触发；除非原逻辑明确要求填 0，不要用 `orElse` 提前填数。下表「首值 bar」一栏中的 `bar 0` 表示从第一根起就有值（无预热）；`n/a` 表示该名称本版本未实现。

### 未实现的 95 个名称（`planned`，调用即报 `OS2020`）

- **裸名 17 个**：`coppock`、`cvd`、`fisher`、`gradient`、`hsl`、`kama`、`klinger`、`massIndex`、`notify`、`nvi`、`pvi`、`rvi`、`timeClose`、`vidya`、`volumeProfile`、`zigzag`、`zlema`
- **`chart.`（4）**：`chart.expiry`、`chart.isReplay`、`chart.optionType`、`chart.strike`
- **`session.`（6）**：`session.barIndex`、`session.endTime`、`session.isHoliday`、`session.isOpen`、`session.nextOpen`、`session.startTime`
- **`date.` / `math.` / `str.`（6）**：`date.add`（1 个）、`math.cosh`、`math.sinh`、`math.tanh`（3 个）、`str.format`、`str.match`（2 个）
- **`pos.`（14）**：`pos.barsHeld`、`pos.entries`、`pos.entryTime`、`pos.equity`、`pos.isShared`、`pos.maxDrawdown`、`pos.maxLoss`、`pos.maxProfit`、`pos.netProfit`、`pos.openProfit`、`pos.openProfitPercent`、`pos.profitFactor`、`pos.tradeCount`、`pos.winRate`
- **`order.`（13）**：`order.avgFill`、`order.filled`、`order.id`、`order.modify`、`order.oco`、`order.pending`、`order.qtyForCash`、`order.qtyForEquityPercent`、`order.qtyForRisk`、`order.rejection`、`order.roundToLot`、`order.status`、`order.working`
- **`leg.`（19 全部未实现）**：`leg.avgPrice`、`leg.enter`、`leg.entryTime`、`leg.exchange`、`leg.exit`、`leg.expiry`、`leg.fixed`、`leg.isOpen`、`leg.product`、`leg.profit`、`leg.relative`、`leg.size`、`leg.stop`、`leg.stopPrice`、`leg.strike`、`leg.symbol`、`leg.target`、`leg.targetPrice`、`leg.trail`
- **`book.`（14 全部未实现）**：`book.dailyLoss`、`book.dayProfit`、`book.direction`、`book.enter`、`book.entryWindow`、`book.exit`、`book.exitAt`、`book.isOpen`、`book.lockProfit`、`book.profit`、`book.squareOffAtExpiry`、`book.stop`、`book.target`、`book.trailStopsToEntry`
- **`req.`（2）**：`req.candle`、`req.events`

核对总数：17 + 4 + 6 + 6 + 14 + 13 + 19 + 14 + 2 = **95**。

## 一、裸名（Bare names，171 个，其中 17 个未实现已在上面列出）

### 行情基础序列与数据（全部 `bar 0` 首值）

`open`（开盘）、`high`（最高）、`low`（最低）、`close`（收盘，形成中 bar 为最新价）、`hl2`（`(high+low)/2`）、`hlc3`（典型价 `(high+low+close)/3`）、`hlcc4`（收盘加权 `(h+l+2c)/4`）、`ohlc4`（`(o+h+l+c)/4`）、`volume`（成交量，宿主不给则缺失）、`oi`（未平仓持仓量，宿主不给则缺失）、`trueRange`（含跳空的真实波幅）、`input`（声明参数输入）。

### 交易与图表声明（`bar 0`）

- 下单与策略：`buy`（按量加多/开多）、`sell`（按量加空/开空）、`close`（平掉仓位或指定 tag 仓位）、`exit`（按调用点设腿止损/目标，服务端 runner 拒启）、`cancel`（撤未成委托）、`cancelAll`（撤本策略全部未成委托）。
- 声明与绘图：`plot`（画序列，返回句柄）、`plotCandles`（画 K 线状输出）、`fill`（在两 plot 句柄间填色）、`level`（面板固定水平参考线）、`table`（声明角落地表格）、`cell`（写单元格）、`clear`（清空表格单元格）、`background`（整列背景色）、`barColor`（重染蜡烛颜色）、`signal`（命名标记，本根触发）。
- 提示与日志：`alert`（在本根触发命名告警）、`print`（带 bar 时间写入脚本日志）。
- 输入与转换：`isNone`（是否缺失）、`toBool`（`none`→`false`、布尔原样，拒绝数字）、`toNumber`（字符串转数字，解析失败为 `none`）、`text`（转字符串，`text(none)` 为 `"none"`）、`time`（bar 开盘 UTC 毫秒时间戳）、`orElse`（`x` 缺失时取 `fallback`）。

### 数学、颜色与标量（`bar 0`）

`abs`（绝对值）、`ceil`（向正无穷取整）、`floor`（向负无穷取整）、`trunc`（向零截断）、`round`（四舍五入，半数远离零）、`roundToStep`（按 `step` 取整）、`roundToTick`（按合约 tick 取整，`chart.tickSize` 缺失时为 `none`）、`clamp`（夹在区间内）、`min`（两值取小）、`max`（两值取大）、`pow`（`x^y`，非有限实数为 `none`）、`sqrt`（平方根，负数得 `none`）、`exp`（自然指数）、`log`（自然对数，≤0 得 `none`）、`log10`（常用对数）、`mod`（向下取整余数，符号跟 `b`，`b=0` 得 `none`）、`sign`（`-1/0/1`）、`rgb`（0–255 不透明色）、`rgba`（带 0–1 alpha 颜色，`withAlpha` 同色指定 alpha 值 0–1）、`alpha`（读颜色 alpha 0–1）、`fade`（透明度百分比，`100` 为全透明不可见）、`mix`（两色按 `weight` 0→`a`、1→`b` 混合）。另 `mod` 的 `b` 为 0 返回 `none`。

### 数组操作（均 `bar 0`）

`size`（长度）、`element`（读下标 `i`）、`set`（写下标 `i`）、`push`（末尾追加）、`pop`（弹出末元素）、`shift`（弹出首元素）、`unshift`（头部插入）、`insert`（下标 `i` 前插入）、`remove`（删除并返回下标 `i` 元素）、`slice`（`from` 含、`to` 不含切片）、`copy`（独立拷贝）、`reverse`（原地逆序）、`sort`（原地排序，`"asc"`/`"desc"`）、`indexOf`（首个下标，找不到 `-1`）、`arrayEqual`（逐元素比较是否相等；`==` 是引用相等）。

### 均线、通道与趋势（有状态）

| 名称 | 含义 | 首值 bar |
|:--|:--|:--|
| `sma` | 简单算术均线 | `len - 1` |
| `ema` | 指数均线（权重 `2/(len+1)`，首 `len` 值 SMA 播种） | `len - 1` |
| `rma` | 平滑均线（权重 `1/len`，SMA 播种） | `len - 1` |
| `wma` | 线性加权均线（最新权重 `len`） | `len - 1` |
| `vwma` | 成交量加权均线 | `len - 1` |
| `swma` | 固定 4 根对称权重 1,2,2,1 / 6 | `3` |
| `hma` | Hull 加权均线，滞后更小 | `len + round(sqrt(len)) - 2` |
| `dema` | 双重指数均线 | `2*len - 2` |
| `tema` | 三重指数均线 | `3*len - 3` |
| `trix` | 三重指数均线的变化率 | `3*len - 2` |
| `alma` | Arnaud Legoux 高斯加权均线（跨平台不保证末位一致） | `len - 1` |
| `ma` | 由 `select` input 切换 `"sma"/"ema"/"wma"/"rma"/"hma"/"vwma"` | 对应类型 |
| `bollinger` | `[basis, upper, lower]` 均线加减标准差带 | 各元素 `len - 1` |
| `bbPercent` | 价格在布林带内位置（下轨 0、上轨 1） | `len - 1` |
| `bbWidth` | 带宽 / basis | `len - 1` |
| `keltner` | `[basis, upper, lower]` 基于 `atr` 的通道 | `max(len, atrLen) - 1` |
| `donchian` | `[upper, basis, lower]` 区间最高、中点、最低 | 各元素 `len - 1` |
| `supertrend` | `[line, direction]`，**direction 为 `-1` 上涨、`1` 下跌** | 元素 0 与 1 均在 `atrLen` |
| `psar` | `[sar, direction]` 抛物线转向 | 元素 0 与 1 均在 `1` |
| `ichimoku` | `[conversion, base, spanA, spanB, lagging]` 五线（用 `plot` 的 `offset` 前移/后移） | 依次为 `convLen-1, baseLen-1, baseLen-1, spanLen-1, baseLen-1` |
| `linreg` | 最近 `len` 点最小二乘回归线在 `offset` 根处的值 | `len - 1` |
| `atr` | `trueRange` 的 `rma` | `len - 1` |
| `natr` | `atr` 占收盘价百分比 | `len - 1` |

### 振荡、动量与量能指标

| 名称 | 含义 | 首值 bar |
|:--|:--|:--|
| `adx` | `[adx, plusDI, minusDI]` | DI 在 `diLen`，ADX 在 `diLen + adxLen - 1` |
| `ad` | 按收盘在 bar 内位置加权的累积量能 | `bar 0` |
| `adOsc` | `ad` 快慢两条均线差 | `max(fast, slow) - 1` |
| `aroon` | `[up, down]` 区间新高/新低距今百分比 | `len` |
| `awesomeOsc` | `hl2` 快慢均线差柱状 | `max(fast, slow) - 1` |
| `cci` | 典型价偏离均值的平均绝对偏差倍数 | `len - 1` |
| `change` | `src - src[1]` | `1` |
| `chop` | 区间趋势/震荡度 0–100 | `len` |
| `cmf` | 蔡金资金流（窗口累积占成交量比） | `len - 1` |
| `cmo` | 涨跌和之差 / 总和（-100 到 100） | `len` |
| `correlation` | 两序列窗口线性相关系数（-1 到 1） | `len - 1` |
| `covariance` | 窗口总体协方差 | `len - 1` |
| `count` | 最近 `len` 根中条件成立的根数 | `len - 1` |
| `countPresent` | 窗口内非缺失的根数 | `len - 1` |
| `cum` | 自第 0 根起累加 | `bar 0` |
| `dpo` | 去除前移均线后的价格周期成分 | `len + floor(len / 2)` |
| `eom` | 单位成交量推动的价格移动距离 | `len` |
| `forceIndex` | 价格变化乘成交量后平滑 | `len` |
| `hv` | 对数收益年化波动率（末位跨平台可能略差） | `len` |
| `macd` | `[macd, signal, histogram]` | macd 在 `max(fast,slow)-1`，signal/hist 在 `max(fast,slow)+signal-2` |
| `mfi` | 按资金流计算的 RSI（0–100） | `len` |
| `mom` | `src - src[len]` | `len` |
| `obv` | 按涨跌方向累加成交量（初值 0） | `bar 0` |
| `percentRank` | 当前值超过窗口内多少百分比的历史值 | `len - 1` |
| `percentile` | 窗口第 `p` 百分位（线性插值） | `len - 1` |
| `ppo` | `[ppo, signal, histogram]` 百分比版 MACD | 同 `macd` |
| `pvt` | 按涨跌幅加权的累积成交量（初值 0） | `1` |
| `relativeVolume` | 本根成交量 / 近期均量 | `len - 1` |
| `roc` | `len` 根变化百分比 | `len` |
| `rsi` | 相对强弱指标（0–100） | `len` |
| `stdev` | 标准差（默认总体标准差） | `len - 1` |
| `stoch` | `[k, d]` | k 在 `len+smoothK-2`，d 在 `len+smoothK+smoothD-3` |
| `stochRsi` | 对 RSI 再算随机指标 `[k, d]` | k 在 `rsiLen+stochLen+smoothK-2` |
| `sum` | 窗口求和（窗口含缺失则为缺失） | `len - 1` |
| `sumSkip` / `avgSkip` | 忽略缺失值的窗口求和 / 均值 | `len - 1` |
| `tsi` | 双重平滑动量 | `longLen + shortLen - 1` |
| `ultimateOsc` | 三窗口加权买入压力 | `max(len1, len2, len3)` |
| `variance` | 窗口方差 | `len - 1` |
| `vwap` | 本 session 开盘以来成交量加权均价 | session 首根 |
| `vwapAnchor` | 条件成立时重置的锚定 VWAP | 首次 `resetWhen` 为真那根 |
| `williamsR` | 威廉指标（0 到 -100） | `len - 1` |
| `avg` | 对整个数组求均值（数组统计，非滚动） | `bar 0` |
| `median` | 窗口中位数 | `len - 1` |

### 比较、历史与拐点（跨 bar 函数）

| 名称 | 含义 | 首值 bar |
|:--|:--|:--|
| `history(src, n)` | `src[n]` 的显式写法 | `n` |
| `highest` / `lowest` | 最近 `len` 根最大 / 最小值 | `len - 1` |
| `highestBars` / `lowestBars` | 最高点 / 最低点在几根之前（本根为 0，正数） | `len - 1` |
| `cross` | 任一方向交叉 | `1` |
| `crossUp` / `crossDown` | 上穿 / 下穿（仅交叉完成那根为真） | `1` |
| `rising` / `falling` | 最近 `len` 次变化每次都为正 / 负 | `len` |
| `barsSince` | 距上次条件成立过了几根（当根为 0） | 首次 `cond` 为真那根 |
| `valueWhen` | 上次（或前 `occurrence` 次）条件为真时的 `src` | 第 `occurrence + 1` 次真那根 |
| `pivotHigh` / `pivotLow` | 局部高/低点值，形成后 `right` 根才报告 | `left + right` |

## 二、`bar.`（8 个，均 `bar 0`）

`bar.index`（从 0 起的序号）、`bar.count`（`index + 1` 已见根数）、`bar.isFirst`（是否第一根）、`bar.isLast`（是否最新一根）、`bar.isConfirmed`（本根周期已走完不再变）、`bar.isNew`（最近一次更新是新增 bar 而非替换）、`bar.isRealtime`（由实时行情驱动而非一次性历史加载）、`bar.updates`（本根已执行更新次数）。

**注意**：价格不在 `bar.` 下——`bar.close`、`bar.open` 不存在，写裸名 `close`、`open`。

## 三、`chart.`（18 个，其中 4 个未实现）

可用（读取当前图表与合约元信息，非逐根序列）：`chart.symbol`（合约代码，宿主未给为 `""`）、`chart.exchange`（交易所）、`chart.currency`（报告货币标签）、`chart.instrumentType`（`"equity"`/`"future"`/`"option"`/`"index"`/`"currency"`/`"commodity"`/`"other"`）、`chart.interval`（规范周期代码）、`chart.intervalMinutes`（周期分钟数，非时间周期为 `none`）、`chart.isIntraday`（是否日内周期）、`chart.timezone`（图表 IANA 时区，坐标轴标签所用日历）、`chart.lotSize`（每手单位数，未知为 `none`）、`chart.pointValue`（每点每单位金额，未知为 `none`）、`chart.tickSize`（最小报价变动，未知为 `none`）、`chart.now()`（图表当前墙钟 UTC 毫秒，**要加括号调用**）、`chart.hasVolume`（宿主是否提供成交量）、`chart.hasOpenInterest`（宿主是否提供持仓量）。
未实现：`chart.expiry`、`chart.isReplay`、`chart.optionType`、`chart.strike`。

## 四、`session.`（9 个，其中 6 个未实现）

可用：`session.isIn`（是否落在 `"HHMM-HHMM"` 窗口内，`bar 0`）、`session.isFirstBar`（是否本 session 第一根，`bar 0`）、`session.isLastBar`（是否计划 session 最后一根，`bar 0`，**服务端 runner 拒启**）。
未实现：`session.barIndex`、`session.endTime`、`session.isHoliday`、`session.isOpen`、`session.nextOpen`、`session.startTime`。

## 五、`date.`（16 个，均可用除 `date.add` 外，均 `bar 0`）

可用：`date.year`、`date.month`（1–12）、`date.day`（1–31）、`date.dayOfWeek`（1=周一…7=周日）、`date.dayOfYear`（1–366）、`date.hour`（0–23）、`date.minute`（0–59）、`date.second`（0–59）、`date.weekOfYear`（周一起算周数）、`date.startOfDay(t)`、`date.startOfWeek(t)`（周一零点）、`date.startOfMonth(t)`、`date.from(...)`（由日历字段构造时间戳）、`date.format(t, ...)`、`date.isSameDay(a, b)`。除 `date.from`/`format` 等按参数给时间外，`date.hour(time)`、`date.dayOfWeek(time)` 都要传时间参数，裸写报 `OS2014`。
未实现：`date.add`（日历加减，受月份与夏令时影响）。

## 六、`math.`（16 个，3 个未实现）

可用：`math.e`、`math.pi`、`math.sin`、`math.cos`、`math.tan`、`math.asin`（超 [-1,1] 得 `none`）、`math.acos`、`math.atan`、`math.atan2`、`math.hypot`、`math.log2`、`math.toDegrees`、`math.toRadians`（均 `bar 0`；标 not portable 的末位精度跨平台可能差一位）。`exp`、`log`、`log10`、`sqrt`、`pow` 是裸名不在 `math.` 下。
未实现：`math.cosh`、`math.sinh`、`math.tanh`。

## 七、`str.`（18 个，2 个未实现）

可用（均 `bar 0`）：`str.length`（Unicode 码点数）、`str.lower`、`str.upper`、`str.trim`、`str.contains`、`str.startsWith`、`str.endsWith`、`str.indexOf`（找不到 `-1`）、`str.substring`（`from` 含、`to` 不含，省略 `to` 到末尾）、`str.replace`（只换首处）、`str.replaceAll`、`str.split`、`str.join`、`str.repeat`、`str.padLeft`、`str.padRight`。
未实现：`str.format`（模板替换）、`str.match`（正则/模式匹配）。

## 八、`pos.`（19 个，14 个未实现，仅 `strategy()` 可用）

可用（均 `bar 0` 或空仓时缺失）：`pos.size`（净持仓单位数，多正空负、空仓为 0）、`pos.isFlat`（`pos.size == 0`）、`pos.isLong`（`pos.size > 0`）、`pos.isShort`（`pos.size < 0`）、`pos.avgPrice`（持仓均价，空仓时缺失）。
其余 14 个（净值、回撤、胜率、持仓 bar 数、入场时间等）全部未实现（见上面完整名单）。

## 九、`order.`（16 个，13 个未实现）

可用（均 `bar 0`）：`order.bracket`（设本腿止损与目标，参数为距入场价格距离 `loss`/`profit`，**服务端 runner 拒启**）、`order.place`（方向由脚本算出的通用下单形式）、`order.reverse`（平掉现有仓位并按原手数反向开仓，发两张单）。
其余 13 个全部未实现（含 `order.qtyForRisk` 与状态查询类）。

## 十、`leg.`（19 个）与 `book.`（14 个）

两组**全部未实现**（`OS2020`）。多腿/组合期权需求走 OpenAlgo `/strategy` 模块；账面止损止盈、日亏损熔断等在脚本里自行用单账户状态逻辑实现，或放 Python 策略风控层。

## 十一、`draw.`（20 个，均 `bar 0`；服务端 runner 对策略内绘图拒启）

对象创建：`draw.line`（趋势线）、`draw.box`（矩形区域）、`draw.label`（文字牌，默认无底色、白字）、`draw.polyline`（多段线/闭合多边形）。
属性修改：`draw.setAt`（移动标签）、`draw.setBounds`（一次改两端锚点）、`draw.setFrom`（改起点）、`draw.setTo`（改终点）、`draw.setPoints`（改多段线路径）、`draw.setColor`（线/边框色）、`draw.setFillColor`（填充色）、`draw.setStyle`（`"solid"`/`"dashed"`/`"dotted"`）、`draw.setExtend`（延伸到面板边缘）、`draw.setWidth`（线宽）、`draw.setText`（文字内容）、`draw.setTextColor`（文字色）、`draw.setTooltip`（悬停提示）。
删除与计数：`draw.delete`（删一个，记得同步从数组 `shift` 掉句柄以免 `OS8019`）、`draw.deleteAll`（删本脚本全部对象）、`draw.count`（当前对象数，上限 10,000）。

## 十二、`req.`（6 个，2 个未实现）

可用：`req.timeframe`（读取另一周期表达式，默认 `mode = "confirmed"` 只取已收盘粗周期值）、`req.symbol`（读取另一合约上的表达式；**服务端 runner 拒启**，部署报 `OS6006`）、`req.isReady`（宿主是否已应答数据）、`req.error`（读取失败原因字符串，无错为 `""`）。
未实现：`req.candle`、`req.events`。

## 十三、19 种颜色常量与 not portable 说明

颜色常量：`aqua`、`black`、`blue`、`brown`、`fuchsia`、`gray`、`green`、`lime`、`maroon`、`navy`、`olive`、`orange`、`pink`、`purple`、`red`、`silver`、`teal`、`white`、`yellow`。没有 `transparent`，要隐藏用 `none`，要调透明度用 `fade(颜色, 百分比)` 或 `withAlpha(颜色, alpha)`。

标了「not portable（不保证跨平台末位一致）」的名称是数学函数（`exp`、`log`、`log10`、`pow`、`sqrt`、`alma`、`chop`、`hv`、`math.cos` 等），宿主数学库末位精度随平台略有差异。它们功能正常、结果正确，只是「一台机器回测」与「另一台机器实盘」在恰好压到临界精度的阈值比较上可能不同。
