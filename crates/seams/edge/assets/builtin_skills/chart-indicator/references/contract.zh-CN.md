<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/chart-indicator 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# 自定义指标完整契约（`/charts` 终端）

本文件整理 OpenAlgo 图表指标描述对象的全部字段、钩子签名与边界行为。在 OpenBitFun 中可用原生 `Read` 读取本文件（释放位置通常在用户配置目录 `skills/.system/chart-indicator/references/contract.md`），无需也不应寻找 `.claude/` 目录。

## 1. 描述对象顶层字段

传给 `registerIndicator({...})` 或 `chart.addIndicator({...})` 的对象：

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 全局唯一字符串；撞内置 id 会覆盖内置并产生 warning |
| `name` | 是 | 界面显示名 |
| `category` | 否 | 分组名（如 `'Trend'`、`'Momentum'`） |
| `placement` | 是 | `'onchart'`（叠加主图）或 `'pane'`（独立副图） |
| `inputs` | 是 | 参数声明数组（可为空数组） |
| `plots` | 是 | 输出序列声明数组 |
| `fills` | 否 | 两条 plot 之间的填色带数组 |
| `calc(bars, settings, store, ctx?)` | 是 | 纯函数，返回 `{ [plotKey]: column }`，列长必须等于 `bars.length` |
| `calcTail(bars, settings, fromIndex, previous, store, ctx?)` | 否 | 仅尾变化时的增量重算；返回 `null` 回退全量 `calc` |
| `markers({ bars, values, settings })` | 否 | 返回标记数组，返回 `[]` 清空标记层 |
| `draws({ bars, values, settings })` | 否 | 返回图形绘制对象数组（线、框、标签、折线） |
| `levels(settings)` | 否 | 返回水平线数组 `[{ price, title, color, lineStyle, lineWidth }]` |
| `range(settings)` | 否 | 返回 `{ min, max }` 或 `null`；只在自有副图生效 |
| `table({ bars, values, settings })` | 否 | 返回 `{ rows, options }` 或 `null` |
| `background({ bars, values, settings })` | 否 | 返回长 `bars.length` 的每根背景色数组（元素为颜色或 `null`） |
| `barColors({ bars, values, settings })` | 否 | 返回长 `bars.length` 的主图蜡烛改色数组（元素为颜色或 `null`） |
| `alerts` | 否 | 告警定义数组，只在尾变化时评估 |
| `attach(ctx)` | 否 | 每实例挂载一次的副作用入口，返回清理函数 |
| `markerAnchor` | 否 | `'price'` 时主图 `aboveBar/belowBar` 相对蜡烛高低点定位（2.4.6） |

## 2. bar、ctx 与运行时循环

- `bar` 结构：`{ time, open, high, low, close, volume?, oi? }`。
  - `time` 是 **UTC 秒**（不是毫秒）。
  - `volume` 在指数等序列上可能缺失（`undefined`）。
  - `oi` 是持仓量**水平存量**而非流量：折叠到更高周期桶时取桶内最新非空值，**绝不求和**；`0` 是真实数值，缺失才是 `null`。
- 第四参 `ctx` 可选，内部字段全部可选，使用时用 `ctx?.` 守卫：
  - `ctx.barState`：`{ isNew, isConfirmed, isRealtime, lastIndex }`。
  - `ctx.symbol` / `ctx.interval`：纯 `chart.addIndicator` 或未提供合约上下文时为 `undefined`。
  - `ctx.timezone`、`ctx.now()`。
  - `ctx.tickSize`：来自价格轴 `minMove`；宿主未设置或设为 `0` 时表示未知，写 `const tick = Number(ctx?.tickSize) || 0` 守卫。交易位阶（止损、目标、带边）用 `roundToTick` 对齐 tick；均线、振荡器、比率不要对齐 tick。合约点值（point value）图表引擎不知道，需要的指标用 `type:'number'` input 声明且默认 `1`。
  - `ctx.transformed`（2.6.0）：图表开启 Heikin Ashi、Renko、Range、Line Break 且指标设置「Compute on: Chart bars」时为 `true`，此时 `bars` 是变换后元素（Renko 砖块不是固定时间段；Kagi 元素 `volume` 是线宽而非成交量）。只用于提示或跳过时间敏感判断，不改变数值含义。
- 运行与刷新（1.8.4+）：数据更新把指标标脏，每个动画帧绘制前统一 flush 一次 `calc`（不是每个 tick 跑一次）；`chart.indicators()` / `values()` 会先触发 flush。
- 纯函数要求：`calc` 只依赖 `(bars, settings)`，不要把中间状态累加进 `store` 再返回（全量重算会重复累加）；`store` 只供每实例临时草稿与异步缓存使用。
- 取值规则：运行时按 `plot.key` 读取 `values[key]`，缺 key 调 `series.setData([])` 静默清空；循环索引 `0..bars.length-1`，短列出 `undefined` 画成缺口、长列被截尾；`null`、`undefined`、`NaN` 都转成断线缺口并被自动缩放跳过，`0` 不是缺口。校验器对返回 `undefined` 的列报错。

## 3. inputs 参数类型（`/charts` 只认 8 种）

所有 input 必填 `key`、`type`、`label`、`default`，可选 `tooltip`（2.2.1）、`group`（分组标题）：

| type | 附加字段与说明 |
|---|---|
| `number` | `min`、`max`、`step`；清空输入框得到 `''`，计算前写 `Math.max(2, Math.floor(Number(settings.n) || 20))` 强转 |
| `boolean` | 布尔开关 |
| `color` | 颜色字符串默认值；供 `markers`/`draws`/`background`/`fills` 等无自动生成控件处读取 |
| `text` | 字符串，如 session `'0915-1530'` |
| `source` | 合法源 `open, high, low, close, hl2, hlc3, ohlc4, volume`；注意 **`/charts` 下拉只列 7 个价格源不含 `volume`**，要 volume 请用 `select` 显式 `options` |
| `select` | `options: [{ label, value }]`，`default` 必须等于某个 option 的 `value`；如 `options: [...INDICATOR_SOURCES, { label: 'Volume', value: 'volume' }]` |
| `interval` | 周期代码字符串，`''` 表示跟随图表本周期（2.4.0） |
| `time` | 图表时区下 `'YYYY-MM-DD HH:MM'` 字符串（2.4.0） |

**禁止写** `symbol`、`session`、`multiline`、`price`、`timestamp`、`timeframe`、`enum` 等类型：`/charts` 加载器直接拒绝含前五种类型的文件，未知类型静默不渲染控件。`visibleWhen`、`activeWhen`、`inline` 与 `allowStudyOutputs` 在 `/charts` 上被忽略，所有参数平铺显示。线条颜色、线宽、线型、透明度由 `indicatorStyleInputs` 根据 `plots[].style` 自动生成，**不要**再为 plot 手搓颜色或线宽 input；但 `markers`/`draws`/`background` 读取的颜色可以声明 `color` input，`fills` 用 `colorUpKey`/`colorDownKey` 指向 `color` input。

## 4. plots、ohlc、fills 与 colorBy

- 单值 plot `type`：`'line'`、`'line-markers'`、`'step'`、`'area'`、`'histogram'`、`'column'`；K 线类 plot `type: 'candlestick'` 等配 `ohlc: { open: 'o', high: 'h', low: 'l', close: 'c' }`，此时 `plot.key` 只是标签，`calc` 必须返回 `ohlc` 点名的四列且列长正确，缺列或错长会直接 throw。
- `style`：`{ color, lineWidth, lineStyle: 'solid'|'dashed'|'dotted', base, visible, precision }`。`visible: false` 可声明只供 hooks 读取而不绘制的辅助列。
- 其他 plot 字段：
  - `priceScaleId`：指定自有价格轴（仅叠加主图自有轴有意义）。
  - `priceFormat: { type: 'percent' }`：**只加 `%` 后缀不做乘 100 缩放**，值 `0.62` 显示为 `0.62%`（类型支持 `percent`/`volume`/`custom`）。
  - `offset: n`（2.4.0）：向右偏移 n 根绘制。
  - `colorKey`：指向 `color` input 的 key，使线与填色带共用颜色设置。
  - `colorBy`：**必须是函数** `({ value, index, values, settings }) => colorOrNull`，传字符串会调用崩溃。逐柱变色 1.7.1 起支持 `line/area/step` 与 `histogram/column`；趋势翻转处要同时断线变色仍可用双 plot 拆列+`null` 法。
  - `overlay: true`：副图指标中的单条线画到主图价格面。
  - `colorParts`：蜡烛 body/wick/border 分色配置。
- `fills` 元素：
  - `between: ['keyA', 'keyB']`（两端值都非 `null` 才填色）
  - `colorUp`、`colorDown`、`opacity`
  - `colorUpKey`、`colorDownKey`（指向 **`color` input** 的 key，不是 plot key；若声明了不存在的 key 校验器报 ERROR）
  - `gradient`、`gradientBy`、`colorBy`（`colorBy({ index, a, b, values, settings })` 优先级高于 gradient 与 up/down）、`overlay`。

## 5. markers、draws 与 levels

### markers 元素
- `time`：**必须严格等于某根 `bar.time`**（UTC 秒），不匹配任何 bar 的标记校验器报 ERROR 且不绘制。
- `position`：`'aboveBar'`、`'belowBar'`、`'inBar'`、`'atPrice'`（必须给 `price`）、`'paneTop'`、`'paneBottom'`。
  - 默认锚定指标自己的第一条 plot 线；`onchart` 指标想让买卖标记贴蜡烛高点上方/低点下方，顶层声明 `markerAnchor: 'price'`；副图指标把标记投到主图蜡烛上，在单个 marker 上加 `overlay: true`（或 `plot: '<plotKey>'` 指定面板与价格轴）。
  - `atPrice` 不加留白，自行用 `bar.low - pad` 之类按品种波动计算留白，不要写死点数。
- `shape`：`'arrowUp'`、`'arrowDown'`、`'circle'`、`'square'`、`'triangleUp'`、`'triangleDown'`、`'diamond'`、`'flag'`、`'text'`、`'labelUp'`、`'labelDown'`、`'cross'`、`'xcross'`。`labelUp` 底板在下尾朝上，`labelDown` 底板在上尾朝下。
- 其他字段：`size`（`'tiny'|'small'|'medium'|'big'`）、`color`、`text`（1.7.1 起支持 `\n` 多行）、`overlay`、`plot`、`markerAnchor`。

### draws 元素（`draws()` 返回值）
锚点一律用 `{ time, price }`（`time` 为 UTC 秒，不是数组索引；支持晚于最后一根 bar 的未来时间锚点）：
- `{ kind: 'line', from, to, extendLeft?, extendRight?, color, lineWidth?, lineStyle? }`
- `{ kind: 'box', from, to, color?, fillColor?, opacity?, text?, ... }`
- `{ kind: 'label', at, text, color?, textColor?, align?, ... }`
- `{ kind: 'polyline', points, closed?, fillColor?, color?, ... }`

具体可选样式键以原生 `references/api-cookbook.md` 或 OpenAlgo 原料 `chart-indicator` 的 `reference/contract.md` 示例为准。`plot` 列不能画到末根之后，要在末根之后延伸折线用 `plot.offset` 或 `draws`。

### levels(settings)
返回 `[{ price, title, color, lineStyle: 'solid'|'dashed'|'dotted', lineWidth }]`（`lineStyle` 优先于旧的布尔 `dashed` 字段），适合做斐波那契回撤、前高前低等水平线。

## 6. range、table、background、barColors、alerts

- `range(settings)`：返回 `{ min, max }` 或 `null`。**只在指标自己创建的副图上生效**，叠加主图或共享副图时被忽略。
- `table({ bars, values, settings })`：
  - 返回 `{ rows: [[cell, ...], ...], options: {...} }` 或 `null`（`null` 隐藏表格）。
  - `cell` 字段：`text`、`bgColor`、`textColor`、`align`、`fontSize`、`bold`、`tooltip`、`colSpan`、`rowSpan` 等。
  - `options`：`position`（九宫格位置如 `'top-right'`、`'bottom-left'` 等）、`margin`、`cellWidth`（数字/数组/`'auto'`）、`cellHeight`、`widthPercent`、`heightPercent`、`rowWeights`、`fontSize`（数字或 `'auto'`）、`borderColor`、`borderWidth`、`background`。
- `background` / `barColors`：返回**长度严格等于 `bars.length`** 的数组，元素为颜色字符串或 `null`（`null` 表示不动该根）。`barColors` 改的是主图价格蜡烛颜色（不改共享数据），多个指标同时改色时后写覆盖先写，移除指标恢复原色。`/charts` 不支持 `background` 返回 `[{ colors, overlay, plot }]` 列表形式，只收每 bar 一色数组（且画在指标所在面板，想给主图蜡烛背景染色请设 `placement: 'onchart'`）。
- `alerts`：数组元素 `{ id, title, message, when, frequency? }`。
  - `id`、`title` 必填（`title` 是宿主显示文本），缺了校验器报 ERROR。
  - `when({ bars, values, settings, index })` 返回布尔；`message` 为字符串或函数。
  - **只在尾部变化时每根新 bar（或一次追加多根时逐根）评估一次**；首次加载历史、修改参数、翻页补历史、切换标的都不触发。不要试图用 `store` 记录状态去绕过这个设计。告警经宿主 `chart.on('indicator:alert')` 投递，**不会自动下单**。

## 7. calcTail、attach 与 Tier-2 外部数据源

- `calcTail(bars, settings, fromIndex, previous, store, ctx?)`：
  - 只在纯尾部变化时被调用；`fromIndex = previous.length - 1`（运行时传入 `previousCount - 1`），上一根末 bar 可能被 tick 改写，所以**至少重算一根已有 bar**。
  - 返回 `[fromIndex, bars.length)` 范围内各 plot 列拼接所需的完整列（或运行时契约要求的切片结果），边界值必须与 `calc` 完全一致，返回 `null` 回退全量。若边界值与 `calc` 不一致校验器报 ERROR，实时图与刷新重载结果会不一致。
  - 实现了 `markers` 时**不要写 `calcTail`**（markers 每次全量重算，省不下计算还容易出错）。
- `attach(ctx)`：
  - 每个指标实例挂载时执行一次，返回 teardown 清理函数（清定时器、`AbortController.abort()`、退订事件、`removePrimitive`）。
  - `ctx` 提供：`settings()`、`bars()`、`store`、`requestRecompute()`、`timezone()`、`now()`、`paneIndex()`、可选 `symbol?.()` / `interval?.()`、`addPrimitive` / `removePrimitive`、`emit`、`requestBars?`、`dataContext?.()`。
  - 异步取数完成后写入 `store` 并调用 `ctx.requestRecompute()` 触发重算。
  - `ctx.requestBars`（2.4.0）拉其他合约历史时**必须显式传 `exchange`**（`/charts` 的 provider 把省略的 `exchange` 当成空字符串而非默认交易所；同所可从 `ctx.dataContext?.()?.exchange` 读）。不支持或拒绝时如实标记 unsupported，不伪造序列。
- Tier-2（自带外部数据源、需随行情订阅推送的指标）：用库导出 `createTier2Indicator({ id, name, placement, inputs, plots, refetchOn, fetch({ settings, bars, from, to }), subscribe({ settings }, push) })`。
  - `fetch` 返回 `[{ time, values: { [plotKey]: v } }]`；`subscribe` 返回退订函数。
  - 对齐语义：每根 bar 取时间**不晚于**该 bar 时间的最近一个外部数据点，不插值、不前看（未来数据不外泄），首个外部点之前为 `null`。

## 8. 从 Pine/脚本语言概念映射到本契约

| 源概念 | 本契约写法 |
|---|---|
| `overlay=true / false` | `placement: 'onchart' / 'pane'` |
| `input.int/float/bool/color/session/string` | `inputs` 中对应 `number/boolean/color/text` 类型（session 用 `text` + `parseSessionSpec`） |
| `plot(x, color=..., offset=n)` | `plots` 声明 key + `calc` 返回同名等长列 + `style` / `colorBy` / `offset` |
| `plotshape/plotchar` | `markers()` |
| `hline` | `levels(settings)` |
| `fill` | `fills`（颜色用 `color` input + `colorUpKey/colorDownKey`） |
| `bgcolor` | `background()`（每 bar 一色数组） |
| `barcolor` | `barColors()` |
| `plotcandle` / Heikin Ashi 蜡烛 | `type: 'candlestick'` + `ohlc: { open:'o', high:'h', low:'l', close:'c' }` 四列 |
| `line.new/box.new/label.new/linefill` | `draws()` 的 `line`/`box`/`label`/`polyline`（锚点用 `{time, price}`） |
| `alertcondition` | `alerts[]`（仅尾部触发） |
| `x[1]`（历史引用） | 循环里 `arr[i - 1]` 且先判 `i >= 1` 与非空 |
| `na` | `null`（配合 `nulls()` 转换 helper 输出的 NaN）+ `!= null` 守卫 |
| `barstate.isnew/confirmed/realtime` | `ctx?.barState?.isNew` 等 |
| `session` 过滤 | `parseSessionSpec` + `inSessionAt` / `sessionFlags`（注意星期编号约定） |
| `request.security(sym, tf, expr)` | 同合约高周期用 `securitySeries(bars, tf, opts)`；跨合约用 `attach` + `ctx.requestBars` 或 Tier-2，绝不手搓不齐桶 |
| 参数非法时报错 | `throw new IndicatorInputError(msg)`（2.6.0 起重载时保留错误态而不阻断其他指标恢复） |

---
来源：OpenAlgo 原料 `.claude/skills/chart-indicator/reference/contract.md` 整理翻译，遵循 AGPL-3.0-only（上游 `https://github.com/marketcalls/openalgo`）。
