# Analyzer 模拟模式：安全练单、参数边界与手续费核算

> - 来源：`docs/userguide/15-analyzer-mode/README.md` 与 `docs/api/analyzer-services/analyzertoggle.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/15-analyzer-mode/README.md`、`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/api/analyzer-services/analyzertoggle.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 1. Analyzer 是什么、不是什么

Analyzer 模式把支持的交易与账户操作从「发往真实券商」切换到 OpenAlgo 内置的**本地模拟撮合沙箱**：

- 模拟订单、成交、持仓、持有资产、资金与配置全部保存在独立的 **`db/sandbox.db`**（在 MiniApp 内即 `<MiniApp根>\app\db\sandbox.db` 体系）中，与实盘账本完全分开。
- **行情价格仍来自当前活跃券商/数据源的数据服务**：所以你需要先登录一个能供行情的数据源（例如 `cnhistory`、`cnquotes` 或天勤/掘金会话），Analyzer 才有实时价格用来撮合。**Analyzer 不是离线回放器，也不是多因子历史回测引擎**，它是一个带实时行情喂价的「执行沙箱」。
- **模拟撮合只是近似**：本地撮合引擎不模拟真实排队位置、市场冲击、部分成交的复杂微结构、券商风控系统（RMS）拒单或网络故障；市价单按当前价附近成交，限价/止损单可能挂 pending。实盘结果可能与 Analyzer 不同。

## 2. 开启与检查状态

### 方法一：界面顶栏开关（最推荐）

在 OpenBitFun 打开 OpenAlgo MiniApp，点顶栏模式控件切到 **Analyze**，核对 **Analyze** 徽标亮起。这是整个单用户实例的全局开关，所有浏览器、脚本、API Key 共享同一个模式状态（**不是每个 API Key 独立一个模式**）。

### 方法二：REST API

- 切换：`POST /api/v1/analyzer/toggle`（或文档列出的 `/api/v1/analyzer`）
- 查询状态：`AnalyzerStatus` 对应的状态接口（`/api/v1/analyzer` 相关状态路由，返回 `analyze_mode`）。

开启请求：

```json
{
  "apikey": "<your_app_apikey>",
  "mode": true
}
```

成功返回示例：

```json
{
  "status": "success",
  "data": {
    "analyze_mode": true,
    "message": "Analyzer mode switched to analyze",
    "mode": "analyze",
    "total_logs": 2
  }
}
```

- `mode: true` 开模拟；`mode: false` 切回真实券商链路（`mode` 返回 `"live"`，`message` 提示 switched to live）。
- 开启后，模拟链路返回的 API 响应会带 `"mode": "analyze"` 字段，模拟订单号格式也与券商真实单号不同，方便你核对脚本到底走在哪条路上。

### Semi-Auto 模式下的 403 拒绝（新手常踩）

当账户订单模式为 **`semi_auto`** 时，调用 `/api/v1/analyzer/toggle` 会被拒绝，返回 **HTTP 403**，报错信息为：

> Analyzer mode cannot be switched through the API while Semi-Auto mode is on. Switch it yourself from the top bar in OpenAlgo.

原因：上游按 SEBI 研究分析师合规规则设计，切模拟/实盘属于客户本人的决定，必须在已登录 UI 顶栏手动操作，不能由 API/脚本代切。

另外，如果服务端**读取订单模式失败**（数据库异常等），切换 Analyzer 的请求会被以 **503** 拒绝（而不是冒险按 `auto` 放行）——稍后重试或到界面手动切。

## 3. `/sandbox` 默认配置（理解参数，不要当成券商承诺）

打开 `/sandbox` 页面可查看和修改沙箱参数。新建数据库的默认值：

| 配置项 | 默认值 |
|---|---|
| 起始资金（Starting capital） | INR 10,000,000（₹ 1 千万） |
| 自动重置资金 | 从不（关闭） |
| 开启自动重置时的时间 | 00:00 IST |
| 挂单状态检查间隔 | 5 秒 |
| 浮动盈亏（MTM）更新间隔 | 5 秒 |
| NSE/BSE/NFO/BFO 日内（MIS）强制平仓 | 15:15 IST |
| CDS/BCD 日内强平 | 16:45 IST |
| MCX 日内强平 | 23:30 IST |
| NCDEX 日内强平 | 17:00 IST |
| 现货日内杠杆 | 5x |
| 现货 CNC 杠杆 | 1x |
| 期货杠杆 | 10x |
| 期权买方 / 卖方杠杆 | 1x / 1x |

> 注意：以上是上游内置默认沙箱参数（含 IST 印度时间与印度交易所代码），**不是任何券商的真实承诺**。在 OpenLVPA 交易国内期货或加密品种时，不要默认按 10x 杠杆或 15:15 IST 去推算真实保证金占用；真实下单规则以你所用券商/交易柜台在 Live 模式下的规则为准。模拟挂单靠定时轮询检查（默认 5 秒），不是纳秒级撮合。

## 4. 支持的行为清单

- 普通单、智能单、篮子单、拆单、期权单与多腿期权服务在实现了 Analyzer 分支的路径上都会走沙箱。
- 市价单可按当前价完成；限价（LIMIT）、止损限价（SL）、止损市价（SL-M）会在满足触发/价格条件前保持 Pending。
- 撮合引擎优先使用 WebSocket 实时行情，必要时回退到轮询行情。
- 持仓簿、资金、订单簿、成交簿、查单、改单、撤单、平仓与盈亏服务在有 Analyzer 分支时都读写模拟状态。
- **GTT 在 Analyzer 下可用**：挂、改、撤、GTT 订单簿都由沙箱处理，触发条件按实时最新价（LTP）判断，触发后下一张模拟单；订单簿页 GTT 标签把活跃触发排在前面，再列已触发和已取消历史。

## 5. 手续费与盈亏核算（三个实用页面）

模拟成交也会扣除模拟券商佣金和法定费用（从可用余额扣除），让模拟结果更接近实盘成本：

- **P&L 显示口径**：界面显示的盈亏（P&L）是**扣费前盈亏**，旁边并列显示已发生费用。
- **佣金规则**：每个交易分段（segment）有两个参数——每笔成交定额佣金 + 成交金额百分比佣金；**两者同时设置时取较低者收取**；把某一项设为 0 就不收那一项。

| 分段 | 默认佣金（上游默认，单位 INR） |
|---|---|
| Equity delivery（现货交割） | 每笔 20 或成交额的 2.5%，取低 |
| Equity intraday（现货日内） | 每笔 20 或成交额的 0.1%，取低 |
| Futures（股指/货币/商品期货） | 每笔 20 或成交额的 0.03%，取低 |
| Options（期权） | 每笔 20 |
| Crypto（加密） | 默认不扣，直到你自己填入佣金参数 |

> 做国内期货或加密模拟复盘时，建议按你真实券商/交易所费率去 `/sandbox/commissions` 改成分段合适的费率，否则默认印度费率和 INR 记账口径会让手续费失真。

三个页面分工：

| 页面 | 用途 |
|---|---|
| `/sandbox/commissions` | 按分段设置佣金、开关各类费用，查看累计交易成本（Transaction Costs）并导出 CSV |
| `/sandbox/calculator` | 下单前先算一买一卖要付多少佣金与法定费用、**保本需要多少个最小跳动（points to breakeven）** 和净盈亏 |
| `/sandbox/mypnl` | 今日与历史累计费用、按天/按笔的费用列与盈亏并列查看 |

## 6. 推荐的新手安全演练七步

1. 确认 Analyzer 状态为 `analyze_mode: true`（API 或顶栏徽标）。
2. 下一笔小额/最小单位市价单，核对订单簿（Order Book）、成交簿（Trade Book）、持仓（Positions）与资金（Funds）四处变化一致。
3. 挂一笔远离现价的限价单或止损单，验证它处于 Pending，练习改单（modify）和撤单（cancel）。
4. 把你策略实际会用到的智能单、篮子单、拆单各跑一遍，观察部分成交或待触发的行为。
5. 到 `/sandbox` 和 `/sandbox/commissions` 核对你的强平设置与手续费参数，别拿默认时间硬套。
6. 复盘模拟盈亏时同时看费用与 `/sandbox/mypnl`。
7. 准备切 Live 前：**先把策略和 Python 托管进程全部停掉** → 在顶栏手动关闭 Analyze → 再次确认顶栏徽标 → 先用最小手数试一单，并盯着券商终端核对。
