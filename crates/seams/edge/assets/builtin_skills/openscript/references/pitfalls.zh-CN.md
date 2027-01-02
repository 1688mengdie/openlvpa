<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/openscript 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# OpenScript 常见陷阱与编译诊断码

按危害排序：前半部分是「编译能过、能出报告，但跑的是另一个策略」的静默错误；后半部分是警告与编译器直接拒绝的错误码。排查时以诊断码为准，提示文案可能随小版本微调。

## 一、编译通过但策略跑错的坑

### 1. `buy`/`sell` 按数量增减仓位，不设方向
持多 1 手时写 `sell(qty = lots)` 结果是**空仓**，不会开空，权益曲线看起来还很正常（只是从不吃空单）。
正确反手写法（两者不同，见 `strategies.md`）：
```text
buy(qty = lots + abs(pos.size), tag = "Up")   // 一张单，目标净仓 lots
order.reverse()                               // 两张单，新仓 = 旧仓原数量
```

### 2. 缺失值（`none`）不是零，预热期最易被填假值
`sma(close, 20)` 在前 19 根（索引 0～18）返回缺失，对缺失的算术与比较结果仍是缺失（不会触发信号）。
错误写法：`trend = orElse(sma(close, 200), close)` —— 第 0 根 close 就「高于均线」，200 日均线策略从第 1 根就开始交易。
同理：OI 或 `delta` 缺失时保持缺失，不要用 `orElse(oi, 0)` 把无持仓数据伪造成 0。

### 3. `highest(high, 20)` 包含当前这一根
```text
broke = close > highest(high, 20)      // 错：收盘价很难超过含本根 high 的 20 根最高价
broke = close > highest(high, 20)[1]   // 对：与本根之前 20 根的最高点比较（即前一根视角的通道上轨）
```

### 4. 状态（`>`）不是交叉事件（`crossUp`）
`fastLine > slowLine` 在整段多头期间每根都成立；`crossUp(fastLine, slowLine)` 只在交叉完成的那一根成立。用前者加 `pos.isFlat` 会在趋势中段某次偶然空仓时再追进去，报告的成交时点完全偏离原意。

### 5. 第 0 根没有前一根 `[1]`
`turnedUp = isLong and not isLong[1]` 在第 0 根可能误为真，导致每个回测第一根就开仓。写成 `not bar.isFirst and isLong and not isLong[1]`。

### 6. `session.isIn` 窗口格式写错也能编译且永远为假
合法格式是 `HHMM-HHMM`（可带 `:12345` 星期，1=周一…7=周日；结束 `2400` 允许；结束早于开始表示跨午夜）。`"925-1500"`、`"2500-1500"`、`"0925-1500:8"` 都能编译，只是每根 bar 结果都是缺失（假），策略永不进场。用眼看一遍格式，再回测看交易列表里确实出现了入场。

### 7. 盘中周期读取与整数倍约束（0.9.0 口径）
- `/charts` 图表与回测里支持任意分钟周期读取（如 10m 图上读 `"15"` 或 `"3"`）；**服务端部署策略仍要求被读周期是部署周期的整数倍**。
- 0.9.0 起盘中 bar 从 session 开盘时刻起算（NSE 09:15 起，小时 bar 为 09:15–10:15；国内期货按交易所实际 session 起点对齐）。旧版（<0.9.0）从半点对齐的 10/20/30/60 分钟读数升级后数值会变。
- 均线要放进 `req.timeframe` **里面**算：
  ```text
  hourEma = req.timeframe("1h", ema(close, 20))   // 20 根小时收盘价的 EMA
  wrong   = ema(req.timeframe("1h", close), 20)   // 在图表 bar 上对「每小时才变一次的值」做 20 根图表 bar 的均值，完全不同
  ```
- 粗周期确认（默认 `mode = "confirmed"`）：只持有**上一根已收盘**的粗周期值。例如 09:15–10:15 的小时 bar 到 10:15 那根图表 bar 才进入小时 EMA，09:15–10:14 之间持有上一 session 最后一根小时值（不偷看未走完的 K 线，不重绘）。`mode = "developing"` 跟随未收盘粗 bar，会在 bar 内重绘。
- 0.9.0 图表端 bug：在比读取周期粗的图上读取更细且能整除的周期时，带 `m` 后缀拼写可能因与 base 同名不拉取数据（如 5m 图上 `req.timeframe("1m", close)` 每根缺失且 `req.error` 有记录）；写成裸分钟数 `"1"` 可正常拉取，`interval` 类型输入（`kind = "interval"`）保存的是带单位拼写也可能踩中。

### 8. 用 `var` 永久记住交叉价位会把 K 线压成一条细带
`var crossLevel` 存下上次交叉价后，在趋势行情里可能停留在几周前、离现价极远；图表自动缩放会把所有 plot 值包进去，K 线被压扁。用 `sinceCross` 计根数，超过限制后 plot `none` 隐藏（参考 `examples.md` 的 MTF 示例）。

## 二、警告码（不阻止编译，但必须读）

- **`OS8001` 分支内的有状态调用**：`if close > open \n sma(close, 20)` —— `sma` 只在分支成立的那几根推进，得到的是「跳过了部分 K 线的序列」的 20 周期均值，不是 20 根均线。**把状态函数提到顶层无条件计算，分支里只用它的结果。**
- **`OS8005` lookahead 未来读取**：`req.timeframe(..., mode = "lookahead")` 或 `lookahead: true` 让粗周期最终值在周期刚开始的那根细 bar 就可用，回测收益虚高、实盘无法复现。默认用 `"confirmed"`。
- **`OS8019` 已删除的绘图对象仍被变量持有**：`draw.delete(x)` 后还引用 `x`，对象状态不一致；删除后置 `none` 并不再引用。
- **`OS8010` / `OS8018` 赋值后从未读取 / 声明后从未读取**：通常是漏接了条件或复制代码残留，逐一核对清理。

## 三、编译器拒绝的错误码

- **`OS2020` 名字存在但当前版本未实现（planned）**：常见于 `order.qtyForRisk`、全部 `leg.*`、全部 `book.*`、`cvd`、`kama`、`coppock` 等 95 个未实现名。改用已实现函数或手写等价算式（如风险手数写 `floor(risk / stopDistance)`）。
- **`OS3002` `order.bracket` 参数写错**：参数是 `loss = <距离>`、`profit = <距离>`，没有 `stop` 或 `target` 参数。
- **`OS2010` 把值当函数调用**：如 `session.isLastBar()`；`session.isLastBar` 是布尔序列值，不加括号。
- **`OS2002` 重复定义库已有名字**：变量名与内建函数/名称撞车（或同名重复声明），换个变量名。
- **`OS7016` `close(tag = ...)` 的 tag 没有对应下单**：`close` 的 tag 必须与某个 `buy(..., tag = ...)` 或 `sell(..., tag = ...)` 完全一致；要平全部仓位写无参 `close()`。
- **`OS3023` 未声明多腿却写了 `leg` 参数**：当前版本多腿 `leg.*` 未实现，去掉 `leg` 参数或改用 `/strategy` 模块。
- **`OS3006` / `OS3007` 把 `plot`、`fill`、`input` 写进 `if` 分支**：声明与绘图语句定义固定形态，只能在顶层。想按条件隐藏某条线，保持顶层 `plot(...)`，把值写成条件表达式（条件不满足时给 `none`，如 `show ? line : none`）。
- **`OS3025` 声明选项里写了依赖 input 的动态表达式**：`strategy(...)` / `study(...)` 的声明参数（如标题、overlay 等固定形状项）不能是随输入变化的运行期表达式。
- **`OS3020` `fill` 传了标题字符串而不是 plot 句柄**：`plot(...)` 返回句柄，`top = plot(...)` 后用 `fill(top, bottom, color)`；写 `fill("Upper", "Lower", ...)` 报错。
- **`OS1018` 写了 `:=`**：OpenScript 没有 `:=` 赋值运算符，`var` 重新赋值直接写 `=`。
- **`OS3008` `signal` 的 `shape` 不在十个合法词内**：从编辑器补全或示例的合法形状名中选（如 `"label"`）。
- **`OS7001` 在 `study()` 里用了交易/持仓名**：`pos`、`buy`、`sell`、`close(tag)`、`order.*` 只能用于 `strategy()`。
- 其它运行期/引擎码：`OS4008` 表格单元格越界（声明的 `table` 行列尺寸不够）；`OS6006` 服务端 runner 不支持该指令（如 `req.symbol` 或策略里的绘图/表格）；`OS6015`/`OS6002` 部署周期整数倍不符；`OS6025` 平台交给引擎的某根 bar 缺少时间戳（数据侧问题，报告合约与周期给数据链路排查，不改脚本逻辑掩盖）。

## 四、语言细节与工程纪律

1. **`log` 是自然对数（ln）**，不是以 10 为底；以 10 为底用 `log10`。
2. **只有 19 个颜色常量**：`aqua, black, blue, brown, fuchsia, gray, green, lime, maroon, navy, olive, orange, pink, purple, red, silver, teal, white, yellow`。**`transparent` 不是颜色名**——要透明或「不画/不着色」用 `none`（或 `fade(color, 100)` 全透明）。自定义透明度/颜色用 `rgb`、`rgba` 或 `withAlpha`（非 planned 项，见 `library.md`）。
3. **三元表达式与 `none` 类型一致**：`bar.isFirst ? none : band` 合法；数值序列里统一用 `none` 表示缺失。
4. **源码与编译产物是不可分割的一次变更**：永远不要手改 `.oscript` 而留着旧 `.program.json`（hash 冲突拒存或跑旧逻辑），也不要伪造一个 `.program.json`。必须在 `/charts` OpenScript 编辑器 `Ctrl+S` 重新编译保存，让两份文件同一次生成。
