# 下第一笔订单：从安全模拟到接口调用与订单常量

> - 来源：`docs/userguide/10-placing-first-order/README.md` 与 `docs/prompt/order-constants.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/10-placing-first-order/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 1. 下单前自检清单

- [ ] OpenAlgo MiniApp 后端已启动并正常加载界面。
- [ ] 已在 `/broker` 完成数据源/券商登录（主表状态 Ready）。
- [ ] 已在 `/apikey` 生成并保存 API Key（界面内 API Playground 会自动用会话 Key）。
- [ ] 已确认当前模式是 **Analyze**（顶栏徽标），第一笔练习绝不在 Live 模式下盲发。
- [ ] 已核对合约代码与交易所配套、数量单位（期货为手，整数）。

## 2. 方法一：用 API Playground 下第一单（最简单）

1. 打开顶栏模式开关切到 **Analyze**，核对 **Analyze** 徽标已亮起（手机窄屏在 Menu 顶部）。
2. 打开 `/sandbox` 查看模拟账户参数（上游默认起始资金为 ₹1,00,00,000，即 1 千万印度卢比；OpenLVPA 中数值按此默认账本显示，可自己在 `/sandbox` 修改）。
3. 从 Dashboard 进入 **API Playground**（接口演练场），选择 `placeorder` 表单填写：

| 字段 | 示例（上游示例） | 国内期货练习替换思路 |
|---|---|---|
| Symbol | `SBIN` | 如 `rb2510`（先用合约搜索确认当前挂牌合约） |
| Exchange | `NSE` | 对应如 `SHFE` |
| Action | `BUY` | 买入开多方向 |
| Quantity | `100`（股） | 期货用 `1`（1 手） |
| Price Type | `MARKET` | 市价或 `LIMIT`（配 `price`） |
| Product | `MIS`（日内） | `MIS` 或 `NRML`（按券商支持） |
| Strategy | `MyFirstOrder` | 自定义标签，方便持仓归因 |

4. 点 **Place Order** 提交，等待 JSON 返回。
5. **核对成交与持仓**（关键一步，不能只看返回 success）：
   - 打开 **Order Book**（订单簿）：市价单状态通常很快变为 Complete/Complete-like 完成态（具体状态文案以插件归一化为准）；LIMIT 偏离现价则可能 Pending。
   - 打开 **Positions**（持仓页）：能看到对应合约、`strategy` 标签与净持仓数量。

## 3. 方法二：用 REST API 下第一单

端点：`POST http://127.0.0.1:<port>/api/v1/placeorder`（OpenLVPA 端口读 `<MiniApp根>\openalgo-runtime.json` 的 `port`，不要照抄上游独立版默认的 `5000`）。

cURL 示例（上游写法，字段值为字符串或数字均可被 schema 解析，建议按文档统一传字符串或整数）：

```bash
curl -X POST http://127.0.0.1:<实际port>/api/v1/placeorder \
  -H "Content-Type: application/json" \
  -d '{
    "apikey": "YOUR_API_KEY",
    "strategy": "CurlTest",
    "symbol": "rb2510",
    "exchange": "SHFE",
    "action": "BUY",
    "quantity": "1",
    "pricetype": "MARKET",
    "product": "MIS"
  }'
```

Python 代码示例：优先用标准库 `urllib.request` 直接 POST JSON 最直观，避免对第三方库隐式行为的误解：

```python
import json, urllib.request

payload = {
    "apikey": "YOUR_API_KEY",
    "strategy": "PyFirst",
    "symbol": "rb2510",
    "exchange": "SHFE",
    "action": "BUY",
    "quantity": "1",
    "pricetype": "MARKET",
    "product": "MIS",
}
req = urllib.request.Request(
    "http://127.0.0.1:<实际port>/api/v1/placeorder",
    data=json.dumps(payload).encode("utf-8"),
    headers={"Content-Type": "application/json"},
)
with urllib.request.urlopen(req, timeout=15) as r:
    print(json.loads(r.read().decode("utf-8")))
```

（上游官方 `openalgo` Python SDK 写法：`from openalgo import api` → `api(api_key=..., host=...)` → `client.placeorder(symbol=..., exchange=..., action=..., quantity=..., price_type="MARKET", product=..., strategy=...)`，注意 SDK 参数名是 `price_type`，REST JSON 键是 `pricetype`。）

## 4. 读懂订单响应（新手最容易误读的地方）

**`status: "success"` 只代表「平台/券商已受理」，不等于「已经成交」！**

成功受理示例：

```json
{ "status": "success", "orderid": "230125000012345" }
```

| 情况 | 返回特征 | 你应该怎么做 |
|---|---|---|
| 普通链路已受理 | `status: "success"`，有 `orderid` | 拿 `orderid` 去订单簿查状态，再看持仓和成交回报 |
| 智能单无需调仓 | `status: "success"` 或提示，`message` 为 `"No action needed"` 类信息 | 当前持仓已等于目标仓位，未发新单，属正常结果 |
| `semi_auto` 待审批 | `status: "success"`，带 `mode: "semi_auto"` 与 `pending_order_id` | 单子在 **Action Center** 等人批准，还没发给券商 |
| 参数/保证金拒单 | `status: "error"`，`message` 说明原因 | 读 `message`（如 `Insufficient margin` 保证金不足、`Invalid symbol` 合约错），改对再发 |

### 超时或返回不明确时：绝不盲目重发！

上游反复强调的原则：
- **网络超时、连接断开、502 丢失响应 ≠ 券商拒单**。券商可能已经收到并成交了订单。
- 若响应带 `retry_safe: false`，或在 OpenLVPA Agent/MCP 调用中拿到不确定结果：**先去券商订单簿、成交记录、持仓三处核对**，确认那笔单确实没下出去，再决定是否补发；直接重发极易造成双倍持仓。

## 5. 订单常量表（`order-constants.md` 核实）

- **Action（方向）**：`BUY`、`SELL`。
- **Price Type（价格类型，`pricetype`）**：`MARKET`（市价）、`LIMIT`（限价）、`SL`（止损限价）、`SL-M`（止损市价，注意连字符写法是 `SL-M`）。
- **Product Type（产品类型，`product`）**：`CNC`（现货持有/现金结转）、`NRML`（期货期权普通隔夜保证金产品）、`MIS`（日内自动平仓产品）。国内期货部分插件对 `MIS`/`NRML` 映射有自身规则，不支持的产品类型券商会拒单。
- **Exchange（上游原生列表）**：`NSE`、`NFO`、`CDS`、`BSE`、`BFO`、`BCD`、`MCX`、`NCDEX`、`NCO`（部分券商专属如 Zerodha）、`CRYPTO`（上游原文注 Delta Exchange / CoinDCX；OpenLVPA 中 `CRYPTO` 已扩展承接 `binance`/`okx`/`bybit` 等加密源）、`NSE_INDEX` / `BSE_INDEX` / `MCX_INDEX` / `GLOBAL_INDEX`（仅行情不可下单的指数类代码）。OpenLVPA 国内交易所扩展为 `SH`、`SZ`、`BJ`、`SHFE`、`DCE`、`CZCE`、`CFFEX`、`INE`、`GFEX`。
- **`/strategy` 策略托管模块的两条特殊规则**（与普通下单接口不同，别混淆）：
  1. 策略配置的 `product` 是「意图」：含隔夜持有意图的衍生品在衍生品交易所按 `NRML` 发、现货交易所按 `CNC` 发，`MIS` 保持 `MIS`；实际发出的产品类型记录在每条策略订单行里。
  2. `/strategy` 模块的开仓与每条腿的退出**只用 `MARKET`**。因为策略腿对象没有为 `LIMIT`/`SL` 配价格，该模块拒绝假装支持限价/止损单类型；需要挂单请走普通 `/placeorder` 或 OpenScript/Python 策略自身逻辑。

## 6. 常见拒单原因速查

| message 提示 | 原因 | 处理 |
|---|---|---|
| Insufficient margin | 可用保证金不足（或 Analyzer 模拟资金被占满） | 减小数量或核对 `/sandbox` 资金 |
| Invalid symbol / Symbol not found | 代码或交易所错、主表未就绪 | 用合约搜索核对 `symbol`+`exchange` |
| Market is closed / Session expired | 休市或券商 token 过期 | 确认交易时段；回 `/broker` 重登券商 |
| Invalid quantity / lot size | 非整手或数量格式不对 | 非加密品种传正整数数量 |
