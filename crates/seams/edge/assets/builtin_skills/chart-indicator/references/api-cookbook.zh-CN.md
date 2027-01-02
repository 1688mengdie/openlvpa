<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/chart-indicator 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# 指标助手函数与 API 速查（cookbook 精编）

以下 helper 均来自 OpenAlgo 图表指标库模块导出（在 `/charts` 自定义指标模块作用域内可直接解构导入或全局使用，具体导出以运行环境为准）。所有周期参数在传给 helper 前先取整：`Math.max(2, Math.floor(Number(settings.length) || 20))`（若要与 2.6.0+ 内置指标完全一致，内置对周期用 `Math.round` 处理 14.5 这类小数）。写自定义指标前用原生 `Read` 读本文件核对函数签名，不要凭记忆猜列名与参数顺序。

## 1. 复用内置指标与列名对照

通用复用包装（纯同步、无跨周期折叠时）：

```js
const run = (id, bars, overrides = {}) => {
  const d = getIndicator(id)
  return d.calc(bars, { ...indicatorDefaults(d), ...overrides }, {})
}
```

使用前可用 `hasIndicator(id)` 判断内置是否存在，用 `getIndicator(id).plots.map(p => p.key)` 核对输出列名。

**最容易踩的列名差异**：
- `sma`、`ema`、`wma` 的输出列名都叫 **`ma`**（不是 `ema`！）：`run('ema', bars, { length: 20 }).ma`。
- 其余均线列名等于自身 id：`hma`、`dema`、`tema`、`alma`、`smma`、`t3`、`kama`、`lsma`、`vwma`、`zlema`、`vidya`。
- `mcginley-dynamic` 列名是 **`mg`**。
- `macd` 返回 `{ macd, signal, histogram }`；`bollinger` 返回 `{ upper, basis, lower }`（中轨叫 `basis` 不是 `middle`）；`rsi` 返回 `{ rsi }`；`atr` 返回 `{ atr }`；`obv` 返回 `{ obv, ma, bbUpper, bbLower }`。
- 若内置带 `interval`（Timeframe）参数，直接调 `d.calc` 不会替你折叠高周期，折叠逻辑在运行时包装层；要完整继承内置折叠行为用运行时包装或自建时显式处理（见 `pitfalls.md` 第 24 条）。

## 2. 均线与平滑函数（收数值数组，返回等长数组）

- `sma(src, n)`、`ema(src, n)`：`ema` 首值播种、从第 0 根起有值（与 `openalgo.ta` 行为一致，不是 SMA 播种）。
- `smaSeededEma(src, n)`：以首窗口 SMA 播种的 EMA，从第 `n-1` 根起出值，之前为缺口。
- `wma(src, n)`、`swma(src)`、`alma(src, n, offset, sigma)`（常用 `(src, 20, 0.85, 6)`）、`vwma(src, volArr, n)`。
- `nulls(arr)`：把 helper 输出里的 `NaN` 转成 `null`，包装后再作为 plot 列返回，如 `ma: nulls(sma(close, len))`。

## 3. 极值、滚动统计、ATR 与指标 helper

- 高低点与位置：`highest(src, n)`、`lowest(src, n)`、`highestBars(src, n)`（返回距最高点的 bar 偏移，`0` 表示本根）、`lowestBars(src, n)`。
- 累加与回归：`rollingSum(src, n)`、`cumulative(src)`、`linreg(src, n, offset)`。
- 分布与排名：`percentRank(src, n)`、`percentileNearestRank(src, n, p)`（2.5.4 起部分统计 helper 对非整数窗口抛 `RangeError`，先取整）、`correlation(a, b, n)`、`dev(src, n)`、`connorsStreak(src)`。
- 经典指标：`rsi(src, n)`（收单数组）、`stoch(closeArr, highArr, lowArr, n)`、`cci(hlc3Arr, n)`、`roc(src, n)`。
- 波动率：**`atr(highArr, lowArr, closeArr, n)` 与 `trueRange(highArr, lowArr, closeArr)` 收三个独立数值数组，不收 `bars` 数组！**
  - `const atrCol = nulls(atr(highs, lows, closes, len))`。
  - `supertrend` 收 `bars`——参数风格不统一，拿不准时查原生库 `reference/api.md` 或用 `getIndicator('atr').calc` 复用内置。

## 4. 交叉与方向判断（先守卫 null 再比较）

库导出 `crossesAbove(a, b)`、`crossesBelow(a, b)`、`crosses(a, b)`、`rising(src, n)`、`falling(src, n)` 等数组 helper（将缺失值视为无信号）。为避免对辅助函数逐点返回结构产生歧义，**在单点循环里最稳妥、最可读的是显式比较并先做 null 守卫**：

```js
const fast = nulls(ema(closes, 12))
const slow = nulls(ema(closes, 26))
const out = new Array(bars.length).fill(null)
for (let i = 1; i < bars.length; i++) {
  if (fast[i] == null || slow[i] == null || fast[i - 1] == null || slow[i - 1] == null) continue
  if (fast[i] > slow[i] && fast[i - 1] <= slow[i - 1]) out[i] = 1
  else if (fast[i] < slow[i] && fast[i - 1] >= slow[i - 1]) out[i] = -1
}
```

切记 JavaScript 中 `5 > null === true`、`null >= 0 === true`：不加 `!= null` 守卫的交叉判断会在预热期疯狂误触发。

## 5. 取源列、颜色与数值格式化

- `sourceValues(bars, source)`：把 `'open'|'high'|'low'|'close'|'hl2'|'hlc3'|'ohlc4'|'volume'` 源名转成等长数值数组（`volume` 可能含缺失值，参与除法先守卫）。
- `INDICATOR_SOURCES`：7 个价格源的 `{ label, value }` 数组，可直接展开进 `select` 的 `options`：`options: [...INDICATOR_SOURCES, { label: 'Volume', value: 'volume' }]`。
- `fromGradient(val, min, max, colorLow, colorHigh)`：按数值在区间中的位置插值颜色。
- `withAlpha(hex, alpha)`：给颜色加透明度；`clamp(x, lo, hi)` 限幅。
- `roundToTick(value, tick)`：按最小变动价位取整交易位阶（`tick` 为 0 时不要调用）。
- `precisionForStep(tick)`：按步长推小数位数。
- `compactVolume(v)`：成交量紧凑格式化（如 `1.2M`）。

## 6. 周期、时区、日历与 Session

### 周期解析
- `intervalParts(code)` → `{ multiplier, unit }`（如 `'15m'` → `{ multiplier: 15, unit: 'minute' }`，以实际返回 unit 字符串为准）。
- `isIntradayInterval(code)`、`isDailyInterval(code)`、`isSecondsInterval(code)`、`isTickInterval(code)`：判断周期类别。非日内指标写 `oi`、session 或日内锚定时先用它们分支。

### 时区（绝不使用浏览器本地时区）
- bar 的 `time` 是 UTC 秒，交易时段是交易所当地挂钟时间。用：
  - `utcSecondsToZonedParts(t, zone)` → 当地 `{ year, month, day, hour, minute, ... }`（取日内分钟数用 `parts.hour * 60 + parts.minute`）。
  - `zonedDayIndex(t, zone)`：当地交易日序号，用于判断「新交易日首根」。
  - `isNewZonedDay(prevTime, curTime, zone)`：配合 `calendarPeriodFlags(times, (a, b) => isNewZonedDay(a, b, zone))` 生成日切换标记。
  - `zonedStringToUtcSeconds(str, zone)`：把 `'YYYY-MM-DD HH:MM'` 按交易所时区解析成 UTC 秒（配合 `type: 'time'` input）。
  - `isValidTimezone(zone)`：校验用户 `text` input 填的 IANA 时区名（如 `'Asia/Shanghai'`、`'Asia/Kolkata'`）；默认时区用库常量 `DEFAULT_TIMEZONE`，国内合约可显式给 `'Asia/Shanghai'`。

### Session 过滤
- `parseSessionSpec('0915-1015')` 或 `parseSessionSpec('0930-1600:23456')`：解析时段字符串。**图表库 session 字符串的星期后缀编号是 `1=周日 … 7=周六`**（与 OpenScript 的星期口径不同，移植时不要混用）。
- 解析失败返回空/`null`，必须守卫：
  ```js
  const spec = parseSessionSpec(String(settings.session || ''))
  const inSess = spec ? inSessionAt(bars[i].time, spec, zone) : false
  // 或一次拿到每根布尔数组：
  const flags = spec ? sessionFlags(times, spec, zone) : bars.map(() => false)
  const startFlags = sessionStartFlags(times, zone)
  ```
  其中 `times` 为 `bars.map(b => b.time)`，`sessionFlags(times, spec, zone?)` 返回每根布尔数组。

## 7. 高周期折叠 `securitySeries(bars, interval, opts)`

`request.security` 类需求的同合约正解是 `securitySeries(bars, interval, opts)`（2.4.0），不要自己手搓桶边界（3m 图上折 5m 会出现 6 分钟与 3 分钟混杂桶，库会抛 `IndicatorInputError`）：

- 默认（`{}`）：每桶返回**在该根 bar 时点桶内已知值**（非重绘，盘中随当前未完成桶演进）。
- `{ offset: k }`：读取前 k 个已完成桶的值，如 `{ offset: 1 }` 取上一已完成高周期桶（常用于非重绘 HTF 过滤）。
- `{ lookahead: true }`：返回桶最终收盘价（重绘口径，仅用于复现源脚本语义，实盘预警勿用）。
- `{ session: '0915-1530' }` 或相应会话选项：按交易时段边界对齐高周期桶（具体键名以 `securitySeries` 定义为准）。
- 折叠要求目标周期能被图表周期整除（或目标为日线及以上），不可整除会抛 `IndicatorInputError`；日线及以上目标可接受任意日内图表周期。

---
来源：OpenAlgo 原料 `.claude/skills/chart-indicator/reference/cookbook.md` 与 `reference/api.md` 整理翻译，遵循 AGPL-3.0-only（上游 `https://github.com/marketcalls/openalgo`）。
