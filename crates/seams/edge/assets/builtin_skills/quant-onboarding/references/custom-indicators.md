# 原生自定义指标机制（JS 指标）与四象/乾坤使用边界

> - 来源：`docs/custom-indicators.md`（四象/乾坤参数口径另按 OpenLVPA 种子指标说明核对）
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/custom-indicators.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。四象与乾坤内置指标说明为整合包定制事实补充。

## 一、最重要的安全警告：自定义指标不在沙箱里运行！

把 `.js` 文件放进 `strategies/indicators/`，它就会成为 `/charts` 指标选择器里的一个原生指标。**但这个文件不是沙箱脚本**：

- 它是**运行在以你当前登录身份的 OpenAlgo 网页上下文里的普通 JavaScript**，拥有你的登录会话 Cookie。
- 理论上它能调用 `/api/v1/`（包括下单接口）、读取你的持仓、向你发起的任何网络地址发送数据——**等同于你自己把一段脚本粘贴进浏览器控制台执行**。
- 铁律：**只添加你逐行读懂了的指标**。从论坛、群聊或陌生人手里拷来的 `.js` 指标，先读完源码确认没有可疑请求再放进目录。OpenLVPA 自带的四象 `sixiang.js` 与乾坤 `qiankun.js` 属种子内置并随释放落位的指标。

## 二、它是怎么被加载的（为什么不用重新编译前端）

目录：`strategies/indicators/`（在 OpenLVPA MiniApp 内即 `<MiniApp根>\app\strategies\indicators\`）。

与 OpenScript 或 Python 策略不同，图表在运行时通过 HTTP 动态加载 JS 模块：

```
/charts  ->  terminal.ts loadIndicators()
  1. import 'openalgo-charts/indicators'      （先加载内置指标）
  2. GET /custom-indicators/index.json        （取自定义指标文件清单）
  3. import each /custom-indicators/<file>.js （动态 import 每个文件）
  4. call its default export with the charting API
```

- **自定义指标在内置指标之后注册**：如果自定义指标复用某个内置指标的 `id`，会**覆盖**同名内置项，而不是被内置项覆盖（四象与乾坤使用独立 `id`：`taiji-sixiang`、`taiji-qiankun`）。
- 目录受 `.gitignore` 忽略，不会被提交进 git 或被 `git pull` 覆盖；OpenLVPA 重释放时目录内容按 MiniApp 释放策略处理，自己写的额外指标建议另行备份。
- 因为不经过打包编译，**只能写纯 JavaScript**：不能写 TypeScript 类型标注、不能写 JSX、不能写 `import` 包语句（需要的东西都从默认导出函数收到的参数里解构）。

## 三、最小可运行例子与硬性契约

保存为 `strategies/indicators/my_sma.js`：

```js
export default function ({ registerIndicator, sourceValues }) {
  registerIndicator({
    id: 'my-sma',
    name: 'My SMA',
    category: 'Custom',
    placement: 'onchart',
    inputs: [
      { key: 'length', type: 'number', label: 'Length', default: 20, min: 1, step: 1 },
      { key: 'source', type: 'source', label: 'Source', default: 'close' },
    ],
    plots: [
      { key: 'ma', type: 'line', title: 'MA', style: { color: '#4f8cff', lineWidth: 2 } },
    ],
    calc(bars, settings) {
      const src = sourceValues(bars, settings.source)
      const n = Number(settings.length)
      const ma = new Array(bars.length).fill(null)
      let sum = 0
      for (let i = 0; i < src.length; i++) {
        sum += src[i]
        if (i >= n) sum -= src[i - n]
        if (i >= n - 1) ma[i] = sum / n
      }
      return { ma }
    },
  })
}
```

### 五条最容易踩的硬规则

1. **必须默认导出一个函数**：`export default function (api) { ... }`。什么都不导出或导出普通对象，加载时报错。该函数只被调用一次，传入图表库 API 对象。
2. **`calc` 返回对象的每个 plot key 对应一个数组，长度必须严格等于 `bars.length`**：少一项不会立刻抛异常，但曲线画到一半就断掉；平台会校验第一次 `calc` 结果的数组长度和缺失 key 并报错。
3. **预热期与缺数据必须用 `null`，绝不能用 `0`**：
   - `null`、`undefined`、`NaN` 都被渲染器视为「缺口」：折线在此处断开，自动缩放（autoscale）跳过它。
   - `0` 是一个真实数值！在预热位置填 0 会把整个副图的 Y 轴下限拖到 0，导致曲线被压扁在顶部。**这也是四象/乾坤缺 `oi`/`delta` 时坚持返回 `null` 的原因**——把缺失的 OI 填成 0 会既毁掉坐标轴又伪造数据。
4. **`bars` 元素与 `time` 单位**：每根 bar 是 `{ time, open, high, low, close, volume }`，其中 `time` 是 **UTC 秒数**（不是毫秒，也不是本地时间字符串）。
5. **`calc` 在每次数据变化时都会重跑**：保持单次线性遍历，别在里面做重网络请求或死循环；读设置参数时用防御性转换（如 `Number(settings.length)`，因为用户可能把输入框清空成 `''`）。

## 四、描述符（Descriptor）字段速查

- `id`：唯一注册键；`name`：选择器和图例显示名；`category`：左侧分组名（内置指标如 `taiji-sixiang`、`taiji-qiankun` 按各自描述符归类）。
- `placement`：`'onchart'`（叠在主图价格上）或 `'pane'`（单独开一个副图窗格）。例如四象 `sixiang.js` 是副图（`'pane'`），乾坤 `qiankun.js` 是主图 K 线替换指标（八色 K 线，`placement` 叠主图）。
- `inputs`：设置弹窗字段数组，每项必须有 `default`（点「Defaults」恢复的就是它）：
  - `type: 'number'`（可配 `min`/`max`/`step`）、`'boolean'`、`'color'`、`'text'`、`'select'`（配 `options: [{label, value}]`）、`'source'`（选 close/hl2 等价格源）。
  - **不需要自己加线宽/颜色 input**：图表会自动给每个 plot 在「Style（样式）」标签页生成颜色、透明度、线宽、线型控件，初始值取 `plot.style`。自己再加一个宽度 input 只会造成两个互相不一致的设置框。
- `plots`：每条线的定义 `{ key, type, title, style }`。`key` 必须与 `calc` 返回对象的键一一对应。
- 常用可选字段：
  - `levels(settings)`：副图水平参考线（如 RSI 的 70/30）。
  - `range(settings)`：固定副图纵轴范围（如 `{min:0, max:100}`），一旦设定不会被自动缩放覆盖。
  - `fills`：两条 plot 之间的带状填色（`between: ['upper', 'lower'], colorUpKey: ..., opacity: 0.1`，颜色键必须指向一个 `type: 'color'` 的 input）。
  - `markers(ctx)`：K 线上的标签/箭头标记。返回 `[]` 清除图层。
  - `table(ctx)`：副图角落的汇总小表格；`calcTail(...)`：实时跳动时的增量重算优化（如果你同时实现了 `markers`，markers 每次仍全量重算，加 `calcTail` 省不了事）；`attach(ctx)`：实例生命周期钩子。

## 五、画 K 线（candlestick 类型 plot）与标记位置坑点

### 用四列数据画自定义 K 线

自定义配色 K 线或类 Heikin Ashi 指标用 `candlestick` 类型的 plot，需要四列而非一列：

```js
plots: [{
  key: 'kc', type: 'candlestick', title: 'K线',
  ohlc: { open: 'o', high: 'h', low: 'l', close: 'c' }
}],
// calc 返回 { o: [...], h: [...], l: [...], c: [...] }，每列长度均等于 bars.length
```

缺少某一列或某一列长度不对会直接抛错，不会静默不画。乾坤八色 K 线即基于这类 K 线绘制思路呈现八种颜色/空心实心组合（具体由乾坤源码描述符实现，保护面代码不要随手改动）。

### 标记位置（markers）的经典陷阱

- `position: 'aboveBar'` 和 `'belowBar'` **不是指 K 线的上方/下方**，而是指标自身 plot 线的上方/下方！在主图叠加指标上，你的标签会贴着自己的均线而不是贴着蜡烛。
- 想贴着蜡烛标，用 **`position: 'atPrice'` 并显式传 `price`**。`atPrice` 本身不加间距，偏移量（pad）要自己算，并随品种价格量级缩放，例如取平均 bar 振幅的一半或最新价的万分之一：

```js
const pad = Math.max(meanBarRange * 0.5, lastClose * 0.0005)
// 用 { time: bars[i].time, position: 'atPrice', price: bars[i].low - pad, shape: 'labelUp', color: '#4caf50', text: 'B' }
```

- 常用 `shape`：`labelUp`、`labelDown`、`arrowUp`、`arrowDown`、`circle`、`square`；`size`：`'tiny'`/`'small'`/`'medium'`/`'big'`。

## 六、传给默认导出函数的 API 工具箱

常用解构项：

| 工具 | 用途 |
|---|---|
| `registerIndicator(descriptor)` | 注册指标（核心调用） |
| `sourceValues(bars, source)` / `sourceValue(bar, source)` | 取整列价格源或单根 bar 的指定价格 |
| `sma`, `wma`, `rma`, `ema`, `stdev` | 均线与标准差 |
| `highest(values, n)`, `lowest(values, n)` | 滚动最高/最低 |
| `nulls(n)` | 生成长度 n 的全 `null` 数组（预热占位神器） |
| `atr`, `trueRange`, `supertrend`, `rsi` | 预置可复用研究计算 |
| `utcSecondsToZonedParts(t, zone)`, `zonedDayIndex(t, zone)` | 把 UTC 秒按指定时区拆成 `{year, month, day, hour, minute...}` 或算日桶（国内时区用 `'Asia/Shanghai'`） |
| `createTier2Indicator(descriptor)` | 构造需要外部序列数据的指标 |

### 带外部数据（如持仓量 OI）的指标：`createTier2Indicator`

如果画的东西不是图表自身 OHLCV 能推出来的（例如持仓量 OI、PCR），用 `createTier2Indicator` 包装，自己提供异步 `fetch`：

```js
registerIndicator(createTier2Indicator({
  id: 'my-oi',
  name: 'Open Interest',
  placement: 'pane',
  inputs: [{ key: 'symbol', type: 'text', label: 'Symbol', default: '' }],
  plots: [{ key: 'oi', type: 'line', title: 'OI' }],
  refetchOn: ['symbol'],   // 这些 settings 变化时重新拉外部数据
  async fetch({ settings, from, to }) {
    // 走原生 /api/v1/*；同源请求携带 Cookie 会话，apikey 先从 /auth/session-status 获取会话 Key 并显式传入
    return rows.map(r => ({ time: r.t, values: { oi: r.oi } }))
  },
}))
```

- 对齐规则：每根 K 线取 **`at or before`（早于或等于该 bar 时间）最近的一个外部点**；**绝不插值、绝不使用未来数据（无前视偏差）**；第一个外部点之前的 K 线全部为 `null`。
- **严禁把 API Key、券商 token、机器人 token 或 webhook 地址硬编码进指标文件**（也不要写进 `input` 的 `default`）：
  1. OpenAlgo 在手机/TV App 同步指标前会扫描文件内容是否包含已保存的 API Key、`APP_KEY`、`API_KEY_PEPPER`、券商 token 等敏感串；一旦命中，该指标文件会被**拒绝下发到手机/TV**。
  2. 在 OpenLVPA MiniApp 内请求 `/api/v1/history` 等接口时同源 Cookie 会话自动携带，但 apikey 不会由桥自动注入，需先从 `/auth/session-status` 读取当前会话 `api_key` 显式传入（四象/乾坤即先取 session-status 再携带 apikey 调原生 `/api/v1/history`，无私有旁路接口），不要把个人 API Key 硬编码写进指标文件。

### 对数与上下文的辅助函数

`calc` 的第 4 个可选参数 `ctx` 提供图表上下文（使用前判空，如 `ctx?.symbol`）：
- `ctx.barState`：`isNew`（新 bar）、`isConfirmed`（已收线确认）、`isRealtime`、`lastIndex`。
- `ctx.symbol`、`ctx.interval`、`ctx.timezone`、`ctx.now()`、`ctx.tickSize`。
- **tick 吸附（snap）**：画止损线、区间上下沿等「用户真要拿去挂单的价位」时，用 `tick = Number(ctx?.tickSize) || 0` 把价格四舍五入到 `tick` 的整数倍（最小跳动倍数）；均线和震荡指标则保留原精度，不必吸附。
- 时间工具：`parseSessionSpec('0915-1015')`、`session.isIn` 类辅助或 `isIntradayInterval(ctx.interval)`、`fromGradient`、`withAlpha` 等都在 `openalgo-charts` 导出的参数对象上可用（印度默认时区 `Asia/Kolkata` 在工具默认值里常见，国内使用显式传 `'Asia/Shanghai'` 更稳妥）。

## 七、四象与乾坤指标口径（OpenLVPA 内置保护面）

- 文件：`sixiang.js`（四象）与 `qiankun.js`（乾坤），随 MiniApp 释放落在 `strategies/indicators/`。
- **四象 `sixiang.js`**：副图指标，ID `taiji-sixiang`。常量参数 **`SZ=0, DL=1`**（代码内 `+0.01/+0.02` 之类只是防除零保护，可忽略）。
- **乾坤 `qiankun.js`**：**主图 K 线替换指标，只画八色 K 线**，ID `taiji-qiankun`。量价背离逻辑：D 系看 JD 环比、K 系看 JK 环比决定空心/实心（空心/实心方向以源码惯例为准），已剔除无关指标计算。常量名注意：乾坤源码对应常量名是 `T=1`（与四象 `SZ=0, DL=1` 配套设定，不要张冠李戴写成乾坤源码里叫 `SZ`）。
- **取数与缺失纪律**：两者都走 OpenAlgo 原生 `/api/v1/history` 接口和原生行情数据，**不自建私有取数接口**；固定默认参数保证开箱即用；**缺真实 `oi` 或 `delta` 数据时返回 `null` 缺口，不补零、不伪造数值**。这两项指标的代码与公式语义已列入整合包保护面，已经测试通过，用户和 Agent 都不要为了「调参好玩」去改坏源码逻辑。

## 八、手机/远控同步与故障排查

### 手机/远控（App 或浏览器打开同一 MiniApp）

- 在网页 `/charts` 上配好的指标组合、设置、画线等由网页端主导；手机 App 每次打开时读取并同步该配置（你在手机上临时改的东西会被网页端配置覆盖回去）。
- OpenLVPA 远控（手机 App / 浏览器）通过 `srcdoc`/`window.app` 原生桥加载同一 MiniApp，指标 JS 在页面上下文里运行；`GET /custom-indicators/index.json` 需要登录态，登出状态下看到「没有自定义指标」是正常的。
- 文件修改后会生成新指纹（fingerprint），客户端下次打开拉取新指纹对应的完整文件，不会拿到新旧拼接的半截文件。

### 常见问题速查

| 症状 | 原因与处理 |
|---|---|
| 指标选择器里找不到 | 文件须在 `strategies/indicators/<name>.js`，扩展名 `.js`、以字母或数字开头、不含路径分隔符；**关闭再重新打开指标选择器**（每次打开会重读目录，图表按文件修改时间破缓存）；必要时 Ctrl+Shift+R 硬刷新；Docker 部署时文件必须在容器卷内而非宿主机源码目录 |
| 图表弹出错误提示 toast | toast 内容就是真实报错原因（如 descriptor 校验失败、`placement` 非法、input type 不支持、`calc` 数组长度不等于 `bars.length` 或漏了某个 plot key）；单个文件坏不影响其他指标 |
| `module has no default-exported function` | 文件没有 `export default function (api) {...}` |
| 改完代码图表没变 | 已经挂在图上的那个指标实例保留添加时的版本；关掉重开选择器或移除后重新添加该指标 |
| 副图被压成一条平线/顶部一条线 | 预热期或缺数据位置填了 `0` 而不是 `null`，或者返回数组长度短于 `bars.length` |
| 设置面板出现带步进器的空输入框 | input 的 `type` 拼错（只支持 `number`/`boolean`/`color`/`text`/`select`/`source`） |
| 完全没加载且没有任何 toast | 检查是否已登录；在浏览器/开发者网络面板看 `GET /custom-indicators/index.json` 是否 200 |
