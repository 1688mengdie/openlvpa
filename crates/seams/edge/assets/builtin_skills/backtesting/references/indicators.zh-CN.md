<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/backtesting 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# `openalgo.ta` 指标库中文速查

导入：`from openalgo import ta`。在 `bt.Strategy` 中通过 `self.I(ta.<名称>, ...)` 调用；`self.I` 自动对齐价格序列视图与索引。

> 注意：上游文档随版本扩充，个别函数签名或参数默认值可能调整。若在 OpenAlgo Python 环境内可用，优先用原生 `Read` 查看安装包 `openalgo/ta/` 源码签名，或用 MCP `mcp__openalgo__calculate_indicator`（参数 `symbol, exchange, indicator, interval, params`）核对实际输出列名，不要臆造参数。

## 1. 趋势类（Trend）

| 函数 | 常用签名与返回 | 说明 |
|:--|:--|:--|
| `ta.sma` | `ta.sma(close, length=20)` | 简单移动平均 |
| `ta.ema` | `ta.ema(close, length=20)` | 指数移动平均，权重 `2/(length+1)` |
| `ta.wma` | `ta.wma(close, length=20)` | 线性加权移动平均，越新权重越大 |
| `ta.vwma` | `ta.vwma(close, volume, length=20)` | 成交量加权移动平均（需真实成交量） |
| `ta.hma` | `ta.hma(close, length=16)` | Hull 均线，低滞后 |
| `ta.rma` | `ta.rma(close, length=14)` | Wilder 平滑均值（权重 `1/length`） |
| `ta.dema` / `ta.tema` | `ta.dema(close, length)` / `ta.tema(close, length)` | 双/三重指数均线，减少滞后 |
| `ta.kama` | `ta.kama(close, length=10, fast=2, slow=30)` | Kaufman 自适应均线 |
| `ta.zlema` | `ta.zlema(close, length=14)` | 零滞后 EMA |
| `ta.alma` | `ta.alma(close, length=9, offset=0.85, sigma=6)` | Arnaud Legoux 高斯加权均线 |
| `ta.supertrend` | `ta.supertrend(high, low, close, period=10, multiplier=3)` | **返回元组 `(line, direction)`**；`direction` 为 `-1` 表示多头上升、`1` 表示空头下降 |
| `ta.ichimoku` | `ta.ichimoku(high, low, tenkan=9, kijun=26, senkou=52)` | 一目均衡表，返回多条线（转换/基准/先行 A/先行 B/迟行） |
| `ta.donchian` | `ta.donchian(high, low, length=20)` | 返回 `(upper, middle, lower)` 通道 |

## 2. 动量与震荡类（Momentum）

| 函数 | 常用签名与返回 | 说明 |
|:--|:--|:--|
| `ta.rsi` | `ta.rsi(close, length=14)` | 0～100 相对强弱指标 |
| `ta.macd` | `ta.macd(close, fast=12, slow=26, signal=9)` | **返回 `(macd, signal, histogram)`**；解包顺序用源码或 `calculate_indicator` 核实 |
| `ta.stoch` | `ta.stoch(high, low, close, k=14, d=3)` | 随机指标 `%K`/`%D` |
| `ta.stochrsi` / `ta.crsi` | 按安装签名传 `close`/RSI 周期 | Stoch RSI 与 Connors RSI |
| `ta.cci` | `ta.cci(high, low, close, length=20)` | 商品通道指数 |
| `ta.williamsr`（或 `williams_r`） | `ta.williamsr(high, low, close, length=14)` | 威廉 %R（0 到 -100 区间口径） |
| `ta.bop` | `ta.bop(open_, high, low, close)` | 多空力量 Balance of Power |
| `ta.elder_ray` | `ta.elder_ray(high, low, close, length=13)` | Elder Ray 牛/熊力量（多列返回） |
| `ta.fisher` | `ta.fisher(high, low, length=10)` | Fisher 变换（返回主值与触发线，以源码为准） |
| `ta.mom` / `ta.roc` | `ta.mom(close, length=10)` / `ta.roc(close, length=10)` | 动量差值与变动率百分比 |

## 3. 波动率类（Volatility）

- `ta.atr(high, low, close, length=14)`：平均真实波幅（Wilder 平滑）。
- `ta.true_range(high, low, close)`：单根真实波幅（含跳空缺口）。
- `ta.bollinger`（或布林带函数）：返回中轨与上下轨（常见顺序 `(basis, upper, lower)` 或 `(upper, middle, lower)`，**调用前先确认元组顺序**）。
- 布林带 %B 与带宽 Bandwidth（BB Width）：带宽极低常用于识别波动挤压（squeeze）。
- `ta.keltner(high, low, close, length=20, mult=1.5)`：Keltner 通道，基于 EMA 与 ATR。
- `ta.natr(high, low, close, length=14)`：ATR 占收盘价百分比，便于跨品种比较波动。
- `ta.chandelier_exit(high, low, close, length=22, mult=3)`：吊灯止损线。
- 历史波动率（HV，对数收益率年化标准差）、质量指数（Mass Index）、Ulcer 回撤指数与 STARC 带（参数按安装源码核对）。

## 4. 成交量类（Volume）

> 指数（Index）或合成标的常无真实 `volume`；`volume` 缺失或为 0 时量能指标不可信，不补假量。

- `ta.obv(close, volume)`：能量潮（另有平滑版变体，按安装函数签名）。
- `ta.vwap(high, low, close, volume)`：成交量加权均价（通常按 session 累计）。
- `ta.mfi(high, low, close, volume, length=14)`：资金流量指标（量价版 RSI）。
- A/D 累积派发线（ADL）：参数顺序（`close, high, low, volume` 或 `high, low, close, volume`）以源码为准。
- `ta.cmf(high, low, close, volume, length=20)`：Chaikin 资金流。
- 资金流量（EMV 简易波动）、Elder 强力指数（Force Index，价差×量平滑）。
- NVI / PVI（负/正成交量指数）、成交量振荡器（VOLOSC）、成交量变动率（VROC）、Klinger 成交量振荡器（KVO，多列返回）、PVT（量价趋势）、RVOL（相对成交量 = 当期量 / 近期均量）。

## 5. 混合趋势强度与结构（Hybrid）

- `ta.adx(high, low, close, length=14)`：ADX 与 `+DI`/`-DI` 方向线（通常 3 列返回，先用源码核实顺序）。
- `ta.aroon(high, low, length=14)`：Aroon 上轨/下轨（`[up, down]`）。
- `ta.psar(high, low, step=0.02, max_step=0.2)`：抛物线 SAR 止损线。
- DMI 趋向指标：含方向线，参数按安装源码核对。
- Pivot Points 枢轴点与支撑阻力：基于上一已完成周期计算，避免使用未收盘本周期数据。
- Williams Fractals 分形高低点：局部结构高低点需右侧若干根确认，注意其信号确认时点存在滞后。

## 6. 统计与工具函数（Statistical & Utility）

- 统计：线性回归拟合值（`linreg`）、回归斜率（`lrslope`）、皮尔逊相关（`correl`）、贝塔（`beta`）、方差（`var`）、时间序列预测（`tsf`）、滚动中位数（`median`）与众数（`mode`）。
- 工具：`ta.crossover(a, b)` / `ta.crossunder(a, b)`（返回布尔序列或数组）、`ta.cross(a, b)`、`ta.highest(high, length)` / `ta.lowest(low, length)`（**含当前 bar**，突破前高常用前一根值 `[-2]` 或 `[1]`）、`ta.change(src, n)`、`ta.roc(src, length)`、`ta.stdev(src, length)`、`ta.rising(src, length)` / `ta.falling(src, length)`、`barsSince`（距上次条件成立的 K 线数）、`valueWhen`（条件上次成立时的取值）。
- 信号去重：连续多次同向信号只保留首次的位置状态过滤可减少金字塔式误加仓；使用辅助函数前在源码确认函数名。

## 7. 通用避坑

1. **多输出解包顺序**：`supertrend` 方向 `-1` 为多、`1` 为空；`macd`、`bollinger`、`donchian`、`adx` 解包前务必核实顺序，不凭记忆猜。
2. **布尔数组类型**：`ta.crossover` 返回 numpy 布尔数组而非 pandas Series 时，用 `pd.Series(arr, index=df.index)` 对齐索引再与其它条件组合。
3. **预热期 NaN**：`ta.ema(close, 200)` 前段为 NaN；用 `np.isfinite(...)` 或索引位置过滤，不把 NaN 当 `0` 使用。
4. **参数形状勿跨库混用**：`openalgo.ta` 接收数组/Series 列（如 `self.close`），而 `openalgo-charts` JS 自定义指标的 `atr` 等 helper 接收 `high, low, close` 三个数组。
