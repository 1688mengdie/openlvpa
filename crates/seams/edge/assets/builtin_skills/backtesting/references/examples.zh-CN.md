<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/backtesting 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# 回测策略示例合辑（中文注释版）

以下 5 个示例均遵循受管回测沙箱约束（只含规定导入与单个 `bt.Strategy` 子类，无类型注解、无 `with`/装饰器/`getattr`）。标的与交易所请按实际交易品种修改，并用 `mcp__openalgo__search_instruments` 核实。

## 1. Supertrend 多头（95% 净值仓位）

核心点：`direction < 0` 才是上升趋势；用 `is_flat` 与 `is_long` 精确守卫，避免重复加仓。

```python
import openalgo.backtest as bt
from openalgo import ta


class SupertrendLong(bt.Strategy):
    symbol, exchange, interval = "SBIN", "NSE", "D"
    period = 10
    multiplier = 3

    def init(self):
        self.line, self.direction = self.I(
            ta.supertrend, self.high, self.low, self.close, self.period, self.multiplier
        )

    def on_bar(self, bar):
        uptrend = self.direction[-1] < 0
        if self.position.is_flat and uptrend:
            self.buy(size=bt.size.percent(95))
        elif self.position.is_long and not uptrend:
            self.exit()
```

## 2. EMA 20/50 交叉带 3% 固定百分比止损

核心点：入场挂 `stop=bt.pct(self.stop_pct)`，反向死叉或止损先到先出。

```python
import openalgo.backtest as bt
from openalgo import ta


class EmaCrossoverStop(bt.Strategy):
    symbol, exchange, interval = "SBIN", "NSE", "D"
    fast = 20
    slow = 50
    stop_pct = 3

    def init(self):
        self.fast_ema = self.I(ta.ema, self.close, self.fast)
        self.slow_ema = self.I(ta.ema, self.close, self.slow)

    def on_bar(self, bar):
        if self.position.is_flat and self.fast_ema.crossed_above(self.slow_ema):
            self.buy(size=bt.size.percent(95), stop=bt.pct(self.stop_pct))
        elif self.position.is_long and self.fast_ema.crossed_below(self.slow_ema):
            self.exit()
```

## 3. RSI(14) 均值回归（200 日 SMA 趋势过滤 + 持仓时限）

核心点：只在长期趋势线上方做超卖反弹；`max_hold = 15` 让 15 根内未修复的仓位自动退出，避免套牢拖延。区间须包含足够预热数据，否则 200 日均线在前段缺失，比较不会触发。

```python
import openalgo.backtest as bt
from openalgo import ta


class RsiMeanReversion(bt.Strategy):
    symbol, exchange, interval = "SBIN", "NSE", "D"
    period = 14
    oversold = 30
    exit_level = 55
    max_hold = 15

    def init(self):
        self.rsi = self.I(ta.rsi, self.close, self.period)
        self.trend = self.I(ta.sma, self.close, 200)

    def on_bar(self, bar):
        if self.position.is_flat and self.rsi[-1] < self.oversold and bar.close > self.trend[-1]:
            self.buy(size=bt.size.percent(95), stop=bt.pct(6))
        elif self.position.is_long and self.rsi[-1] > self.exit_level:
            self.exit()
```

## 4. 日内 5 分钟开盘区间突破（ORB）

核心点：`bar.time.strftime("%H:%M")` 是 bar 的开盘时刻（上游默认 IST）。`09:25` 开盘的第三根 5m K 线在 `09:30` 收盘，此时用 `self.high[-3:]` 与 `self.low[-3:]` 记录 09:15–09:30 区间；止损距离为 `bar.close - self.range_low` 点数，15:10 自动强平。国内期货请按对应交易时段（如 09:00 开盘则调整为 `"09:10"` 判区间、`14:50` 强平）改写时钟条件，切勿照搬 NSE 时间。

```python
import openalgo.backtest as bt


class OpeningRangeBreakout(bt.Strategy):
    symbol, exchange, interval = "SBIN", "NSE", "5m"
    product = "MIS"
    square_off = "15:10"

    def init(self):
        self.traded_today = True
        self.range_high = 0.0
        self.range_low = 0.0

    def on_bar(self, bar):
        clock = bar.time.strftime("%H:%M")
        if clock == "09:25":
            self.range_high = max(self.high[-3:])
            self.range_low = min(self.low[-3:])
            self.traded_today = False
        elif (
            clock > "09:25" and clock < "14:30" and self.position.is_flat and not self.traded_today
        ):
            if bar.close > self.range_high:
                self.buy(size=bt.size.percent(95), stop=bt.points(bar.close - self.range_low))
                self.traded_today = True
```

## 5. Donchian 通道突破 + 类级默认仓位比例

核心点：类属性 `size = bt.size.percent(50)` 让未显式指定 `size` 的 `self.buy()` 默认使用 50% 净值。突破比较用 `self.upper[-2]`（前一根已收盘通道上轨），避免与包含当前 K 线最高价的本根上轨比较导致永不突破。

```python
import openalgo.backtest as bt
from openalgo import ta

ENTRY_DAYS = 20
EXIT_DAYS = 10


class DonchianPercentSize(bt.Strategy):
    symbol, exchange, interval = "SBIN", "NSE", "D"
    size = bt.size.percent(50)

    def init(self):
        self.upper, self.middle, self.lower = self.I(ta.donchian, self.high, self.low, ENTRY_DAYS)
        self.exit_upper, self.exit_middle, self.exit_lower = self.I(
            ta.donchian, self.high, self.low, EXIT_DAYS
        )

    def on_bar(self, bar):
        if self.position.is_flat and bar.close > self.upper[-2]:
            self.buy()
        elif self.position.is_long and bar.close < self.exit_lower[-2]:
            self.exit()
```
