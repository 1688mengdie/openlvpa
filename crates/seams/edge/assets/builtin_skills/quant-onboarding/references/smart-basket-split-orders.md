# 智能单、篮子单与拆单：批量下单语义与部分失败风控

> - 来源：`docs/userguide/12-smart-orders/README.md`、`docs/userguide/13-basket-orders/README.md`、`docs/api/order-management/placesmartorder.md`、`basketorder.md`、`splitorder.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/12-smart-orders/README.md`、`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/13-basket-orders/README.md`、`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/api/order-management/placesmartorder.md`、`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/api/order-management/basketorder.md`、`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/api/order-management/splitorder.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 一、智能单 `placesmartorder`：按目标净仓位自动对齐

端点：`POST /api/v1/placesmartorder`

它和普通单最大的区别：普通单说「买 100」，不管你现在有多少；智能单说「我要目标净持仓 `position_size` 是 X」，平台先查当前持仓，再只补差额。

### 请求示例与参数

```json
{
  "apikey": "<your_app_apikey>",
  "strategy": "Test Strategy",
  "exchange": "NSE",
  "symbol": "IDEA",
  "action": "BUY",
  "product": "MIS",
  "pricetype": "MARKET",
  "quantity": "1",
  "position_size": "5",
  "price": "0",
  "trigger_price": "0",
  "disclosed_quantity": "0"
}
```

| 参数 | 必填/可选 | 默认 | 说明 |
|---|---|---|---|
| apikey, strategy, exchange, symbol, action | 必填 | - | 基础字段；`action` 取 `BUY`/`SELL` |
| quantity | 必填 | - | 单次下单/信号开仓数量（非加密须整数） |
| position_size | 必填 | - | **目标净持仓**：正数=多仓目标、负数=空仓目标、0=目标空仓 |
| product | 可选 | `MIS` | 产品类型 |
| pricetype | 可选 | `MARKET` | `MARKET`/`LIMIT`/`SL`/`SL-M` |
| price / trigger_price / disclosed_quantity | 可选 | `0` | 限价/触发价/披露数量 |

### 行为矩阵（背熟这张表再写策略）

| Action | 参数 quantity | 参数 position_size | 当前净持仓 | 平台实际动作 |
|---|---|---|---|---|
| BUY | 100 | 0 | 0 | 无仓但目标为 0：按信号式行为买入 `quantity`（+100） |
| BUY | 100 | 100 | -100（空100） | BUY 200，把 -100 翻成 +100 |
| BUY | 100 | 100 | 100（多100） | **不动**（仓位已达目标），不生成多余单 |
| BUY | 100 | 200 | 100 | BUY 100，补足到 +200 |
| SELL | 100 | 0 | 0 | 无仓但目标为 0：按信号式行为卖出 `quantity`（100） |
| SELL | 100 | -100 | +100（多100） | SELL 200，把 +100 翻成 -100 |
| SELL | 100 | -100 | -100（空100） | 不动（仓位已达目标） |
| SELL | 100 | -200 | -100 | SELL 100，补到 -200 |

### 智能单四大风险点

1. **`position_size=0` 非幂等！** 语义是「退出已有持仓；但如果当前已经空仓（flat），则按信号模式开出所给的 `quantity`（BUY 或 SELL）」。因此**不能拿 `position_size=0` 当「确保平仓且不会反手」的重试指令反复调用**：第一次平掉了仓，第二次重发就会在空仓状态下反向开仓！
2. **读持仓失败 = 报错，绝不假装当前持仓为 0**：如果平台查询持仓簿失败，智能单必须报错中止；你在外部自己包逻辑时也要遵守同一原则。
3. **丢响应返回 502 时**：表示订单可能已经发出，必须先核对订单簿与持仓簿再决定是否重试。
4. **频率限制**：`.env` 中 `SMART_ORDER_RATE_LIMIT` 控制，默认每秒 **10 次**；支持的市场与 product 受当前券商插件限制；只有 `CRYPTO` 允许小数数量。

## 二、篮子单 `basketorder`：一次请求发多腿订单

端点：`POST /api/v1/basketorder`

适用场景：组合调仓、配对交易（多一腿空一腿）、多合约同时建仓。

### 请求示例

```json
{
  "apikey": "<your_app_apikey>",
  "strategy": "Rebalance",
  "orders": [
    { "symbol": "BHEL", "exchange": "NSE", "action": "BUY", "quantity": "1", "pricetype": "MARKET", "product": "MIS" },
    { "symbol": "ZOMATO", "exchange": "NSE", "action": "SELL", "quantity": "1", "pricetype": "MARKET", "product": "MIS" },
    { "symbol": "RELIANCE", "exchange": "NSE", "action": "BUY", "quantity": "1", "pricetype": "LIMIT", "price": "1180", "product": "MIS" }
  ]
}
```

外层只需 `apikey`、`strategy`、`orders` 数组（`orders` 里每条腿独立带 `symbol`/`exchange`/`action`/`quantity`/`pricetype`/`product`/`price`/`trigger_price`，单腿默认 `pricetype=MARKET`、`product=MIS`）。

### 返回与执行顺序（关键）

```json
{
  "status": "success",
  "results": [
    { "symbol": "BHEL", "status": "success", "orderid": "250408000999544" },
    { "symbol": "ZOMATO", "status": "error", "message": "Insufficient margin" },
    { "symbol": "RELIANCE", "status": "success", "orderid": "250408000997546" }
  ]
}
```

- **外层 `status: "success"` 只要有一条腿成功就是 `success`**！所有腿失败才是外层失败。所以必须逐条检查 `results` 数组里每个元素的 `status`，绝不能只看外层。
- **执行顺序与并发**：
  - **`BUY` 腿先于 `SELL` 腿处理**（如果你在平台已卖出保证金释放前买入，可能遇到短暂保证金不足，设计调仓篮子时要考虑这一点）。
  - 实盘按 **每批 10 条并发、批次间停 1 秒** 执行；Analyzer 模式预取行情后按顺序送模拟链路。
- **部分成功不会自动回滚**：失败的其他腿不会自动撤销已经成功的腿；各腿相互独立。
- **失败处理铁律**：若某条腿报告「发出后连接断开、订单可能已下」，先在券商订单簿核对这一条腿再决定是否补腿；**整批重发会把已经成功的腿再下一遍**。

## 三、拆单 `splitorder`：大单拆小减少冲击或避开冻结量限制

端点：`POST /api/v1/splitorder`

适用场景：大单低于交易所「单笔冻结数量（freeze quantity）」上限、拆小降低市场冲击、简易 TWAP 分批。

### 请求示例

```json
{
  "apikey": "<your_app_apikey>",
  "strategy": "Python",
  "symbol": "YESBANK",
  "exchange": "NSE",
  "action": "SELL",
  "quantity": "105",
  "splitsize": "20",
  "pricetype": "MARKET",
  "product": "MIS"
}
```

- `quantity`：总数量（正数；非加密必须为整数）；`splitsize`：每张子单大小（**必须是正整数**）。
- `pricetype`（默认 `MARKET`）、`product`（默认 `MIS`）、`price`、`trigger_price` 为可选项；**所有子单共用同一价格类型和价格**。
- `splitsize` 大于 `quantity` 时，直接只发一张单子。
- 余数放在最后一笔：`quantity=105, splitsize=20` → 5 笔 20 + 最后 1 笔 5，共 6 笔。
- **单次拆单请求最多拆出 100 笔子单**（超过会报参数错误，不能拿拆单绕过券商限频或监管上限）。

### 返回结构与风控

返回形如：

```json
{
  "status": "success",
  "split_size": 20,
  "total_quantity": 105,
  "results": [
    { "order_num": 1, "orderid": "250408001021467", "quantity": 20, "status": "success" },
    { "order_num": 6, "orderid": "250408001021472", "quantity": 5, "status": "success" }
  ]
}
```

- 与篮子单同理：**HTTP 请求本身成功或外层 `success` 不代表每个子单都成功**，必须遍历 `results` 逐项核对 `order_num`、`orderid`、`status`、`message`。
- 实盘子单**顺序发送**，发送间隔由 `.env` 的 `ORDER_RATE_LIMIT` 推导；Analyzer 模式预取一次行情走模拟路径（所以模拟拆单更快，但别拿模拟的成交速度去推算实盘冲击）。
- 子单出现「可能已下单但连接中断」时，**只针对那一笔子单核对补发，绝不把整批 `splitorder` 重新发一遍**。
- 冻结数量（freeze quantity）会调整，平台从 `data/qtyfreeze.csv` 读取，不要硬编码旧教程里的固定数值。

## 四、`semi_auto` 审批与这三种单的关系

在 `semi_auto` 模式下，`placesmartorder`、`basketorder`、`splitorder` 属于可排入 Action Center 人工审批的下单类型；审批通过批量执行后会保留各子订单 ID（详见 `action-center-and-security.md`）。AI Agent 或程序在重试多腿请求前，先确认是不是已有 `pending_order_id` 在等人批准，重复提交会让待审批队列出现重复单。
