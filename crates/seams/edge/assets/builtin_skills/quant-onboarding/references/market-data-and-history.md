# 行情与历史数据：`/api/v1/history`、K 线周期与 OI/delta 口径

> - 来源：`docs/api/market-data/history.md`，并合入 OpenLVPA 原生行情路由与 OI/加密数据契约说明
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/api/market-data/history.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。整合包国内与加密数据源能力补充以 OpenLVPA 真实代码口径为准。

## 1. 历史 K 线接口 `/api/v1/history`

所有历史 K 线都通过 OpenAlgo 原生接口获取：

`POST http://127.0.0.1:<port>/api/v1/history`

（在 OpenLVPA 中端口读 `<MiniApp根>\openalgo-runtime.json` 的 `port`；页面内请求由桥接自动走原生通道并附 Key。）

### 请求体字段

| 参数 | 必填 | 说明 |
|---|---|---|
| `apikey` | 是 | 64 位 OpenAlgo API Key |
| `symbol` | 是 | 交易合约代码（如 `rb2510` 或上游示例 `SBIN`） |
| `exchange` | 是 | 交易所代码（上游支持 `NSE`/`BSE`/`NFO`/`BFO`/`CDS`/`BCD`/`MCX` 等；OpenLVPA 另支持 `SH`/`SZ`/`BJ`/`SHFE`/`DCE`/`CZCE`/`CFFEX`/`INE`/`GFEX` 与 `CRYPTO`） |
| `interval` | 是 | K 线周期，见下表 |
| `start_date` | 是 | 开始日期，格式 `YYYY-MM-DD` |
| `end_date` | 是 | 结束日期，格式 `YYYY-MM-DD` |

标准周期（上游文档）：

| `interval` | 含义 |
|---|---|
| `1m` | 1 分钟 |
| `3m` | 3 分钟 |
| `5m` | 5 分钟 |
| `10m` | 10 分钟 |
| `15m` | 15 分钟 |
| `30m` | 30 分钟 |
| `1h` | 1 小时 |
| `D` | 日线 |

> 各券商/数据源插件实际支持的周期集合可能更宽或更窄（例如某些源原生支持 `2m`/`4h`/`W` 等，或分钟级只支持特定档位）。可调用相关 Intervals 接口或查阅插件文档确认当前券商支持的周期，不支持时平台会返回明确错误或按插件规则报错。

### 请求示例

```json
{
  "apikey": "<你的64位API_KEY>",
  "symbol": "rb2510",
  "exchange": "SHFE",
  "interval": "5m",
  "start_date": "2026-12-01",
  "end_date": "2026-12-05"
}
```

### 返回结构

```json
{
  "status": "success",
  "data": [
    {
      "timestamp": "2025-04-01 09:15:00+05:30",
      "open": 766.50,
      "high": 774.00,
      "low": 763.20,
      "close": 772.50,
      "volume": 318625
    }
  ]
}
```

基础字段：`open`（开）、`high`（高）、`low`（低）、`close`（收）、`volume`（成交量），`timestamp` 为时间戳。

**关于 `timestamp` 类型的上游文档提醒（重要）**：上游 `history.md` 里出现了自相矛盾的描述——上方 JSON 示例写的是带时区的字符串 `"2025-04-01 09:15:00+05:30"`，Notes 里又写「Response timestamps are Unix timestamps（Unix 秒数值）」，字段表又标 string (IST)。**实战写法：客户端不要假设它固定是数字或固定是字符串**，写解析时兼容两种情况：

- 若是纯数字（int/float 或全数字字符串），按 **Unix 时间戳（秒）** 处理并转成你需要的时区，不要把它当 IST 本地时间字符串；
- 若是带 `+05:30` 或 `+08:00` 等偏移量的 ISO 字符串，按时区偏移解析成绝对时间后再转 UTC 或北京时间（国内数据源通常返回 `+08:00` 或对应本地时间偏移）。

期货与衍生品返回里还可能带有 `oi`（持仓量）等扩展字段；没有该字段或为 `null` 表示该根 K 线没有真实持仓量数据。

## 2. 历史深度与可用性的现实边界

- **历史深度取决于数据源/券商**：上游提示分钟级日内数据通常只有最近 30～90 天，日线历史更长；国内公共源 `cnhistory` 与本地 1m 缓存库（`app/db/history_1m/`）能补一部分历史，但不同插件深度不同，不要假设任意起止日期都有数据。
- **非交易时段无 K 线是正常事实**：周末、节假日、夜盘收盘间隙返回空或稀疏区间不是接口坏了，先看交易所日历与时段。
- **合约代码错会明确报错或空数据**：优先去合约主表或合约搜索接口核对。

## 3. OpenLVPA 行情链路与原生路由（纠偏重点）

- OpenLVPA 的所有国内与加密行情请求都走原生 `/api/v1/*`（主要是 `/api/v1/history`、`/api/v1/quotes` 等），由原生 `history_service` 等服务按当前登录券商直接分发到 `broker.<名称>.api.*` 插件，不做跨券商强制路由。
- **没有私有 HTTP 服务，也没有已拆除的 `/api/v1/orderflow` 旁路**。凡是网上或旧文档提到「连本地某个固定代理端口拉 delta / 主动买卖指标」的说法一律作废，不要照抄。
- **1m 本地缓存与同步**：MiniApp 启动脚本会拉起 `cnhistory` 的后台 1m 同步 daemon 线程，把增量 1m K 线持续落入本地 SQLite，减少重复向公共源拉取。
- **OI（持仓量）同源连续原则**：历史与实时 OI 必须来自**同一交易所同一接口体系**的连续序列（例如币安历史用 `/futures/data/openInterestHist`、实时用 `/fapi/v1/openInterest`，同一所内衔接）。**严禁把不同交易所的 OI 拼起来算变化量**，那会产生虚假的巨大跳变。
- **`delta`（主动买卖量）口径**：
  - 国内有真实逐笔 side 的源按原生字段给；天勤 `cntqsdk` 原生不提供全市场 side，OpenLVPA 采用实时盘口价差法估算（成交价≥卖一记主动买、≤买一记主动卖），真实累积在本地 `cn_delta_est.db` 并标注为估算来源。
  - **在线会话之前未累积的时段没有历史 `delta`**，返回 `null`/缺口是正常事实，**不会用后补猜测值或 0 填充**。
- **加密 `aggTrades` 逐笔归档与读取**：`interval` 取合法 K 线周期（如 `"5m"`，仍受 `SUPPORTED_INTERVALS` `OneOf` 校验，`aggTrades` 不是合法 `interval`）；逐笔数据通过 `POST /api/v1/history` 请求体携带有效 `apikey`、`symbol`、`exchange`（`CRYPTO`）、合法 `interval`、`start_date`/`end_date`（`YYYY-MM-DD`，按 UTC 日界解析）与 `"data_type": "aggTrades"` 获取。后端先校验 `apikey`（无效返回 HTTP 403），再按需归档并读取本地 `agg_trades` 表（`interval` 不用于逐笔分桶），成功返回 HTTP 200 `{"status": "success", "data_type": "aggTrades", "data_source": "cnhistory_agg_trades", "data": [...逐笔记录...]}`；归档受磁盘空间安全闸保护，磁盘不足时暂停新归档，不回填假数据。请求示例：

  ```json
  {
    "apikey": "<你的64位API_KEY>",
    "symbol": "BTCUSDT",
    "exchange": "CRYPTO",
    "interval": "5m",
    "start_date": "2026-12-01",
    "end_date": "2026-12-02",
    "data_type": "aggTrades"
  }
  ```

## 4. 自定义指标与 Agent 怎么取数

- 自定义指标 `sixiang.js`（四象）、`qiankun.js`（乾坤）以及用户自写的 JS 指标，统一走原生 `/api/v1/history` 获取 K 线及可用的 `oi` 等字段（详见 `custom-indicators.md`）。OpenLVPA 为这两项指标保留的纪律是：**缺 `oi` 或 `delta` 时计算结果为 `null`（缺口），绝不补 0 伪装成真实数值**。
- Agent 通过 MCP 拉数时，同样优先使用预置 `openalgo` MCP 暴露的原生行情/历史工具（`mcp__openalgo__*`），参数就是标准 `symbol`、`exchange`、`interval`、日期范围等；工具返回空或报错时如实报告，不编造价格或持仓量。
