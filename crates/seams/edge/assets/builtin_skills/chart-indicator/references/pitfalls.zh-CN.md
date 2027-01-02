<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/chart-indicator 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# 自定义指标 25 条高频坑（写前必读）

几乎每一份初稿都会踩中下面至少一条。逐条对照可避免「装上了但空白」「前半段有线后半段消失」「刷新后数值变了」等静默故障。在 OpenBitFun 中用原生 `Read` 读取本文件即可，不依赖任何外部路径。

## 1. 返回列长必须等于 `bars.length`
`bars.slice(1).map(...)` 少一根是错的。运行时按 `0..bars.length-1` 读 `col[i]`，越界得到 `undefined` 画成缺口，不抛任何错，看起来像指标「画到一半停了」。校验器判 **ERROR**。

## 2. 每个 plot 的 key 必须出现在 `calc` 返回值里
`plots` 写 `{ key: 'value' }` 而 `calc` 返回 `{ val: [...] }`：运行时对缺失 key 调 `series.setData([])`，该线静默消失。校验器判 **ERROR**。

## 3. 预热期用 `null`，绝不用 `0`
`0` 是真实数值，会把线拉到面板底部、压低自动缩放范围，并从 0 画一条斜线连到第一个有效值。用 `null`，或对 helper 的 NaN 输出用 `nulls(x)` 转换；`null`、`undefined`、`NaN` 都会被当成缺口。

## 4. JavaScript 的 `null` 比较语义与 `na` 相反
在 `5 > null` 为 `true`、`null >= 0` 为 `true` 的语言里，未守卫的交叉判断会在水平线刚出现的第一根甚至所有预热根上误报信号。**永远先写**：
```js
if (prev == null || cur == null) continue
```
这是最常见的逻辑缺陷，校验器无法替你判断业务意图。

## 5. Marker 的 `aboveBar/belowBar` 默认不是相对蜡烛
默认锚定**标记所依附的那条序列**——对指标来说就是它的第一条 plot 线。主图叠加时买卖标签会钉在你的均线上而忽略蜡烛高低点：
- 主图指标：声明 `markerAnchor: 'price'`（2.4.6），`belowBar` 落到最低价下方、`aboveBar` 落到最高价上方。
- 独立副图指标想把标记投到主图：`markerAnchor` 在副图上被忽略，在 marker 对象上加 `overlay: true`。
- 用 `atPrice` 时**没有自动留白**，自己用 `bar.low - pad` 计算随品种波动的留白（如 `Math.max(meanRange * 0.5, Math.abs(close) * 0.0005)`），别写死点数。
- marker 文本 1.7.1 起支持 `\n` 多行。未设 `markerAnchor`/`overlay` 的 `onchart` 指标写 `aboveBar/belowBar` 会触发校验器 **WARNING**。

## 6. 清空的输入框传进来的是 `''` 而不是默认值
`Number('')` 是 `0`（变成 0 长度窗口），`''.split('-')[1]` 是 `undefined`（下一步抛 TypeError）。必须强转并设下限：
```js
const length = Math.max(2, Math.floor(Number(settings.length) || 20))
```
小数周期也要处理：`sma/rsi/atr` 等老 helper 拿到 `14.5` 在首窗口后返回 NaN 画空面板，2.5.4 统计类 helper（`rollingMedian`、`rising` 等）对非整数抛 `RangeError`；2.6.0 起内置指标用 `Math.round` 把 `14.5` 当 `15`，要与内置一致的指标也用 `Math.round`。
参数完全无法工作时应 `throw new IndicatorInputError(msg)` 而不是普通 `Error`：2.6.0 起重载页面时抛 `IndicatorInputError` 的已存指标会单独显示错误状态，其他指标照常恢复；普通异常会中断整个恢复流程。
校验器会用**清空全部文本与数字输入**的极端参数跑 `calc`，不过就报 **ERROR**。

## 7. `atr` 与 `trueRange` 收三个数组，不收 `bars`
`atr(bars, 14)` 是错的，应写 `atr(bars.map(b => b.high), bars.map(b => b.low), bars.map(b => b.close), 14)`。而 `rsi` 收单个数值数组、`supertrend` 收 `bars`——参数风格没有统一规律，拿不准查 `references/api-cookbook.md` 或核对原生 `api.md`。传错类型直接抛异常，校验器判 **ERROR**。

## 8. 不要给 plot 手搓颜色/线宽 input，该给 marker/zone 配的要配
图表会根据 `plot.style` 为每条 plot 自动生成颜色、透明度、线宽、线型与样式控件。再手写 `lineWidth` 或颜色 input 会让用户看到两个互相矛盾的输入框，且只有一个生效。正确做法是在 plot `style` 里设默认颜色线宽：
```js
{ key: 'ma', type: 'line', title: 'MA', style: { color: '#4f8cff', lineWidth: 2 } }
```
例外（需要 `type: 'color'` input 的场合）：
- `markers()`、`draws()`、`background()` 里读的颜色没有任何自动控件，应该声明 `color` input 并在 hook 里从 `settings` 读。
- `fills` 的 `colorUpKey`/`colorDownKey` 指向的是 **`color` input 的 key**（不是 plot key），声明了不存在的 key 校验器报 **ERROR**。给带状指标配 band 色 input 时，让上下轨 plot 用 `colorKey` 引用同一 input，避免线与色带颜色脱节。
- 1.7.1 起 `line/area/step` 也支持逐柱 `colorBy` 变色，简单渐变不再需要双 plot 拆列；但趋势翻转处想让线断开并换色，双 plot 拆列+`null` 仍是标准做法。

## 9. Volume 可能缺失
指数序列没有成交量，`bars[i].volume` 为 `undefined`，VWAP 类加权直接除零导致整条 plot 空白。先守卫：
```js
const v = Number.isFinite(bar.volume) && bar.volume > 0 ? bar.volume : 1
```

## 10. 每次除法都守卫分母为 0 或缺失
横盘序列 `high - low = 0`、连续十字星使均振幅为 0、停牌品种标准差为 0 都很常见。除以 0 得到 `Infinity` 或 `NaN`，轻则断线重则毁掉自动缩放。校验器用平坦序列夹具跑测，除零未守卫判 **ERROR**。

## 11. 绝不用浏览器本地时间判断交易时段
bar 的 `time` 是 UTC 秒，交易时段是交易所挂钟时间。`new Date(t * 1000).getHours()` 给的是**查看者电脑所在时区**的小时，同一幅图在孟买和伦敦算出的结果不同。正确写法：
```js
const parts = utcSecondsToZonedParts(bars[i].time, zone)
const minuteOfDay = parts.hour * 60 + parts.minute
```
时区默认值用 `DEFAULT_TIMEZONE`（或按市场显式指定如 `'Asia/Shanghai'`），用户自填时区先用 `isValidTimezone` 校验。测试夹具默认时区不是中国时区，这条漏了最容易到用户手里才暴露。

## 12. `bar.time` 是秒不是毫秒
`Date.now()` 是毫秒。给 marker 传 `time: bar.time * 1000` 匹配不到任何一根 bar，永远不画，校验器对匹配不到 bar 的 marker 报 **ERROR**。

## 13. 复用内置 `id` 会覆盖内置指标
自定义模块在内置层之后注册，相同 `id` 会在整个应用中替换内置指标。已有 113 个内置 id，常被误撞的包括：`sma`、`rsi`、`macd`、`supertrend`、`vwap`、`range-analysis`，以及后续版本加入的 `pivot-points`（2.7.4）、`elder-ray`、`schaff-trend-cycle`、`high-low-52-week`、`vidya`、`zigzag`、`zlema`、`volatility-squeeze`（2.6.0），`open-interest`、`open-interest-change`、`open-interest-buildup`（2.4.5），以及 1.8.3 扩充的 `t3`、`hull-suite`、`consolidation-breakout`、`smma`、`net-volume`、`linreg-slope`、`ma-channel`、`chaikin-volatility`、`standard-deviation`、`standard-error`、`standard-error-bands`。
**给自己写的自定义指标加独特前缀**（如 `lvpa-`、`my-`），除非本意就是覆盖内置。加载器现在会对撞内置 id 在图表问题列表里给出 **WARNING**，不会拒绝安装，所以更容易被忽略而悄悄画错指标。

## 14. `calcTail` 必须与 `calc` 完全一致
`calcTail` 一旦漂移，实时盘面数值与重新加载后的数值不一致，而且这种 bug 往往要跑了一整个交易时段后才暴露。运行时传 `fromIndex = previousCount - 1`，因为原最后一根 bar 可能刚被 tick 更新，所以尾部**至少重算一根已存在的 bar**。边界值与 `calc` 不一致校验器报 **ERROR**。
只要实现了 `markers` 就**干脆不写 `calcTail`**：markers 每次重算后本来就全量重跑，增量计算省不了任何事。

## 15. `range` 只对自己的独立副图生效
两个指标共享副图时若各自指定 `range` 会互相抢缩放比例，因此运行时只在指标自建面板时应用 `range`，叠加主图或共享面板时静默忽略。

## 16. 每实例状态放 `store` 或纯函数，不放模块级变量
模块作用域变量被同一指标的**所有实例共享**：用户加两次同一指标配不同参数，两个实例互相污染状态。`calc` 收到的第三参 `store` 是每个实例独享的对象，只放临时草稿；最优解仍是把 `calc` 写成 `(bars, settings)` 的纯函数不用状态。

## 17. `background` 与 `barColors` 按 bar 索引，长度必须严格相等
两者都返回**每根 bar 一个元素**的数组（不动某根就填 `null`），长度必须恰好等于 `bars.length`。少一根会让后面所有颜色错配到别的 bar 上，呈现「颜色总是差一点」的诡异现象而不是明显报错。`barColors` 改的是**主图价格蜡烛**颜色，两个指标同时发布时后写覆盖先写，移除指标恢复原色。长度不符或元素不是字符串/`null` 校验器报 **ERROR**。

## 18. Alerts 设计上只在新 bar 尾部触发
`alerts[].when(ctx)` 只在尾部变化时评估。加载历史、修改参数、向前翻页补历史、切换标的都**不触发**告警，哪怕 `calc` 因此全量重跑了每一根历史 bar。这正是期望行为：否则一添加指标就把历史上每次交叉各弹一次告警。不要用 `store` 自记状态去绕过它。
每个 alert 必须有 `id` 和 `title`（宿主界面显示 `title`）。2.6.0 起一次追加多根 bar 时会按顺序逐根判断，传给 `when` 和 `message` 的 `bars`/`values` 截断到被判断那根，`ctx.index` 就是当前根索引。缺 `id`/`title` 或 `when` 抛错校验器判 **ERROR**。

## 19. 蜡烛 plot 由四列 `ohlc` 喂养
```js
plots: [{ key: 'ha', type: 'candlestick', title: 'HA',
          ohlc: { open: 'o', high: 'h', low: 'l', close: 'c' } }]
// calc 必须返回 { o: [...], h: [...], l: [...], c: [...] } 四列，不是 { ha: [...] }
```
`plot.key` 只是标签，`ohlc` 点名的四个键才是 `calc` 必须返回的列。缺列或列长错误会直接从 `addIndicator` **抛异常**（不是静默不画），校验器判 **ERROR**。

## 20. `ctx` 可选，`ctx` 上每个字段也都可选
`calc(bars, settings, store, ctx)` 第四参携带 `barState`、`symbol`、`interval`、`timezone`、`now()`、`tickSize` 等，全部是后加的可选能力：
- 引擎只收到 bars 数组本身，只有宿主显式提供时 `ctx.symbol` 与 `ctx.interval` 才有值，纯 `chart.addIndicator` 场景它们是 `undefined`，用前必须守卫。
- `ctx.transformed`（2.6.0）：`/charts` 的 Heikin Ashi、Renko、Range、Line Break 变换由图表自己施加。当指标设置「Compute on: Chart bars」（默认）且处于这类图表上时 `ctx.transformed === true`，`bars` 是图表画出的变换元素——Renko 砖块不是固定时间周期，基于时间的判断会失效；用户选「Underlying bars」时指标算在底层真实时间 bar 上且没有该标记。读这个标记用于提示或跳过时间敏感逻辑，不要用它改变数值含义。
- 2.6.8 起 Renko 砖块、Range bar、Line Break 元素、P&F 列带有形成期间的真实成交量，Kagi 元素的 `volume` 却是线宽粗细（1 或 0）——把 Kagi 的 `volume` 当成交量用会无声出错，成交量类指标若需兼容 Kagi 应请求 Underlying bars。

## 21. 不要向用户要 tick size
1.8.2 起图表通过第四参 `ctx.tickSize` 提供最小变动价位（来自价格轴 `minMove`）。再做一个 tick size input 就是第二个真相来源，用户改价格轴设置后两边立刻不一致。正确读取：
```js
const tick = Number(ctx?.tickSize) || 0   // 0 表示宿主未设置（minMove 未设或为 0 代表按区间推精度）
```
注意 `ctx` 未传或 `tickSize` 为 `undefined` 时必须守卫为 `0`。
只 snap 交易位阶：止损、带边、入场与目标价位、任何挂单位阶用 `roundToTick` 对齐；均线、振荡器、比率、z-score **不要**对齐 tick。
**合约点值（point value）不同**：图表引擎完全不知道一手合约一点值多少钱，需要它的指标用 `type: 'number'` input 声明且默认 `1`。

## 22. 内置指标的输出列名不等于内置 id
`run('ema', bars, { length: 20 }).ema` 是 `undefined`，正确是 `.ma`。只有 `sma`、`ema`、`wma` 画在 `ma` 列下；`hma/dema/tema/alma/smma/t3/kama/lsma/vwma/zlema/vidya` 列名是各自 id；McGinley 是 `mg`；`bollinger` 是 `upper/basis/lower`（不是 `middle`）。不确定时先跑 `getIndicator('bollinger').plots.map(p => p.key)`。读错 key 拿到 `undefined`，画出来是空白却不报错（校验器对返回 `undefined` 的列报 **ERROR**）。

## 23. 只被 hook 读取的列也必须由 `calc` 返回
`markers`、`table`、`background`、`barColors`、`alerts` 接收的是 `values`（它们**收不到 `store`**），所以只要 hook 用到的数据，哪怕没有任何一条 plot 画它，也必须放进 `calc` 返回对象。隐藏辅助列用 `{ key: 'aux', type: 'line', title: 'aux', style: { visible: false } }` 声明（或至少让 key 出现在返回中供 recording view 检查）。拼错 hook 读的 key 会读不到值，校验器用记录视图检查不存在的列读取并报 **ERROR**。

## 24. 展开复制内置描述会带走无用的 Timeframe 行并丢掉 `calcTail`
2.6.0 起 29 个内置指标（多数均线、布林带、`supertrend`、`atr`、`rsi`、`macd`、`stochastic`、`cci`、`adx` 等）在非分组 `inputs` 之后带一行 `{ key: 'timeframe', type: 'interval', default: '' }`：
- 写 `inputs: [...getIndicator('rsi').inputs, ...mine]` 会把 Timeframe 下拉框一起复制过来，而**只有内置自己的 `calc` 读这个 key**——若你的 `calc` 直接用 `rsi` helper 计算，用户改 Timeframe 完全无效，比没有这个控件更糟。要么删掉该行，要么把你的 settings 交给 `getIndicator('rsi').calc` 让它折叠；自建指标想支持 Timeframe 用 `withTimeframe(descriptor)` 一次补齐 input 与折叠。
- 2.7.3 起折叠拒绝不能被图表周期整除的周期（如 3m 图上折 5m：09:18 开的 3m bar 跨到 09:21，桶长变成 6 分钟和 3 分钟却都叫 5m），抛 `IndicatorInputError` 指明两个周期，指标显示为错误状态（这是对的，用户可改参数）。日线及以上周期仍接受任意日内 bar。
- **展开运算符 `{ ...getIndicator('ema'), id: 'x' }` 不会复制 `calcTail`**（2.5.8 起它是不可枚举/非展开属性），复制出来的指标退化为全量重算。只有当你的 `calc` 原样返回内置结果时才按名显式抄 `calcTail`。

## 25. 库支持 ≠ `/charts` 终端支持

| 引入版本 | 字段/写法 | `/charts` 终端上的真实行为 |
|---|---|---|
| 2.5.4 | input type 为 `symbol`、`session`、`multiline`、`price`、`timestamp` | 加载器**直接拒绝**该文件 |
| 2.5.4 | `source` input 上的 `allowStudyOutputs` | 下拉框仍只给价格源（volume 需求用 `select`） |
| 2.5.6 | input 上的 `visibleWhen`、`activeWhen`、`inline` | 被忽略：所有参数全部显示、每个占一行 |
| 2.5.6 | `background` 返回 `[{ colors, overlay?, plot? }]` 列表 | 校验器拒绝；只能返回每 bar 一色数组 |

在 `/charts` 上保持通用兼容的做法：session 用 `type: 'text'` + `parseSessionSpec`，价位参数用 `type: 'number'`，背景色用普通每 bar 一色数组 `background`（画在指标自己面板里；想给蜡烛背后染色就把指标设为 `placement: 'onchart'`）。前五种非法 input type 与列表式 `background` 会被校验器判 **ERROR**，`allowStudyOutputs` 与展示字段不被校验但静默无效。

---
来源：OpenAlgo 原料 `.claude/skills/chart-indicator/reference/pitfalls.md` 整理翻译，遵循 AGPL-3.0-only（上游 `https://github.com/marketcalls/openalgo`）。
