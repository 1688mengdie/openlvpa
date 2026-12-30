# 乾坤 Taiji Qiankun（`taiji-qiankun`）

主图八色 K 线指标。唯一来源为文华 WH6 公式 `乾坤.txt` 第 153–169 行 `DRAWCOLORKLINE`（非 STICKLINE），只保留八色 K 线判定与绘制所需最小逻辑。

## 一、八色条件、色值、含义与 EMPTY 空实映射

### EMPTY 0/1 口径核实

- 源第 3 参参数名即 `EMPTY`，文华/通达信画柱函数 `EMPTY` 惯例为 `0 = 实心（非空）、1 = 空心（空）`。
- 本机 `F:\量价仓交易狮\量价时空\文华wh6指标\` 目录全部 `*.txt` 检索 `DRAWCOLORKLINE|EMPTY|空心|实心`，除 `乾坤.txt` 行 153–169 外无其他注释或反例。
- 故本指标采用 `EMPTY=0 → 实心`、`EMPTY=1 → 空心`：即 `JD`/`JK` 环比上升画实心、下降或持平画空心；行 153 平盘 `EMPTY=1` 为空心白 K 线。代码常量 `EMPTY_SOLID = 0`、`EMPTY_HOLLOW = 1` 直接对应。

### 基础量与口径

固定 `const T = 1`（模块内常量，不进 `inputs`）：

- **固定 T=1 依据**：源 txt 未给面板参数 `T` 的具体取值；`P:=OPI-REF(OPI,T)` 与 `N:=SUM(DUALVOLUME('N'),T)` 在四象公式同口径中取 1 根，`T=1` 时 `N` 即当根真实 Delta 求和（等于 `delta[i]`），`P` 为相邻一根持仓差，与四象已验证实现完全一致，不引入臆造外置参数。
- **忽略 `+0.01` / `+0.02` 修饰项**：源行 1 `G:=C-REF(C,1)+0.01` 去掉 `+0.01` 后，`G=0` 即当根收盘等于前一根收盘（`C === prevC`）；源行 3 `P` 去 `+0.01`、行 4 `N` 去 `+0.02` 得到真实量值 `P = OPI[i] - OPI[i-1]`、`N = delta[i]`。`+0.01`/`+0.02` 在源中只是给相邻等值判断与整数手数加微小偏移的写法，去除后与四象一致口径对齐。
- `JD = P + N`（净多）、`JK = P - N`（净空），仅当 `P`、`N` 均为有限数时计算。
- `ISEQUAL` 即 `C === O`（当根收盘价等于开盘价）。
- 八象限（严格按源行 18–25 不等号，`P` 或 `N` 非有限数时全部 false）：
  - `D4: N>P && P>0`；`D3: P>N && N>0`；`D2: N>0 && P<0 && N>-P`；`D1: N>0 && P<0 && N<-P`
  - `K4: P>0 && N<0 && P<-N`；`K3: P>0 && N<0 && P>-N`；`K2: P<0 && N<P`；`K1: N<0 && P<N`
- 八象限两两互斥，但不无缝覆盖边界点 `P=N`、`N=-P`、`P=0`、`N=0`（这些点八象限全 false）。

### 颜色优先级与逐行映射表

源行 153–169 按顺序执行，麦语言后画覆盖先画；行 153 平盘白在最前，因此**象限彩色优先于行 153 平盘白**。同一象限内 `>` 与 `<=` 互补互斥，但要求当根 `JD`/`JK` 与前一根 `REF(JD,1)`/`REF(JK,1)` 均为有限数，首根或前一根缺失则该象限环比分支不成立。

| 源行 | 条件（源公式） | 颜色名与色值 | 含义（源行 33–40 注释） | `EMPTY` | 空实 |
|---|---|---|---|---|---|
| 153 | `ISEQUAL OR G=0`（未被下面象限覆盖时） | 白 `#FFFFFF` | 平盘：收平或与前收平 | 1 | 空心 |
| 154 | `D4 AND JD>REF(JD,1)` | 红 `#FF0000` | 多开>空平，75–100 区间，买压强 | 0 | 实心 |
| 155 | `D4 AND JD<=REF(JD,1)` | 红 `#FF0000` | 同上，净多走弱 | 1 | 空心 |
| 156 | `D3 AND JD>REF(JD,1)` | 粉 `RGB(255,128,128)` = `#FF8080` | 多开>空开，50–75 区间 | 0 | 实心 |
| 157 | `D3 AND JD<=REF(JD,1)` | 粉 `#FF8080` | 同上，净多走弱 | 1 | 空心 |
| 158 | `D2 AND JD>REF(JD,1)` | 紫/品红 `#FF00FF` | 空平>多开，25–50 区间 | 0 | 实心 |
| 159 | `D2 AND JD<=REF(JD,1)` | 紫/品红 `#FF00FF` | 同上，净多走弱 | 1 | 空心 |
| 160 | `D1 AND JD>REF(JD,1)` | 黄 `#FFFF00` | 空平>多平，0–25 区间 | 0 | 实心 |
| 161 | `D1 AND JD<=REF(JD,1)` | 黄 `#FFFF00` | 同上，净多走弱 | 1 | 空心 |
| 162 | `K4 AND JK>REF(JK,1)` | 绿 `#00FF00` | 空开>多平，-100 至 -75 区间，卖压强 | 0 | 实心 |
| 163 | `K4 AND JK<=REF(JK,1)` | 绿 `#00FF00` | 同上，净空走弱 | 1 | 空心 |
| 164 | `K3 AND JK>REF(JK,1)` | 蓝 `RGB(0,128,255)` = `#0080FF` | 空开>多开，-75 至 -50 区间 | 0 | 实心 |
| 165 | `K3 AND JK<=REF(JK,1)` | 蓝 `#0080FF` | 同上，净空走弱 | 1 | 空心 |
| 166 | `K2 AND JK>REF(JK,1)` | 青 `RGB(128,255,255)` = `#80FFFF` | 多平>空开，-50 至 -25 区间 | 0 | 实心 |
| 167 | `K2 AND JK<=REF(JK,1)` | 青 `#80FFFF` | 同上，净空走弱 | 1 | 空心 |
| 168 | `K1 AND JK>REF(JK,1)` | 白 `#FFFFFF` | 多平>空平，-25 至 0 区间 | 0 | 实心 |
| 169 | `K1 AND JK<=REF(JK,1)` | 白 `#FFFFFF` | 多空双平，多平>空平，-25 至 0 区间，净空走弱 | 1 | 空心 |

量价配合在本指标中的真实含义是持仓变动 `P` 与主动买卖量差 `N` 的八象限背离/配合，加净多 `JD` / 净空 `JK` 的环比强弱；源公式此处没有价格-成交量背离条件，本指标不虚构该类条件。

## 二、数据缺失诚实口径

- `N` 只取真实 Delta：来自 `attach` 拉取 `/lvpa-data/orderflow`（经 MiniApp 桥同源转发）写入 `store.qkDelta` 的 `delta`（键为 `ts/1000` UTC 秒），非有限数即 `null`，绝不补 `0`（同一 `time` 不存在重复键问题，`calc` 支持 `store` 或 `store.qkDelta` 缺省时 `N=null`）。
- `OPI` 优先取 `bars[i].oi`（有限且非 0），否则回退 `store.qkOi` 中该 `time` 的非 0 有限 `oi`（库中 `open_interest` 为 NULL 时读取侧过滤 `oi !== 0`）；都拿不到则 `OPI=null`，进而 `P=null`。
- 当 `N` 或 `P` 为 `null` 时：八象限全 false，依赖 `N/P` 的象限色和环比空实一律不画（不伪造 `N=0` 凑色）；此时仍诚实判断纯价格平盘条件 `C===O || (前一根 close 有限且 C===prevClose)`，命中则画行 153 白 K 线（`EMPTY=1` 空心白），否则该根输出 `null`——`barColors` 返回 `null`（保留原生蜡烛原色），`draws` 不输出任何覆盖图形。
- 未命中任何颜色的边界区（如 `P=N`、`N=-P` 且非平盘、环比前值缺失）同样输出 `null`，不强行着色。
- `calc` 只返回 `{ qkState }` 一列（命中状态序号，未命中 `null`），所有返回数组长度严格 `=== bars.length`，只含有限 `number` 或 `null`；`barColors` 返回严格等长的颜色串或 `null` 数组。

## 三、主图呈现方案与遮挡原理

官方契约事实（`openalgo-charts@2.7.5` 源码核实）：

1. 原生 `candlestick` plot 全实心，`hollow-candle` 渲染器硬编码按 `close>=open` 判空实，**不能按 `JD/JK` 环比逐根指定空实**；指标描述符也没有「隐藏原生主图蜡烛」的开关。官方 `examples/heikin_ashi_candles.js` 亦说明：`onchart` 叠加在真实蜡烛上，若不希望两者同显，可手动将主图价格系列设为 line 或隐藏原生蜡烛——这属于用户端可选搭配，不是指标内建字段。
2. `barColors({ bars, values, settings })` 官方支持直接重涂主图原生蜡烛：运行时把每根 bar 的 `color` 改为返回色（原生蜡烛绘制中 `body = c.color ?? ...`、`wick = c.wickColor ?? c.color ?? ...`、`border = c.borderColor ?? c.color ?? ...`，即 `barColors` 同时作用于实体、影线与边框），移除或隐藏指标即恢复原色。因此先用 `barColors` 把命中 K 线整体染成目标同色，消除原生红绿影线与边框穿帮；未命中根返回 `null` 保持原色。
3. 在此之上用 `draws`（`onchart` 价格 pane）精确画出每根命中的实体与空实：
   - 每根先画一条同色 `high→low` `line`（`lineWidth: 1`）作影线；
   - 再画居中实体 `box`，时间半宽 `0.42 * step`（略宽于常见原生实体宽 `0.7*step` 的一半，确保覆盖原生实体边缘且不与相邻 K 线重叠），`price` 取 `O` 与 `C`：
     - 实心：`{ color: c, fillColor: c, opacity: 1 }`；
     - 空心：`{ color: c, fillColor: bg, opacity: 1 }`。契约注明 box 默认 `opacity` 为 `0.12`，故显式传 `opacity: 1` 保证不透明底色遮住内部，`color: c` 画彩色边框。
   - 由于底层原生蜡烛已被 `barColors` 染成同色 `c`，空心 `box` 的不透明 `fillColor: bg` 把同色原生实体盖成背景色，只留下彩色边框与影线，不会出现异色原生蜡烛透出。`bg` 用 `color` 型 input（默认 `#0d0e12`，即 openalgo-charts 暗色主题默认背景色），若用户切浅色主题可在设置里改为 `#ffffff` 等背景色。`inputs` 仅 `symbol`、`bg` 两项；`plots` 仅一个隐藏占位 line `{ key: 'qkState', style: { visible: false } }` 满足描述符非空 plots 约束。
   - 综上，本方案是「主图覆盖绘制 + 原生蜡烛同色重涂」，不是底层替换原生蜡烛渲染器，也不依赖任何非公开全局对象。

## 四、删掉的冗余及原因

以下源公式部分均未参与行 153–169 的 8 色 K 线判定，一律不写进指标：

- 行 2 `K`、行 5–9 `VV/BO/SO/SC/BC`：只在行 107–148 评分链（`R1` 等）与量能使用，不进 8 色条件。
- 行 12 `TR`、行 14–16 `SY/XY/ST`：K 线形态与 ATR 原料，不进 8 色条件。
- 行 27–40 `RS/RM/RD/RK` 系列：八色含义注释已收录进上表，数值强度链不用于 8 色绘制。
- 行 42–67 两日强度 `N2/P2/V2` 与 `MD1..MRK4`：两日合并象限与强度，源 8 色只用当根八象限。
- 行 69–94 趋势与波动率通道（`XOPEN/XHIGH/XLOW/VOLALITY/HD/LD/DMP/DMM/PDI/MDI/DX/ADX/ADXR/FX/AR`、`X1..X3/MID/UP*/DOWN*`）及 `RT/JT/X` 参数：供趋势评分与轨道图标，不进 8 色条件。
- 行 96–151 全部离散/趋势/强度/情绪/综合评分（`PLD/LS/JQ/DT*/KT*/RNI/TRNI/TRVI/RVI/MR/ATR/AT/TS/DC/ZRVI/ZRNI`、`M1..M9/F1..F12/R1..R6/DKM/DKF/DKR/QX/ZH`）：其中 `ZH` 在源里唯一读者行 175–176 已被注释，属死代码。
- 行 171–174 净差超买超卖 `JTR/JDX/JKX/DKX`、行 178–182 轨道与 3K 反转 `DRAWICON`、行 184–189 `OO/II/IOI/KTEXT`、行 191–195 `NEWDAY/NN` K 线计数、行 197–199 `JX1..JX3` 均线、行 201–213 各 VWAP 及外置参数 `RT/JT/X/XS/JX`：全部是附加画线/文字/图标，与 8 色 K 线无关。
- 全部被注释语句：不进入实现。

## 五、OI 与 Delta 来源、刷新与生命周期

- 继承 `sixiang.js` 已验证桥接逻辑：`attach(ctx)` 初始化 `store.qkOi = new Map()`、`store.qkDelta = new Map()`，同源 `fetch`（`credentials: 'same-origin'`，带 `AbortController.signal`）。
- `contextOf` 从 `symbol` input 或 `ctx.dataContext()`/`ctx.symbol()` 取标的与 exchange（加密后缀推断 `CRYPTO`），区间经 `ofInterval` 归一，时间窗为当前 bars 首尾各 ±3600 秒。
- Delta：`GET /lvpa-data/orderflow?symbol=...&interval=...&start=...&end=...&limit=5000`（有 exchange 时附带，经 MiniApp 桥同源转发，鉴权由桥注入，不写死端口），`body.status === 'success'` 时写入 `store.qkDelta`（`ts` 毫秒除 1000 作键，`delta` 非有限数存 `null`）。
- OI：`GET /lvpa-data/oi?symbol=...&exchange=...&interval=...&start=...&end=...`（`HIS_INTERVALS` 支持集之外的周期回退 `1m`，经 MiniApp 桥同源转发，鉴权由桥注入，无需 apikey 或 `localStorage`），仅把非 0 有限 `oi` 写入 `store.qkOi`。
- 立即执行一次 `refresh()` 并每 30 秒 `setInterval` 刷新，完成后若未 teardown 则 `ctx.requestRecompute?.()`；teardown 返回函数置 `stopped = true`、`clearInterval(timer)` 并 `ac.abort()`，无定时器或请求泄漏。

## 六、热重释放后重装命令

OpenAlgo MiniApp 热重释放可能覆盖 `app/strategies/indicators/`，持久源位于 `data/taiji/indicators/`。在持久源所在 MiniApp 内执行：

```powershell
$u = 'C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo'
cd "$u/app"
node .claude/skills/chart-indicator/validate.mjs "$u/data/taiji/indicators/qiankun.js" --install
```

安装后在 `/charts` 重新打开指标选择器即可选到「乾坤 Taiji Qiankun」。移除或隐藏该指标，原生蜡烛自动恢复原色。
