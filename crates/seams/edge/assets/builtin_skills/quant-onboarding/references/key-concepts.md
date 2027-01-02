# 新手核心概念速通：Key、会话、模式与接口契约

> - 来源：`docs/userguide/03-key-concepts/README.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/03-key-concepts/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 1. 两套「钥匙」不要混淆

| 名称 | 在哪里设置/获取 | 用来做什么 |
|---|---|---|
| 管理员用户名/密码（及可选 TOTP 二次验证） | `/setup` 创建，登录页使用 | 登录 OpenAlgo 网页界面，属于浏览器会话认证 |
| OpenAlgo API Key | 登录后进 `/apikey` 生成，64 位十六进制串 | 调用 REST `/api/v1/*` 和 MCP 时放在请求体 `apikey` 字段鉴权 |
| 券商凭据 / Token | 券商插件页或 `.env`（如掘金 GM Token、天勤账号密码） | 让 OpenAlgo 后端登录券商拿到券商会话 token |

- OpenAlgo 数据库 `ApiKeys` 表同时保存 API Key 的 Argon2 哈希（`api_key_hash`，配合 `.env` 的 `API_KEY_PEPPER` 校验）与 Fernet 可逆加密副本（`api_key_encrypted`）；已登录会话以带 `Accept: application/json` 请求头的 `GET /apikey`（或前端 `/apikey` 页面）可取回完整明文 Key；不要用 `POST /apikey` 取 Key，POST 会重新生成并轮换 API Key。Key 轮换或重生成后，OpenBitFun 预置 OpenAlgo MCP 需把新 Key 更新到 MCP 配置 `env.OPENALGO_API_KEY` 再在设置界面重连（`run_mcp` 从该环境变量读取 Key，不自动查库）；外部手动配置 Key 的客户端与 Webhook 也需同步更新。
- API Key 当前没有「按勾选框细分单个接口权限」的机制；持有有效 Key 即可调用该实例暴露的 REST 接口，但实际能否执行还受接口参数校验、Analyzer 模式、API Key 的 `auto`/`semi_auto` 策略、Action Center 审批和限频约束。

## 2. 三类模式与状态

- **券商会话（Broker Session）**：登录券商后后端持有的有效 token。券商会话会过期（常见如隔夜、日切或券商强制下线），表现为「Session expired / Token invalid」，此时需重新登录券商，而不是反复重发下单请求。
- **Analyzer 模拟模式**：开启时下单、改单、撤单走内置模拟撮合，查询持仓/资金也对应模拟账本；关闭则回到真实券商链路。开关状态可在 Analyzer 面板或 `/api/v1/analyzer` 相关接口查询（受 Key 模式限制，见 `analyzer-mode.md`）。
- **MCP 只读保护 `OPENALGO_MCP_READ_ONLY`**：这是 OpenBitFun 侧预置 OpenAlgo MCP 的环境变量安全档位。设为 `1` 时，MCP 只放行查询类工具，从工具入口挡住下单、平仓等写操作；这是给 AI Agent 的第一道保险，与 Analyzer 模拟模式互补而非互斥。

## 3. 合约代码（Symbol）与交易所（Exchange）

- 每次请求都要同时给对 `symbol` 和 `exchange`，二者组合才唯一确定合约。
- 上游原文以印度市场为主（如 `NSE` 股票、`NFO` 期货期权，指数 `NIFTY` 等）；在 OpenLVPA 中交易国内品种时，使用各数据源插件识别的格式（例如 `SH`/`SZ` 配 6 位股票代码、期货 `rb2510` 或交易所格式、`CRYPTO` 配加密交易对），详见 `symbol-format.md` 与 `cn-brokers-and-crypto.md`。
- 交易所代码还决定：合约乘数/整手规则、交易时段、价格最小跳动以及部分券商的保证金计算方式。

## 4. 订单与持仓的核心词汇

- `action`：`BUY`（买/开多方向）或 `SELL`（卖/平多或开空方向，具体净仓效果看产品类型与当前持仓）。
- `quantity`：数量。国内期货按「手」且必须为整数；不要把股票价格（元）当合约价值去估算保证金。
- `pricetype`：`MARKET`（市价）、`LIMIT`（限价）、`SL`（止损限价）等，配套字段为 `price`（限价/触发相关价格）与 `trigger_price`（触发价，视接口而定）。
- `product`：产品类型，常见如 `MIS`（日内/投机）、`CNC`（现货/持有）或期货对应的隔夜/投机产品码（具体取值以券商插件与订单常量为准，见 `order-constants` 说明）。
- `strategy`：策略标签字段（字符串）。强烈建议每次下单传清晰的 `strategy` 名，后续查询订单/持仓时平台用它做归因与过滤；OpenScript/Python 托管策略会自动或建议传入固定标签。
- `offset`：平今/平昨等开平偏移（支持该语义的期货数据源使用）。上期所（SHFE）与能源中心（INE）区分平今/平昨，整合包相关实现默认优先 `CLOSETODAY`，也可由持仓自动处理。

## 5. 接口调用的通用姿势

所有原生 REST 业务接口都以 POST + JSON 为主，URL 形如 `http://127.0.0.1:<port>/api/v1/<接口名>`，Body 里带 `"apikey": "你的64位Key"`。示例（查询历史 K 线骨架）：

```json
{
  "apikey": "<64位API_KEY>",
  "symbol": "rb2510",
  "exchange": "SHFE",
  "interval": "1m",
  "start_date": "2026-12-01",
  "end_date": "2026-12-05"
}
```

**两条铁律**：
1. **先读后写**：下单前查合约、资金、持仓与当前价格；下单后查订单簿与持仓核对，不凭「我觉得应该成功了」继续下一步。
2. **超时不等于失败**：网络超时或返回不明确时，券商可能已收到订单。若响应带 `retry_safe: false`，或无法确认订单是否落地，必须先查订单簿/成交/持仓，绝不直接重发同一笔单。
