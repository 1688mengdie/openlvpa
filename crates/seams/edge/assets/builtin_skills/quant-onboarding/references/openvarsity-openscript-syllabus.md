# OpenScript 官方 46 章学习路径导读（Open Varsity 课程大纲译介）

> - 来源：在线 Open Varsity OpenScript 课程页 `https://www.openalgo.in/learn/openscript`（已抓取成功）
> - 来源 URL：`https://www.openalgo.in/learn/openscript`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 许可与版权：Copyright OpenAlgo/OpenVarsity authors；本文为注明来源的中文翻译整理稿，原文版权归原站作者并适用原站条款（不主张 OpenAlgo 仓库 AGPL-3.0 授权）；来源 URL：https://www.openalgo.in/learn/openscript
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。官方课程页面标注配套编译器版本 `openalgo-script 0.9.0`；原文每章附可粘贴进 `/charts` Scripts 面板直接运行的完整脚本。

## 1. 怎么用这份导读

OpenScript 官方课程（OpenScript Programming）共 **46 章、10 个模块（A～J）**。它不是罗列语法手册，而是按「写出第一个画图指标 → 加输入与配色 → 处理时间与多周期 → 避开编译与重绘陷阱 → 写出能回测部署的策略」的顺序排好的。

每一章在官网上都附一段完整可运行的脚本，你可以直接复制到 OpenAlgo 的 `/charts` → **Scripts** 面板里粘贴、编译、Add to chart 试验。对于不方便访问境外网站的 OpenLVPA 用户，本导读把全部 46 章的知识点与练习目标译成中文，你按这个目录在本地边写边查 OpenScript 内置参考手册即可自学成才。

**建议学习节奏**：新手不要一上来就跳第 42 章写自动下单策略。先把 A～C（基础语法与数据）过一遍，再学 G 的第 33、34 章（报错与重绘坑点），最后碰 J（策略与回测）。

---

## 2. 十个模块 46 章逐章中文导读

### 模块 A：基础与运算符（Fundamentals & Operators，第 01～08 章）

脚本引擎的核心模型：**每根 K 线执行一次脚本，从最老的一根开始向后跑**。

- **第 01 章：你的第一个脚本与 K 线循环（Your First Script and the Bar Loop）**
  学会写一个 5 行的最小 Study：认识 `study()` 声明、`close` 等内置序列与 `plot()` 画线，理解代码为什么不是只执行一次，而是在每根 bar 上各执行一遍。
- **第 02 章：变量、类型与 `var`（Variables, Types and var）**
  认识数值、布尔、字符串与颜色等值类型；重点掌握 **`var` 与普通赋值的区别**：`var` 声明的变量把上一根 bar 算出的值保留到当前 bar，这是记录状态（如当前是否持仓、上次信号在哪根 bar）的基础。
- **第 03 章：运算符——算术、比较、逻辑与三目 `?:`（Operators）**
  掌握全部运算符与运算优先级；重点理解 OpenScript 的**三值逻辑（true / false / none）**：当条件里含有缺失值 `none` 时，结果不一定是非真即假，学会用逻辑组合安全处理缺失值而不误触发条件。
- **第 04 章：历史运算符与序列（The History Operator and Series）**
  用 `close[n]` 或任意表达式后加 `[n]` 读取 **n 根 K 线之前**的值（如 `close[1]` 是上一根收盘价）。弄清图表开头不足 n 根历史时返回什么（`none`），为信号判断留预热余量。
- **第 05 章：缺失值——`none`、`isNone` 与 `orElse`（Absent Values）**
  核心信条：**`none` 不是 0！** 了解缺失值从哪里产生（预热不足、跨周期无数据、条件未命中），它如何在计算中传播，以及如何用 `isNone(x)` 检测、用 `orElse` 安全兜底，避免用 0 污染均线或把坐标轴拉飞。
- **第 06 章：`if`、`switch` 与循环（If, Switch and Loops）**
  掌握 `if/else` 条件分支、`switch` 多路选择、`for` 与 `while` 循环。**边界意识**：这些控制流是在「当前这一根 bar 内部」执行的，不会替你跨 bar 跳转；循环必须有明确上界，严禁写出在每根 bar 上无限循环拖死图表的代码。
- **第 07 章：编写自己的函数（Writing Your Own Functions）**
  用 `fn` 声明单行或块级函数，支持参数默认值，并理解函数内部自己维护的每次调用状态。把重复的计算逻辑封装成函数，让策略可读可维护。
- **第 08 章：字符串与文本格式化（Strings and Text Formatting）**
  用 `text()`、字符串拼接和 `str` 命名空间把数值格式化成易读文本，用于后面的标签（label）、表格（table）和警报消息（alert），例如给价格保留两位小数。

### 模块 B：Study 设置与输入参数（Study Settings & Inputs，第 09～11 章）

让用户在界面上不调代码就能改你的指标参数。

- **第 09 章：Study 设置——`overlay`、`precision`、`format` 与 `range`**
  学会 `study()` 里的声明选项：`overlay` 决定画在主图价格之上还是独立副图；`precision` 控制小数位数；`format` 控制数值显示格式（如继承价格刻度或显示百分数）；`range` 固定副图纵轴范围（如震荡指标锁 0～100）。
- **第 10 章：数值与开关输入（Number and Switch Inputs）**
  用 `input()` 把写死的魔数变成设置面板里的可调参数：学会设 `min`（最小值）、`max`（最大值）、`step`（步长），以及用布尔输入做 `true/false` 开关（如「是否显示信号标签」）。
- **第 11 章：下拉菜单、颜色、价格源、周期、分组与提示（Menus, Colours, Sources, Timeframes, Groups & Tooltips）**
  掌握其余输入控件类型（下拉选择、颜色选择器、`source` 价格源选择、周期选择），并学会用分组（group）、同行排列（inline）和悬停提示（tooltip）把参数面板整理得清爽专业。

### 模块 C：K 线、价格、时间与会话数据（Bar, Price, Time & Session Data，第 12～17 章）

- **第 12 章：价格、成交量与 K 线状态（Price, Volume and Bar State）**
  认识 OHLCV（开高低收量）以及衍生均价序列：`hl2`（高低均值）、`hlc3`（典型价）、`ohlc4`、`hlcc4`；了解 `bar` 命名空间提供的 K 线状态信息（如当前是否为实时未收线 bar）。
- **第 13 章：最高/最低、连续计数与条件统计（Highs, Lows, Streaks & Since-Conditions）**
  计算最近 N 根或历史极值高低点、连续涨跌计数，以及两个非常实用的内置函数：`barsSince`（距上次条件成立过了几根 bar）和 `valueWhen`（上次条件成立时的某个值是多少，例如上次突破信号发生时的收盘价）。
- **第 14 章：时间与日历（Time and the Calendar）**
  理解 OpenScript 中 **bar 时间以毫秒为单位**（再次提醒：与图表 JS 自定义指标的 UTC 秒不同！），使用 `date` 命名空间取年月日星期，检测一周、一月、一年的第一根 K 线。
- **第 15 章：交易时段与 NSE 市场时间（Sessions and NSE Market Timings）**
  用 `session.isIn` 判断当前 bar 是否落在指定时段窗口内（如 `'0930-1500'`），识别当天时段的第一根 bar。
  **国内用户注意**：官方课程举例用的是印度 NSE 交易时段（09:15 开盘等），在国内期货或 A 股（09:30–11:30、13:00–15:00，期货另有夜盘）上使用时，**必须按对应市场时段和时区重新指定窗口**，不要照抄 NSE 默认时段导致日盘策略漏信号或夜盘不触发。
- **第 16 章：成交量与价格行为条件（Volume and Price Action Conditions）**
  把常见的 K 线形态（阳线/阴线实体大小、上下影线比例）、跳空缺口（gap）和放量（volume spike）写成可复用的布尔条件，再拿去驱动变色、计数和打标记。
- **第 17 章：代码里的移动平均线（Moving Averages in Code）**
  对比 `sma`、`ema`、`wma`、`rma`、`hma`、`vwma` 以及 `ma()`（用下拉菜单让用户自己选均线算法）的差异；重点搞懂**每种均线的预热期（warmup）长度**（例如 EMA/RMA 从第几根开始才有稳定值），预热期内输出应为 `none`。

### 模块 D：可视化输出（Visual Output，第 18～22 章）

- **第 18 章：颜色——命名色、Hex、rgb、fade 与渐变**
  掌握 19 个内置颜色名、带透明通道的十六进制色值、`rgb`/`fade`/`withAlpha`/`mix` 等函数，做出随数值强弱平滑过渡的渐变热力色。
- **第 19 章：线型样式、线宽、偏移与参考水平线（Plot Styles, Width, Offset and Levels）**
  认识 6 种 plot 绘制样式（线、柱状、面积等），设置清晰线宽、水平偏移（offset，谨慎使用以免误读信号位置）和固定参考水平线（levels，如超买超卖线）。
- **第 20 章：plot 之间的带状填充（Fills Between Plots）**
  用 `fill()` 给上下轨（如布林带）之间填色，绑定 plot 句柄、设置透明度（opacity），并做「上轨高于下轨用一种色、反之用另一种色」的翻转填色。
- **第 21 章：K 线染色与背景着色（Bar Colouring and Background Shading）**
  用 `barColor` 按条件重染蜡烛颜色，用 `background` 给满足条件的背景区间铺底色（例如趋势多头区间浅绿、空头区间浅红，注意控制透明度别挡住蜡烛）。
- **第 22 章：标记（Markers）与自定义 K 线（Custom Candles）**
  用 `signal()` 在 K 线上打 10 种形状的信号标记（箭头、标签等）；用 `plotCandles` 绘制你自己计算出来的 OHLC 蜡烛（如平均 K 线）。提醒：画图标记是研究展示，不等于服务器策略的成交回报。

### 模块 E：绘图对象与表格（Drawings & Tables，第 23～26 章）

- **第 23 章：标签（Labels）**
  用 `draw.label` 在指定的（时间, 价格）位置画带文字标签，学会在原位置原地更新内容（避免每根 bar 新建一个标签把图糊满），以及维护一个带数量上限的标签列表（旧的自动清理）。
- **第 24 章：趋势线与折线（Trend Lines and Polylines）**
  用 `draw.line` 在两个时间/价格点之间连线，设置向右延长、移动端点；用 `draw.polyline` 把多个点连成复杂路径（如通道或波段折线）。
- **第 25 章：方框与区域（Boxes and Zones）**
  用 `draw.box` 画支撑阻力区间或供需区域框，随行情推进更新填充色、标题文字、边框以及右边界，做动态区域跟踪。
- **第 26 章：表格与实时仪表盘（Tables and Live Dashboards）**
  用 `table()` 在图表角落固定一块面板，用 `cell()` 往指定行列填值和配色。学会做一个实时显示当前趋势状态、ATR 波动率、持仓量变化的多格「仪表盘」，比满屏箭头更直观。

### 模块 F：多周期、数组与警报（Multi-Timeframe, Arrays & Alerts，第 27～29 章）

- **第 27 章：用 `req.timeframe` 读取多周期（Multi-Timeframe Reads）**
  在日线图上读取周线、月线数值（例如看大周期方向过滤小周期信号）。**两条保命原则**：
  1. 把计算逻辑放进 `req.timeframe` 请求表达式内部，保证是在目标周期的上下文里算好再取回，避免各周期序列错位；
  2. 严防**前视偏差（lookahead）**：未收盘的大周期 bar 的收盘价/最高值是「未来数据」，历史回测里直接引用当前未完成大周期值会产生漂亮但虚假的业绩。部署到服务端时还要注意跨周期规则：服务端只支持与部署周期为整数倍分钟关系的周期。
- **第 28 章：数组与滚动计算（Arrays and Rolling Calculations）**
  学数组字面量、`push`（尾部追加）、`shift`（弹出最早元素形成固定长度滚动窗口）、按下标取元素 `element` 以及数组统计函数，用来维护自定义窗口的样本序列（如近 N 次突破的幅度列表）。
- **第 29 章：警报与日志（Alerts and Logging）**
  使用 `alert()` 配合**稳定的 id** 发出警报（稳定的 id 让平台识别同一条警报更新而不是无限堆积），以及写运行日志帮助你在服务器部署后从 `log/strategies/` 里看懂策略当时为什么没动作。注意：把告警条件写清楚，别在每根实时 tick 上无差别狂发触发平台限频。

### 模块 G：实战指标示例与常见错误（Practical Indicators & Common Errors，第 30～34 章）——强烈建议精学

- **第 30 章：示例——开盘跳空追踪器（Opening Gap Tracker）**
  综合应用会话时间、当日开盘价与前收盘价计算跳空幅度，画成表格和参考线。国内商品期货有夜盘和日盘集合竞价跳空，可借鉴结构但替换为国内时段。
- **第 31 章：示例——趋势状态仪表盘（Trend Regime Dashboard）**
  把多周期均线或趋势强弱判断组合成一张表，直观显示当前处于多头、空头还是震荡状态，适合练习把「市场状态」和「下单信号」解耦。
- **第 32 章：示例——上周与上月关键价位（Previous Week and Month Levels）**
  用多周期读取或日/周切换点记录上一周期高低点并画线延伸。注意在周期切换边界正确取值，不要提前读到本周尚未走完的最高价。
- **第 33 章：常见编译错误与修法（Common Compiler Errors and Fixes）**
  集中看新手最常撞上的编译器报错（类型不匹配、把 `var` 用错地方、函数参数个数不对、循环内声明语法、在全局作用域写只能在 bar 内执行的语句等），学会读编译器给出的行号与提示自己修，而不是乱删代码试运气。
- **第 34 章：能编译但会害死你的坑——预热、缺失值与重绘（Pitfalls That Compile: Warmup, Absence and Repainting）**
  **全课程最重要的一章，没有语法错误照样亏钱**：
  - 预热期拿 0 或错误初值参与计算，让信号在历史前段和边界处失真；
  - 把缺失值 `none` 误当 0 做布尔判断；
  - **重绘（Repainting）**：实时 bar 还没收完时条件成立画了信号，收盘前价格回落信号又消失了；或者多周期读取引用了未来数据，导致回测曲线完美而实盘一塌糊涂。学会用已确认 bar（如引用 `[1]` 历史确认值）或明确接受「盘中信号会变」的事实，回测与实盘口径对齐。

### 模块 H：指标与数学函数库（Indicator & Math Library，第 35～39 章）

- **第 35 章：震荡指标与动量（Oscillators and Momentum）**
  用内置库调用 RSI、随机指标等动量与震荡类函数，理解超买超卖边界与钝化现象（强趋势中 RSI 可以长时间停在 80 上方）。
- **第 36 章：波动率、通道与 Supertrend（Volatility, Bands and Supertrend）**
  使用 ATR、布林带等波动率工具以及内置 `supertrend`，理解波动率扩张与收缩（挤压 squeeze）在仓位止损距离设计中的意义。
- **第 37 章：趋势、交叉与枢轴点（Trend, Crossings and Pivots）**
  掌握金叉死叉检测函数（如 `ta.crossover` 类语义）、局部高低枢轴点（pivots）识别及其确认滞后性——枢轴点必须等右边几根 bar 走出来才能确认，天然带确认延迟，不是未来函数但要算清延迟几根。
- **第 38 章：成交量、VWAP 与持仓量（Volume, VWAP and Open Interest）**
  使用成交量均值、成交量加权平均价 `vwap`（日内锚定，注意交易时段切换时重置）和持仓量 `oi` 相关数据。**国内数据源口径提醒**：VWAP/OI 需要底层数据源提供真实对应字段；如果你的公共行情源或某些时段没有返回真实 OI，OpenLVPA 口径是返回缺口 `none` 而不是伪造 OI，做依赖 OI 的策略前先在数据源上确认有值。
- **第 39 章：数学与统计辅助函数（Math and Statistics Helpers）**
  用 `math` 命名空间完成四舍五入、取整（向下/向上取整用于把合约手数凑成整数）、绝对值、对数、最大最小值以及标准差/相关系数等统计计算。

### 模块 I：多合约与合约元数据（Multi-Symbol & Instrument Data，第 40～41 章）

- **第 40 章：用 `req.symbol` 跨合约请求（Cross-Symbol Requests with req.symbol）**
  读取另一个合约的数据（例如用螺纹钢指数/主连看方向、在具体月份合约上看价差，或跨相关品种联动）。提醒：多合约请求同样要注意非交易时段对齐（两个品种交易时间不同导致某边 `none`）与预热期；服务端跨品种读取遵守平台的周期和数据可用性约束。
- **第 41 章：合约元数据与最小跳动取整（Instrument Facts and Tick Rounding）**
  查询当前合约的事实属性（如每手乘数 lot size、最小价格跳动 tick size、价格精度等），并把目标价格**向 `tick` 整数倍取整（tick rounding）**。向下单前的挂单价格如果不是 tick 整数倍，很容易被券商/交易所直接拒单。

### 模块 J：策略与回测（Strategies & Backtesting，第 42～46 章）

- **第 42 章：你的第一个 Strategy（Your First Strategy）**
  从 Study 过渡到 Strategy：声明 `strategy()`，认识策略专用函数（开多/开空/平仓/进出场指令），了解 `strategy.position` 类持仓状态与 Study 画图信号的根本区别——Study 只画给你看，Strategy 的每条规则都要为历史回测和真实发单负责。
- **第 43 章：止损、止盈与移动止损（Stops, Targets and Trailing Stops）**
  给策略加上保护：固定点数止损（stop）、止盈目标（limit/target）和随浮盈上移的移动止损（trailing stop）。学会同时写出「何时认错出场」和「何时兑现利润」，绝不写只有入场没有出场的风控裸奔策略。
- **第 44 章：仓位计算、手数与交易成本（Position Sizing, Lots and Trading Costs）**
  计算该买几手：把风险预算换算成合约数量并向上/向下凑整到 `lot`（手）的整数倍；理解服务器运行器只支持按单位或手数下单（不支持直接按资金比例下单）。把**手续费与滑点成本**算进回测参数——不算手续费的短线策略回测盈利往往是幻觉。
- **第 45 章：策略状态与权益（Strategy State and Equity）**
  读取策略当前持仓方向与大小、未实现盈亏、平均持仓成本、已实现盈亏与账户权益（equity），据此写「有仓不开新仓」「浮亏超限强制停手」等状态保护逻辑。
- **第 46 章：从回测走向沙箱与实盘（From Backtest to Sandbox and Live）**
  收官实战课：在浏览器 `Run on chart` 做完历史回测后，**先到 Strategies 面板部署并用 `Start in sandbox`（Analyzer 模拟模式）跑足够长时间**，核对：
  1. 沙箱里的真实委托/成交/持仓是否符合回测信号；
  2. 是否有重绘或信号闪烁导致盘中反复开平；
  3. 调度计划（Schedules）时间与交易所日历是否正确；
  4. 暂停（Pause，留仓）与停止（Stop，确认平仓）在不同情况下对持仓的处理是否如你所料。
  只有这些都验证过，才考虑在最小手数下开启 Live 实盘，并始终保持人工盯盘与一键干预能力。

## 3. 学完之后怎么和 OpenLVPA 的军团协作

- **单级别量价时空分析**：你可以让单级别分析 Agent 参考本课程的量价、波动率、时段指标思想做客观数据解读，但按 OpenLVPA 纪律，单级别分析只给量价时空分析，不给直接买卖信号。
- **跨级别收敛**：OpenScript 本身虽然支持 `req.timeframe` 多周期读数，但整合包的跨级别方向收敛与交易决策放在多 Agent 会话军团里完成；OpenScript 策略适合封装**单品种单周期的明确规则**并先在 Analyzer 沙箱验证。
- **合规与风险**：所有 OpenScript 课程示例只作编程学习素材，不构成买卖建议。策略一旦部署到服务器，关网页、登出账户都不会让它停下，必须掌握 Pause 与 Stop 的区别（详见 `openscript-guide.md`）。
