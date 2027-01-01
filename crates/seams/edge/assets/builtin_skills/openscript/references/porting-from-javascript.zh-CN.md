<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/openscript 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# 把 JavaScript 图表指标移植为 OpenScript Study

本文适用于把 `openalgo-charts` 自定义 JS 指标（`registerIndicator` 描述对象，见 `chart-indicator` 技能）或同类图表脚本逐语句翻译为 OpenScript `study()`。**原实现就是规格**：逐语句照搬它的算式与状态，不要按指标名称套「标准教科书公式」——两边不一致时以原实现语义为准修正移植版。

## 1. 移植四步与结构对应

1. 先完整读原描述对象：每个 `inputs` 的 `key` 对应移植版变量名（保留相同的 label、default、min、max、step 与 options 大小写）；每个可见 `plot` 保留标题、颜色、宽度与样式；`markers`、`fills`、`levels`、`table` 等逐条映射。
2. 把 `calc` 里的 `for (let i = 0; i < bars.length; i++)` 循环体展开为顶层语句（每根 bar 执行一次），循环外携带状态的 `let` 改为 `var`。
3. 遇到 JS 图表 helper 先查下表，**不要直接拿同名 OpenScript 内建函数替换**（语义不同的居多）。
4. 在 `/charts` 编辑器编译，并在同一批 K 线与参数下对比两边数值（见第 11 节核对方法）。

| 原 JS 写法 | OpenScript 写法 |
|:--|:--|
| `values[i - k]` | `x[k]` |
| `i === 0` / `i > 0` | `bar.isFirst` / `bar.index > 0`（或 `not bar.isFirst`） |
| 列里的 `NaN` 或 `null` | `none` |
| `Number.isFinite(x)` | `not isNone(x)` |
| `Number.isFinite(x) ? x : 0` | `orElse(x, 0)`（仅限原实现确实把缺失当 0 处） |
| 循环外声明的 `let` | `var name = none` |
| `Math.max(a, b, c)` | `max(max(a, b), c)`（`max` 只收两个参数，三个报 `OS3001`） |

## 2. 同名但算得不同的 helper（实测对照）

| 原图表调用 | 原行为 | OpenScript 正确移植 |
|:--|:--|:--|
| `ema(values, n)` | **以首个值 `src[0]` 为种子**，从第 0 根起就有值 | **不是 OpenScript `ema`**（后者以 SMA 播种、`len-1` 根才出值）；用下方 `emaFromFirst` |
| `smaSeededEma(values, n)` | 以首 `n` 个简单均值为种子，第 `n-1` 根出值 | `ema(src, n)`（对开头缺失或有空洞的序列同样如此） |
| `highestBars(v, n)` / `lowestBars(v, n)` | 返回 `0` 或**负偏移** | OpenScript 同名函数返回**正的历史根数**，移植时取负 |
| `supertrend(bars, period, factor)` | 第 `period - 1` 根首次出值 | `supertrend(factor, period)` 第 `period` 根首次出值（晚一根），之后线值与方向符号一致 |
| `percentileNearestRank(v, n, 50)` | 偶数 `n` 取中间两个值中较小者 | `median`/`percentile` 做插值；需排序窗口副本后取元素 |
| 对含空洞（缺失值）序列用 `highest` | 跳过缺失值 | OpenScript `highest` 窗口内只要有一个缺失就整窗为缺失（无空洞数据两者一致） |
| `sessionFlags(times, spec, zone)` | 星期 `1` = 周日 … `7` = 周六；起止相等表示全天 | `session.isIn(spec, zone)` 星期 `1` = 周一 … `7` = 周日，起止相等是**空窗口**；星期数字映射用 `mod(d + 5, 7) + 1` |
| `Math.round(x)` | 半数向正无穷取整（`-2.5` → `-2`） | `round` 半数远离零（`-2.5` → `-3`）；要 JS 行为写 `floor(x + 0.5)` |
| `a % b` | 符号跟随被除数 `a`（`-1 % 3` 为 `-1`） | `mod(a, b)` 向下取整余数，符号跟随 `b`（为 `2`） |
| `Math.log(0)`、`x / 0`、溢出 | `-Infinity` / `Infinity` | 一律为 `none` |

逐根完全一致、无需改写的项：`sma`、`rma`、`wma`、`stdev`、无空洞序列的 `highest`/`lowest`、`atr(high, low, close, n)` 对应 `atr(n)`、`rsi(values, n)` 对应 `rsi(src, n)`、`trueRange` 对应 `trueRange()`、`rollingSum` 对应 `sum`、`alma`、`linreg`、`pivotHigh`/`pivotLow`（两者都在确认 bar 报告拐点，即拐点后 `right` 根）、`cci(hlc3, n)` 对应 `cci(n)`（`cci` 不收 source 参数，`cci(close, 14)` 报 `OS3001`）。

图表版 `ema`（最常见的移植源）等价写法——每个调用点各自持有独立的 `var e`，支持嵌套 `ema(ema(close, 14), 14)`：

```text
fn emaFromFirst(src, len) =>
    var e = none
    a = 2 / (len + 1)
    e = isNone(e) ? src : src * a + e * (1 - a)
    e

plot(emaFromFirst(close, 14), "EMA")
```

原 JS 返回步进函数的闭包工厂（如 `makeEma()`）同理：写成一个带 `var` 状态的 `fn`，每条序列各调用一个 `fn`。

## 3. 缺失值 `none` 与 JS `NaN` 的四点差别

1. **除零、`log(0)`、`log` 负数、`exp` 溢出都是 `none`，不是无穷大**。原 JS 靠 `Math.max(-Infinity, 0)` 或 `exp(-Infinity)` 收敛为数字的边界必须显式写出守卫：
   ```text
   // 原 JS: Math.max(Math.log(Math.sqrt(0.5*(p-1)))/Math.log(2)+2, 0)，p=1 时为 0
   // 错：log(0) 是 none，max(none, 0) 是 none
   root = sqrt(0.5 * (period - 1))
   len1 = root > 0 ? max(log(root) / log(2) + 2, 0) : 0
   ```
2. **与 `none` 的相等/不等比较是真实布尔结果**：`>`、`<`、`>=`、`<=` 遇到 `none` 得 `none`（在 `if`/三元里走 false 分支，与 `NaN` 一致）；但 `none == 1` 是 `false`，**`none != 0` 是 `true`**！原 JS 的 `Number.isFinite(v) && v !== 0` 不能写成 `v != 0`，必须写 `not isNone(v) and v != 0`。
3. **逻辑运算保留 `none`**：`none and true` 是 `none`、`false and none` 是 `false`、`true or none` 是 `true`、`not none` 是 `none`。放在 `if` 里按假处理没问题，但若赋给 `var` 或取反继续传递，`none` 会一路传下去；原 JS 守卫保证为布尔处用 `toBool(cond)` 或 `orElse(cond, false)` 落定。
4. **`var` 递归里一旦混入一个 `none` 就永远恢复不了**：
   ```text
   // 错：第 0 根 close[1] 是 none，total 从此永远是 none
   var total = 0.0
   total = total + close[1]

   // 对：对应原 JS 的 if (!Number.isFinite(x)) continue，缺失根保持状态不变
   var total = 0.0
   if not isNone(close[1])
       total = total + close[1]
   ```
   无空洞的价格数据掩盖这个问题；分母可能为 0 的比值或预热期均值的派生序列一定会暴露。

## 4. 第 0 根、`x[1]` 与 `var` 历史读取

- `x[1]` 在第 0 根是 `none`。若原循环从 `i = 1` 开始且第 0 根留空，这通常自动吻合；若原写法是 `i > 0 ? src[i-1] : src[i]`，显式写 `bar.index > 0 ? close[1] : close`。
- **在重赋值那一行之前读 `var x`，与在任何位置读 `x[1]` 都是上一根 bar 的最终值**；前两根是 `x[2]`。把递推里的 `out[i-1]`、`out[i-2]` 写成重赋值上方的 `x` 和 `x[1]` 会整体错位一根：
  ```text
  var x = 0.0
  out1 = x[1]     // 上一根最终值；若写 x 则是同一根未更新前的初值/旧值，且第 0 根行为不同
  out2 = x[2]     // 前两根最终值
  x = 0.5 * close + 0.3 * orElse(out1, close) + 0.2 * orElse(out2, close)
  ```
  注意第 0 根上 `x` 读到 `var` 初始值（如 `0.0`），`x[1]` 读到 `none`，按原 JS 播种值选。
- 普通非 `var` 名字不能在定义前引用自己的历史（`x = 0.5 * close + 0.5 * orElse(x[1], close)` 报 `OS2001`）。必须 `var x = none` 后用 `orElse(x, close)`。

## 5. 有状态调用必须在顶层（`OS8001` 三元分支同样中招）

`if` 分支内的 `ema`/`sma` 会漏掉部分 bar 的推进（`OS8001`），**三元表达式的分支也一样**，因为只有被选中的分支会执行：

```text
// 错：OS8001，ema 只看到了 close > open 的那些 bar（实测 1463 根里有 741 根结果不同）
up = close > open
trendLine = up ? ema(close, 20) : close

// 对：顶层无条件算好，分支只选结果
emaLine = ema(close, 20)
trendLine = up ? emaLine : close
```

`useEma ? ema(close, 20) : sma(close, 20)` 这类均线切换菜单也会报两次 `OS8001`（即使 input 固定不变恰好结果对，也要改成顶层都算好再二选一）。含 `var` 或调用有状态内建的自定义 `fn` 同样是有状态的；只含纯算术、循环和历史读取的 `fn` 才可放进分支。

## 6. 自定义函数 `fn` 的隐形边界

- **函数体内直接读顶层 `input` 得到的是 `none`（数字输入）或 `false`（布尔输入），且零诊断警告**——编译全绿但画图全空或过滤全拒。这是移植中最贵的坑。**所有设置项一律作为参数传进 `fn`**（顶层复制一份常量 `lenSetting = len` 再读也可；顶层常量、序列和 `var` 名在函数体内能正常读到）。
- `table` 句柄同理：在函数体内引用顶层 `t` 调 `cell(t, ...)` 不写任何格子也不报错，必须把表格句柄作为参数 `grid` 传入。
- 函数体内不能给顶层普通变量赋值（`total = total + v` 会被当作声明局部变量而撞名报 `OS2002`）；但可以原地修改顶层 `var` 数组（`push`、`set`、`shift`），修改会保留。
- 形参或局部变量名不能与任何顶层名字同名（哪怕顶层声明在文件更后面），否则报 `OS2002`；辅助函数变量名用全局独有的名字。
- **局部变量没有历史，参数有**：局部 `d[len]` 报 `OS2004`；序列在顶层算好作为参数传入后即可在函数体内用 `src[len]`。
- **以 `if`/`else` 语句块结尾的函数体返回 `none`**（编译通过！）。结尾用表达式或三元：`fn pick(v) => v > 0 ? 1 : -1`。
- 对无类型标注的参数直接写数组字面量 `[a, b]` 报 `OS2015`：加类型标注 `fn pair(a: number, b: number)`。

## 7. 循环、预算与声明细节

- `for i = 0 to n - 1` 在 `n` 为 0 时执行 **0 次**；区间从不倒着数，`for k = 1 to 0` 不执行（字面量倒序区间报警告 `OS8015`）。
- `src[k]`（`k` 为循环变量）读历史，在第 0 根之前返回 `none`，天然复现原 JS 左边缘的部分窗口。
- **单根 bar 所有循环共享 2,000,000 次迭代预算**，超支报 `OS5001` 并中止该根执行（不会静默 break）。确需更大预算在声明下一行写字面量 `limits(loops = 4_000_000)`（别处写报 `OS3014`，用 input 报 `OS3015`）。优先检查能否把只依赖输入参数的权重表用 `var` 数组在首次循环建一次复用。
- **没有 `:=`**：重赋值用 `=`，也支持 `+=`、`-=`、`*=`；`:=` 报 `OS1018`。
- **类型标注只允许写在 `var` 上**：`vals: array<number> = []` 报 `OS1018` 并连带 `OS2001`；每根新建的数组写 `vals = []`（由首个 `push` 推断类型），跨根保留的写 `var vals: array<number> = []`。
- **保留字（`OS1019`）**：`and array as bool break case color continue default else false fn for if import in is live map matrix none not number or return series step string strategy study switch to true type var while`（`step` 最常踩，并连带后面的 `OS3012`/`OS1012`/`OS1022`）。
- **库名占用（先报 `OS2002` 再报 `OS2014` "is a function"）**：移植者最常撞的变量名是 `alpha`（颜色 alpha 函数）、`count`、`size`、`sum`、`avg`、`max`、`min`、`log`、`change`、`sign`、`cum`、`signal`、`level`、`median`、`percentile`、`stdev`、`variance`、`correlation`、`highest`、`lowest`、`pivotHigh`、`pivotLow`、`rising`、`falling`、`cross`、`ma`、`ema`、`sma`、`rma`、`wma`、`hma`、`dema`、`kama`（未实现但名字仍被占）、`atr`、`rsi`、`cci`、`cmo`、`mfi`、`mom`、`obv`、`nvi`、`pvi`、`eom`、`fisher`、`hv`、`oi`。可用安全名如 `rsiValue`；确认空闲的名字有 `range`、`window`、`source`、`src`、`width`、`period`、`offset`、`order`（注：顶层独立变量 `order` 可用但建议避开 `order.` 命名空间混淆，优先用 `trend`/`upper` 等）、`line`、`tr`、`beta`、`lambda`、`delta`、`gain`、`weight`、`day`、`month`、`year`、`trend`、`mid`、`upper`、`lower`、`spread`、`slope`、`gap`、`body`。

## 8. 标记（`signal`）、拐点回标与绘图对象

- `signal(text, color = ..., at = ..., shape = ...)` 只在运行的那根 bar 打标，**没有 `offset` 和 `size` 参数**（写了报 `OS3002`）。`at`、`shape`、`color` 在 bar 0 前固定：颜色必须是**字面量**（如 `#26a69a`）或 input；命名顶层颜色常量会报 `OS3003`（并伴随 `OS6018` 编译器内部提示）。按 bar 变色的信号写两个调用点，用文本是否为 `none` 开关：
  ```text
  up = close > open
  signal(up ? "Up" : none, color = #26a69a, at = "below", shape = "triangleUp")
  signal(up ? none : "Down", color = #ef5350, at = "above", shape = "triangleDown")
  ```
- 10 个合法 `shape`：`label`、`arrowUp`、`arrowDown`、`triangleUp`、`triangleDown`、`circle`、`square`、`diamond`、`cross`、`flag`。`labelUp` 报 `OS3008`，改用 `shape = "label"` 配 `at = "below"`。空文本 `""` 也会记录一个标记（保留无字形状，不要编造文字）。
- **晚几根才确认的拐点画回历史 bar**：用 `plot` 配 `style = "lineWithMarkers"` 和**负字面量** `offset`（如分型高点 `high[2]` 在确认根计算，`offset = -2` 画回两根前）。
- `plot` 的 `offset` 在 bar 0 前固定：只能是字面量、或**整个值就是一个 input**（`offset = right` 合法），`-right` 表达式或命名常量报 `OS3025`/`OS3003`/`OS6018`。回标距离由用户设置控制时，改用 `draw.label(time[right], high[right], "P", textColor = red)` 画在早期 bar 的时间上（注意 `draw.label` 默认底板 `color = none` 无底色、文字 `textColor` 默认白色，要显式设 `textColor`）。若原指标在确认区间结束后往一段长度可变的历史区间回填数值，`plot` 无法精确表达，如实向用户说明而非静默近似。
- **限制绘图对象数量上限**：把句柄放进 `var marks: array<label> = []`，超过原上限时 `draw.delete(shift(marks))` 同步移除最老对象与句柄（只删不 `shift` 会报 `OS8019`）。脚本最多持有 10,000 个绘图对象，第 10,001 个报 `OS5010` 中止运行。

## 9. 线型、水平位（`level`）、表格（`table`）与输入（`input`）

- `plot` 样式只有 `line`、`lineWithMarkers`、`step`、`area`、`histogram`、`column`；**没有虚线 plot**（`style = "dotted"` 报 `OS3008`，`lineStyle` 参数报 `OS3002`），画实线并向用户说明。而 `level` 支持 `style = "dotted"`、`"dashed"`、`"solid"`（不指定默认虚线；原 JS level 无 `dashed`/`lineStyle` 时同样默认虚线）。
- **level、input、table 的标题在同一文件内必须唯一**（含跨 group，重复报 `OS3017`）；原脚本不同组里都有 `"Length"` 时给标题加前缀区分（input 的 key 不受影响）。
- level 与表格的 `bgColor` 必须是常量：`fade(#787b86, 70)` 或 `withAlpha(#787b86, 0.3)` 可编译，里面放命名颜色变量报 `OS3003`。JS 的 `withAlpha(c, a)` 对应 OpenScript 的 `fade(c, 100 - 100 * a)`。
- `table` 位置只有四角 `topLeft`、`topRight`、`bottomLeft`、`bottomRight`（写 `"bottom-right"` 报 `OS3008`）。位置参数只能是字面量或整个 input（其 options 为这四个字符串）。原脚本若用 `"bottom-right"` 等九种位置菜单，保留原 input 字符串菜单 key，建四个角的表格，在最后用三元选出目标句柄写 `cell`；表格自身不要设整体 `bgColor`/`borderWidth`（会显示成空块），只给单元格上色。`table`/`cell` 不支持 `textSize`（报 `OS3002`）：保留原 `size` input 以维持 key 一致，但向用户说明它在此不生效（会有未读取警告 `OS8018`）。
- **input 的 key 就是它赋值给的变量名**（写在表达式里未赋给变量的 `input` 用**标题 title** 作 key）。`input` 没有 `key` 参数（报 `OS3002`）。若原 key 撞上库名（如 `alpha`），可不赋值变量、直接把 `"alpha"` 作标题：`smoothing = clamp(input(0.07, "alpha", min = 0.01, max = 1), 0.01, 1)`（副作用是设置弹窗标签显示为 `alpha`）。
- `options` 必须是字符串数组（`options = [2, 3]` 报 `OS3011`）。数值菜单改为同范围的 number 输入：`input(2, "Poles", min = 2, max = 3, step = 1)`。
- 原脚本声明了却从未读取的 input 也照样声明，保证 key 一致（警告 `OS8018`，向用户说明该项无效果）。

## 10. 时区、日历与数学

- **未知时区名在运行时报 `OS6005` 中止脚本**（编译期不查，`orElse` 也抓不住，无法预测试探）。JS 能接受的 `"EST"`、小写 `"utc"` 会被拒绝，须用标准 IANA 名称（如 `"Asia/Shanghai"`、`"UTC"`）。
- `date.hour(time)`、`date.dayOfWeek(time)` 等要带 `time` 参数（裸写 `date.hour` 报 `OS2014`）；`chart.now` 也是函数（要写 `chart.now()`）。`date.dayOfWeek` 与 `session.isIn` 一致：`1` = 周一 … `7` = 周日。
- 裸函数名：`exp`、`sqrt`、`pow`、`log`（自然对数）、`log10`、`abs`、`floor`、`ceil` 直接调用（写 `math.exp` 报 `OS2001`）；`math.cos`、`math.sin`、`math.atan`、`math.atan2`、`math.pi` 在 `math` 命名空间下。
- `math.tanh`、`math.sinh`、`math.cosh` 未实现（`OS2020`），用 `exp` 手写防溢出公式：`tanh` 可写 `e = exp(-2 * abs(v))` 后 `sign(v) * (1 - e) / (1 + e)`。
- `/` 永远是实数除法：`7 / 2` 为 `3.5`。
- 三角/超越函数族（标 not portable 者）依赖宿主数学库，末位精度可能跨平台差一位；正常交易阈值比较无影响，依赖末位精度的比较需注意。

## 11. 数值一致性核对（Compile ≠ Parity）

编译通过只说明名字和类型解析成功。一致性核对是把原 JS 的 `calc` 和编译后的移植版在**同一组 bars、同一组 settings** 上跑，逐根比较每个 plot 列（比较的是应用 `offset` 之前的原始列值，数值容差可用 `1e-9 + 1e-6 * max(abs(a), abs(b))`）。本技能释放目录不含上游 `.claude` 里的 Node 脚本，但如果在 `.lvpa` 成品或上游仓库能找到 `openalgo-script` 与 `openalgo-charts` 两个包（如 `frontend/node_modules/` 下），可用 Node 脚本分别调用 `openalgo-script` 的编译/运行接口与 `openalgo-charts` 执行 `descriptor.calc` 做逐根比对；没有本地 Node 依赖条件时，在 `/charts` 编辑器编译后把同一指标与原指标同时挂到图表上目视并读数对比，并如实说明做了哪种核对。

无论用哪种方式核对，都要覆盖以下数据与参数，否则漏检：
- 每个菜单选项、每个布尔开关、每个数值输入的最小值、极小值（1、2）与最大值，而不只是默认值；
- 参数调到**确实能触发信号**的组合（默认条件过于严苛两边都不画线等于没比）；
- 含缺失/空洞的 K 线（原 JS 侧 `NaN`、OpenScript 侧 `none` 对应），涉及时段/日历逻辑时含时间跳空的 K 线；
- 涉及时区时换非 UTC 时区（如 `Asia/Shanghai` 或交易所时区）运行比对。
