# 合约代码（Symbol）与交易所（Exchange）格式

> - 来源：`docs/userguide/symbol-format/README.md`（上游提示词规范另见 `docs/prompt/symbol-format.md`），国内部分按 OpenLVPA 各数据源插件 `symbol_map` 核实补充
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/symbol-format/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。国内交易所与自建源代码段为整合包定制事实补充。

## 1. 黄金法则：`symbol` 与 `exchange` 必须配套

OpenAlgo 接口里传合约时永远同时给两个字段：

- `symbol`：合约代码字符串（不带券商私有前缀的 OpenAlgo 标准写法）。
- `exchange`：交易所代码（枚举白名单内的大写代码）。

同一代码在不同交易所可能是完全不同的东西（例如同名标的在股票所与商品/期货所含义不同）。插件内部的 `mapping/` 负责把 `(symbol, exchange)` 映射成券商终端原生代码（例如掘金会映射为 `SHFE.rb2510` 形式）。

## 2. 上游原生市场格式（原文示例，供理解结构）

上游面向印度券商（如 Zerodha、Upstox 等），常见规则如下：

| 品种类别 | exchange | symbol 规则示例 | 说明 |
|---|---|---|---|
| 现货股票 | `NSE` / `BSE` | `SBIN`、`RELIANCE` | 用交易代码（trading symbol）而非公司中文/英文全名 |
| 指数 | `NSE` / `BSE` | `NIFTY`、`BANKNIFTY`、`SENSEX` | 指数本身用于看行情，部分指数不可直接下单 |
| 期货 | `NFO` / `MCX` | 标的 + 到期日（DDMMMYY 风格或券商规范） | 合约到期月份代码按插件合约表为准 |
| 期权 | `NFO` | 标的 + 到期 + 行权价 + `CE`（看涨）/`PE`（看跌） | 行权价数字不带多余小数位（除非合约表本身如此） |

> 上游原生代码中的金额单位是印度卢比（₹），交易所 `NSE`/`BSE`/`NFO`/`BFO`/`MCX`/`CDS` 等属于印度市场体系。**在国内环境不要把印度示例代码原样提交给国内数据源。**

## 3. OpenLVPA 国内合约格式（按插件映射核实）

### A 股与北交所

- `exchange` 取 `SH`（上交所）、`SZ`（深交所）或 `BJ`（北交所，部分公共源支持）。
- `symbol` 为 **6 位数字证券代码**，如：

```json
{ "symbol": "600519", "exchange": "SH" }
```

```json
{ "symbol": "000001", "exchange": "SZ" }
```

### 国内期货（`SHFE` / `DCE` / `CZCE` / `CFFEX` / `INE` / `GFEX`）

- 支持的期货交易所白名单：`SHFE`（上期所）、`DCE`（大商所）、`CZCE`（郑商所）、`CFFEX`（中金所）、`INE`（上期能源）、`GFEX`（广期所）。
- `symbol` 支持常见品种+月份数字格式（如 `rb2510` 或 `RB2510`），各插件 `symbol_map` 会按目标券商规则归一化（例如掘金映射为 `SHFE.rb2510`；郑商所合约在部分终端里使用 3 位数字月份或特定大小写惯例，映射层负责转换，但遇到「Symbol Not Found」时应优先用合约搜索/合约主表返回的标准代码）。
- **主连合约**：用主连代码（如 `RB0` 风格主连标识）查看主力连续行情；**实盘下单要下具体月份的真实挂牌合约**，主连仅作行情参考（除非插件明确支持主连映射下单，否则不要直接拿主连代码下单）。
- 开平与平今/平昨：国内期货 `quantity` 单位为「手」，必须为整数。上期所（`SHFE`）和能源中心（`INE`）区分平今（`CLOSETODAY`）与平昨（`CLOSE`），支持 `offset` 参数的接口可显式指定，整合包相关链路在未指定或自动处理时默认优先 `CLOSETODAY`。

### 加密合约（`CRYPTO`）

- `exchange`：`CRYPTO`（部分兼容 `BINANCE`）。
- `symbol`：使用对应插件映射识别的交易对写法（如 `BTCUSDT` 或插件合约表标准符号）。加密交易对代码大小写与分隔符以 `/api/v1` 合约搜索返回结果最稳妥。

## 4. 怎么 100% 拿到正确代码，不靠猜

1. 登录数据源后，先等 Dashboard 上 **Master Contract 状态变为 Ready**（`cnhistory`/`cnquotes` 等公共源或对应插件完成合约表加载）。
2. 在 OpenAlgo 界面的合约搜索框或 `/charts` 搜索框输入品种名/代码片段（如 `rb` 或 `600519`），直接选下拉列出的项。
3. 或使用 OpenAlgo 原生合约搜索接口（在 MCP 只读工具集中对应合约搜索工具）查询候选 `(symbol, exchange, lotsize, tick)`。
4. 确认返回信息里的 **最小价格跳动（tick size）** 与 **合约乘数/每手单位（lot size）**：限价单报价若不是 tick 的整数倍，券商端会直接拒单。

## 5. 常见报错对照

| 现象 | 常见根因 | 处理 |
|---|---|---|
| `Symbol Not Found` / 找不到合约 | 主表未下载完；交易所与代码不配套；把中文品种名直接当 symbol | 等主表 Ready → 用合约搜索查标准代码 → 核对 `exchange` |
| 能查行情但下单被拒 | 价格偏离涨跌停或最小跳动不符；合约已摘牌/到期；交易时段休市 | 核对 tick size、最新价、合约到期日与当前交易时段 |
| 用印度示例 `SBIN`/`NFO` 报无权限或找不到 | 当前登录的是国内数据源或国内券商会话 | 换成国内代码与对应交易所，或按所选券商支持的市场传参 |
