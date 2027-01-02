# 期权链基础：`/api/v1/optionchain` 参数、Greeks 与字段解读

> - 来源：`docs/api/options-services/optionchain.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/api/options-services/optionchain.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 1. 什么是期权链（Option Chain）

期权链按「行权价阶梯」把某个标的、某个到期日下的所有看涨期权（CE / Call）与看跌期权（PE / Put）排列在一起，每档同时给出报价、成交量、持仓量（OI）以及可选的隐含波动率（IV）与希腊字母（Greeks）。它是做期权分析、找平值/实值/虚值档位、观察市场持仓分布的核心入口。

端点：`POST http://127.0.0.1:<port>/api/v1/optionchain`

## 2. 请求参数

上游示例（印度 NIFTY 指数期权，⚠️ 仅在当前登录券商支持 `NSE_INDEX`/`NIFTY` 时可用）：

```json
{
  "apikey": "<your_app_apikey>",
  "underlying": "NIFTY",
  "exchange": "NSE_INDEX",
  "expiry_date": "25AUG26",
  "strike_count": 10,
  "with_greeks": true
}
```

| 参数 | 必填/可选 | 默认值 | 说明 |
|---|---|---|---|
| `apikey` | 必填 | - | OpenAlgo API Key |
| `underlying` | 必填 | - | 标的符号，如 `NIFTY`、`BANKNIFTY`、`SENSEX`（国内期权品种代码以当前登录期权数据源/券商的标的定义为准） |
| `exchange` | 必填 | - | 标的所在交易所代码，须在共享校验常量允许范围内（如上游 `NSE_INDEX` 等） |
| `expiry_date` | 必填 | - | **到期日，严格格式 `DDMMMYY`**：两位日 + 大写三位英文月缩写 + 两位年，例如 `25AUG26` 表示 2026 年 8 月 25 日。不要写成 `2026-08-25` |
| `strike_count` | 可选 | 全部档位 | 以平值（ATM）为中心，**向上和向下各取**多少个行权价档位；取值范围 **1～100** |
| `with_greeks` | 可选 | `false` | 是否附带 IV 和 Greeks 到每条腿 |
| `interest_rate` | 可选 | `0` | 无风险年化利率（**百分数数值**，如 7 表示 7%，不是 0.07），仅算 Greeks 时用；范围 **0～100** |

补充机制：券商适配器若有优化过的期权链专用接口会直接调用；否则服务在本地合约主表解析各档位合约，再通过归一化行情层批量取报价。

## 3. 返回顶层字段

裁剪示例结构：

```json
{
  "status": "success",
  "underlying": "NIFTY",
  "underlying_ltp": 24560.15,
  "underlying_prev_close": 24570.65,
  "expiry_date": "25AUG26",
  "expiry_ts": 1787652000,
  "server_ts": 1786356402,
  "atm_strike": 24550.0,
  "quotes_included": true,
  "greeks_included": true,
  "forward_price": 24580.0,
  "forward_source": "atm_pair",
  "chain": []
}
```

| 字段 | 类型 | 含义 |
|---|---|---|
| `status` | string | `success` 或 `error` |
| `underlying` / `underlying_ltp` / `underlying_prev_close` | - | 标的代码、最新价、前收盘价 |
| `expiry_date` | string | `DDMMMYY` 到期日 |
| `expiry_ts` | number \| null | 到期时刻的 **Unix 秒**（含交易所结算截止时间）；无法推导时为 `null` |
| `server_ts` | number | 服务器当前时间（Unix 秒） |
| `atm_strike` | number | 平值行权价（按标的价格就近匹配档位步长） |
| `quotes_included` / `greeks_included` | boolean | 本次是否真正取到了实时报价 / 附上了 Greeks |
| `forward_price` | number \| null | 计算 Greeks 用的**远期价格**（不是现货价）；未请求 Greeks 时为 `null` |
| `forward_source` | string \| null | 远期价来源标签（见下文）；未请求 Greeks 时为 `null` |

## 4. `chain` 数组与单腿字段

`chain` 中每项是一个行权价档位 `{ "strike": 24550.0, "ce": {...}, "pe": {...} }`。注意：**`ce` 或 `pe` 可能是 `null`**——当该行权价合约不在合约主表中时对应腿返回 `null`，遍历前必须判空。

每条期权腿字段：

| 字段 | 含义 |
|---|---|
| `symbol` | 期权合约完整代码（如 `NIFTY25AUG2624550CE`），下单时把这个字符串和对应衍生品交易所代码传给下单接口 |
| `label` | 相对位置标签：`ATM`（平值）、`ITM1`/`ITM2`...（实值 1 档/2 档…）、`OTM1`/`OTM2`...（虚值 1 档/2 档…）。注意同一档位对 CE 是 ITM 时对 PE 就是 OTM |
| `ltp` | 最新成交价 |
| `bid` / `ask` | 买一价 / 卖一价 |
| `bid_qty` / `ask_qty` | 买一量 / 卖一量（注意国内与上游数量单位可能按张或按标的单位） |
| `open` / `high` / `low` / `prev_close` | 当日开、高、低、昨收 |
| `volume` | 成交量 |
| `oi` | 持仓量（Open Interest） |
| `lotsize` | 每手合约单位（下单数量换算用） |
| `tick_size` | 最小报价跳动（算限价单报价档位用） |

## 5. Greeks 字段与 Black-76 定价逻辑（理解后才不闹笑话）

只有 `with_greeks: true` 时才返回以下字段；**对某条无法计算 Greeks 的腿，对应字段会被省略或不带值**，客户端必须做好缺失处理：

| 字段 | 含义与单位 |
|---|---|
| `implied_volatility` | 隐含波动率（IV），**百分数**：`14.92` 代表 14.92%，不是小数 0.1492 |
| `delta` | 标的每变动 **1 点**，期权价格变动多少。看涨为正（0～1），看跌为负（-1～0）。例：平值附近 delta 约 0.52 / -0.48 |
| `gamma` | 标的每变动 1 点，`delta` 的变化量 |
| `theta` | 每经过 **1 个日历日**，期权价格的时间价值衰减（通常为负） |
| `vega` | IV 每变动 **1 个百分点（1%）**，期权价格变动多少 |
| `greeks_note` | 特殊降级提示（可选出现，见下） |

### 定价模型与口径细节

- **模型是 Black-76**：适用于期货与远期期权定价。它**按远期价格（forward_price）而非现货价（LTP）算**，否则像印度指数期货那样长期升水的品种，所有 delta 都会被系统性算偏。
- **零额外请求**：Greeks 只用本次已经拉到的行情批量向量化求解，开启 `with_greeks` 不会给券商多打一堆接口请求，不容易触发券商限频。
- **远期价来源 `forward_source` 四种值**：
  - `atm_pair`：用平值看涨减平值看跌推远期（Put-Call 平价公式 `forward = strike + call - put`），且通过了与标的价格的一致性校验。
  - `atm_pair_unconfirmed`：ATM 的 Call/Put 反推出的远期偏离标的价，且周围定价档位太少不足以确认或否决它，仍沿用 ATM 对结果但标记未确认。
  - `strikes_around_atm`：周围多数有报价档位的远期推算值彼此接近而与 ATM 对不一致（或 ATM 对缺价），采用周围档位的中位数。
  - `underlying`：ATM Call 或 Put 无价且周围档位也给不出合理远期，退回使用标的最新价 LTP。
- **合理区间校验规则**：以平值远期与标的 LTP 比，向下偏离超过 **2%**、或向上偏离超过 **2% + 年化 10% 按剩余时间的利息**时，会被怀疑是陈旧价或错误价并尝试用周围 2 档内中位数替代（多数有报价档位彼此 2% 内一致才替换，孤档或平局不轻易替换）。**局限**：轻微错误（容差 2% 以内）不会被发现，临近到期 2 天时 2% 可能比整个平值跨式期权价格还大，陈旧报价仍会扭曲 Greeks；且校验用的是最近成交价 LTP，如果整排档位都很久没成交，陈旧报价也可能「投票压过」新鲜的 ATM 价。
- **剩余到期时间按真实截止时间算**：`expiry_ts` 已把交易所结算截止时间算进去（上游如 NFO/BFO 15:30 IST、CDS 12:30、MCX/NCO 取日历收盘、CRYPTO 17:30 等），直接用 `expiry_ts - server_ts` 可自己核对剩余秒数。
- **极端深实值/波动率超限时的兜底（`greeks_note`）**：当某腿报价隐含的波动率需要超过 **500%**（例如临到期不足一天、最新成交价还是早前的旧成交价）或根本无解时，`implied_volatility` 设为 `null`，Greeks 退化为按内在价值定价的结果：实值 `delta = 1`（看跌 `-1`）、虚值 `0`，`gamma`/`theta`/`vega` 均为 `0`，并在 `greeks_note` 写明原因。看到这些值时要明白它是模型退化结果而非真实市场敏感度。

## 6. 国内期货期权与新手使用边界

- OpenLVPA 期权链接口本身走原生 `/api/v1/optionchain`；能否返回数据取决于当前登录券商/数据源是否支持该期权标的的合约主表与期权行情。例如掘金/天勤支持哪些期权合约，以对应插件 `VALID_EXCHANGES` 与合约主表加载结果为准，不要用印度 `NIFTY` 示例直接在国内源上硬调。
- **最常见的期权新手风险**：买入虚值（OTM）期权看似便宜，但临近到期 theta 衰减极快，且方向看对但幅度不够照样亏光权利金；不要拿 `ltp` 乘股数去估算真实资金占用（期权买方付权利金、卖方缴保证金，两者完全不对称）。
- 用 AI 或脚本批量下期权多腿组合前，先在 Analyzer 模拟模式验证各腿 `symbol` 和 `lotsize` 映射无误，且注意多腿单在 `semi_auto` 下的审批规则。
