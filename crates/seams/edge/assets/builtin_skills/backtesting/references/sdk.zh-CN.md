<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/backtesting 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# OpenAlgo 回测 SDK 与引擎口径（中文整理）

本文整理自 OpenAlgo 2.4.x 回测文档 `reference/sdk/`。带 `api(...)` 与 `bt.backtest(...)` 的整段写法用于本地或自有 Python 环境完整脚本；交给受管回测沙箱的代码只保留导入与 `bt.Strategy` 子类。

## 1. 完整脚本与沙箱代码的区别

标准本地完整脚本骨架：

```python
import os
import openalgo.backtest as bt
from openalgo import api, ta

api_key = os.environ.get("OPENALGO_API_KEY", "")
host = os.environ.get("OPENALGO_HOST", "http://127.0.0.1:5000")
client = api(api_key=api_key, host=host)
# MyStrategy 在此处定义（同 SKILL.md 示例）
result = bt.backtest(MyStrategy, client, start="2024-01-01", end="2025-12-31", capital=1_000_000)
print(result.summary())
trades = result.trade_list()  # 已平仓交易表，一行一笔
```

注意：在 OpenLVPA MiniApp 释放环境中，后端监听端口由 `<MiniApp根>/openalgo-runtime.json` 的 `port` 字段决定，不是固定 5000。把脚本放进 `/python` 托管运行时，优先读环境变量 `FLASK_PORT` 拼接 `http://127.0.0.1:<port>`。

## 2. 类配置与生命周期

- 类属性：`symbol`、`exchange`、`interval`；`product` 可设 `"CNC"`（隔夜/交割口径）或 `"MIS"`（日内口径），期货按券商真实产品类型核对。
- 周期：`"D"` 日线；分钟线 `"1m"`, `"3m"`, `"5m"`, `"10m"`, `"15m"`, `"30m"`；小时 `"1h"`。是否可用先用 `mcp__openalgo__get_available_intervals` 或历史接口核实。
- `square_off = "HH:MM"`：日内策略收盘前强平时间。分钟 bar 的 `bar.time` 是该 bar 的**开盘时间**（上游默认 IST 时区展示，`strftime("%H:%M")`）。
- 参数覆盖：运行器支持对类属性参数做当次覆盖而不改源码（如临时把 `fast=10, slow=30` 传入回测配置），不要把参数硬编码散落在 `on_bar` 里。
- 多标的：受管单类沙箱通常限定单一标的；需要多标的组合时可在自有 Python 环境分别实例化或用引擎多标的接口，并明确组合层资金分配规则，不虚构相关性对冲效果。

## 3. 指标序列视图（`self.I`）

- `self.I(func, *args)` 包装指标函数，返回序列视图（SeriesView）或元组视图（多输出指标，如 Supertrend、MACD、Donchian）。
- 序列视图支持 `[-1]`（最新一根）、`[-2]`（前一根）、切片 `[-3:]`，以及方法 `crossed_above(other)`、`crossed_below(other)`。
- 也可直接写数值比较 `self.rsi[-1] < 30`，或传标量给 `crossed_below(70)`。
- 指标预热期（如前 200 根均线）数值缺失时，不要手动拿 `0` 顶替；用价格或收盘序列比较前先确认 `bar.close` 与指标值有效。
- 自定义逻辑只能读当前及历史索引（`[-1]`、`[-2]`），禁止用未来索引或整段 DataFrame 末尾值回头算前面信号（前视偏差）。

## 4. 订单、止损止盈与风控参数

### 下单与平仓

- `self.buy()`：不带参数时按可用现金（扣估算费用与约 2% 现金缓冲）或引擎默认整手规则买入；期货/期权明确传 `lots=`（手数）或 `qty=`（单位数）。
- `self.sell()`：持多时减仓；空仓时开空（仅限允许做空品种与周期；现货日线递延不可做空）。期货做空同样需保证金充足。
- `self.exit()`：平掉全部持仓；`self.exit(fraction=0.5)` 平掉一半。
- 限价/指定价：如需非市价成交口径，查阅当前安装 `openalgo.backtest` 版本的 `limit`/`price` 参数签名，不臆造参数名。
- 移动止损：`trail=bt.trail_pct(10)`（从最优价格回撤 10% 触发）；止损止盈也可写 `bt.points(n)`、`bt.atr(k)`、`bt.pct(p)`。

### 日内与账户级风控类属性

| 类属性 | 作用 |
|:--|:--|
| `max_hold` | 最大持仓 K 线根数，到期未出场则平仓（如 `max_hold = 15`） |
| `cooldown` | 两次入场之间的冷却 K 线数，避免同一信号反复开仓 |
| `square_off` | 日内强制平仓时钟（如 `"15:10"`） |
| 日亏损上限 / 日交易次数上限 | 引擎与风险层支持的当日风控阈值；拒绝原因见 `result.warnings` 与拒单记录 |

出场原因（exit reason）常见分类：信号出场、止损（stop）、止盈（target）、移动止损（trail）、到期平仓（max hold / square off）、收盘强平。复盘时统计各出场原因占比比只看净值曲线更能定位策略缺陷。

### 拒单常见原因

- 保证金不足（cash/margin 不足以覆盖下单名义价值或期货保证金）。
- 非交易时段或日内截止窗口之外下单（太晚的入场被 cutoff 拦截）。
- 可卖数量不足、做空限制（如现货递延禁止做空）。
- 预热期未结束即触发依赖指标的条件（不应发生，发生说明写了错误的默认值兜底）。

## 5. 数据来源、复权与成本滑点

- **K 线来源**：引擎从 OpenAlgo 后端（Historify 本地库或当前券商行情源）拉取历史数据。先确认数据源会话在线（`cngm` 需 `gmterm-serv` 运行并登录；`cntqsdk` 需天勤会话）。
- **起始日前的预热历史**：`start_date` 之前的数据可用于均线预热；若显式传入自带 DataFrame，列名需为 `open/high/low/close/volume`（首字母大写或日期索引不规范时需按 SDK 约定改名/设索引），`tz=` 用于无时区时间戳对齐。
- **拆股与分红（Splits & bonuses）**：回测价格口径取决于历史源是否复权；跨多年股票回测若不复权会制造假跳空，期货换月主连亦有跳空，需在摘要中说明。
- **止损触发顺序**：同一根 K 线内同时触及止损与止盈时，引擎按既定保守规则撮合（无法知道分钟内先后顺序），极端行情跳空可能使成交价劣于止损价。
- **费用与滑点**：`result.costs` 记录每笔成交费用（印花税/交易所费/经纪商佣金等，上游默认印度费率结构，国内期货须按券商真实费率设置或说明默认假设）。滑点 `slippage` 可设；把滑点调大、成交推迟一根（延迟成交压力测试）能检验策略是否靠理想成交价赚钱。
- **整手与部分成交**：默认按整数单位/手撮合；开启 fractional（部分份额）只适用于支持碎股的资产，不适用于期货。

## 6. 绩效指标含义（`result.metrics` 与 `result.summary()`）

- **净利润 / 收益率**：期末净值减初始资金及其相对初始资金的百分比。
- **CAGR（年化复合收益率）**：按区间年数折算的复合年化增长率，短于一年样本年化会放大偶然性。
- **最大回撤（Max Drawdown）**：历史最高净值到随后最低净值的最大跌幅，含百分比与金额；同时关注最长回撤修复时间。
- **交易次数与胜率**：已平仓笔数与盈利笔数占比；少于约 30 笔时统计意义很弱（上游 summary 会提示 `Overfitting: too few trades to judge`）。
- **Profit Factor（盈亏因子）**：总盈利 / 总亏损绝对值；接近 1 说明扣除费用后优势极薄。
- **平均盈利 / 平均亏损、Expectancy（期望值）**：单笔期望 = 胜率×平均盈利 − 败率×平均亏损绝对值 − 单笔成本。
- **Sharpe / Sortino**：单位总波动 / 下行波动对应的超额收益，依赖无风险利率与年化口径假设。
- **Exposure（市场暴露时间占比）**：持仓 bar 占总 bar 数比例；低暴露高换手与高暴露策略的资金效率不可直接比收益率。
- **MAE / MFE（最大不利/有利 excursion）**：持仓期间最不利与最有利浮盈浮亏，用于检验止损是否过窄或过宽。
- **`_pct` 字段**：名称以 `_pct` 结尾的字段已经是百分数数值（如 `12.34` 即 12.34%），不要再乘 100。
