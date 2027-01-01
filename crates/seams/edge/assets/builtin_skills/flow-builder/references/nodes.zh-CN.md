<!-- 来源：翻译/整理自 OpenAlgo .claude/skills/flow-builder 及相关参考文档；Copyright OpenAlgo contributors；Translated by OpenLVPA contributors；License: AGPL-3.0-only（上游 https://github.com/marketcalls/openalgo；完整对应源码 https://github.com/1688mengdie/openlvpa） -->
# Flow 节点完整参考（63 个节点类型）

整理自 OpenAlgo `services/flow_workflow_validator.py` 与 `services/flow_executor_service.py` 的上游节点表。

- **Required（始终必填）**：严格校验在导入与激活时无条件要求的 `data` 字段。
- **Also read（执行器也读取）**：除必填项外，执行器实际查看的其它 `data` 键。这就是该节点响应的全部键集合——**写这里和 Required 之外的键会被静默忽略**。
- 所有字段都放在节点的 `data` 对象内（`{"id": ..., "type": ..., "position": {"x":..., "y":...}, "data": {...}}`）。

## 一、全部 63 个节点一览

| type（节点类型） | kind（类别） | 必填 data 键 | 执行器也读取的 data 键 |
|:--|:--|:--|:--|
| `andGate` | gate | 无 | `inputCount` |
| `barOffset` | action | `symbol`, `exchange` | `interval`, `offsetBars`, `outputVariable`, `source` |
| `basketOrder` | order | `orders` | `basketName`, `outputVariable`, `price`, `priceType`, `product`, `triggerPrice` |
| `calendar` | action | 无 | `date`, `outputVariable` |
| `cancelAllOrders` | action | 无 | `outputVariable` |
| `cancelOrder` | order | `orderId` | 无 |
| `closePositions` | order | 无 | `exchange`, `outputVariable`, `product`, `strategyTag`, `symbol` |
| `delay` | action | 无 | `delayMs`, `delayUnit`, `delayValue` |
| `discordAlert` | action | `message` | 无 |
| `expiry` | action | `symbol`, `exchange` | `instrumenttype`（注意全小写）, `outputVariable` |
| `fundCheck` | condition | 无（见条件必填） | `minAvailable`, `operator`, `threshold` |
| `funds` | action | 无 | `outputVariable` |
| `getDepth` | action | `symbol`, `exchange` | `outputVariable` |
| `getOrderStatus` | action | `orderId` | `outputVariable` |
| `getQuote` | action | `symbol`, `exchange` | `outputVariable` |
| `group` | action | 无 | 无 |
| `history` | action | `symbol`, `exchange`, `interval` | `days`, `endDate`, `outputVariable`, `startDate` |
| `holdings` | action | 无 | `outputVariable` |
| `holidays` | action | 无 | `outputVariable`, `year` |
| `httpRequest` | action | `url` | `body`, `headers`, `method`, `outputVariable`, `timeout` |
| `indicator` | action | `indicatorName` | `exchange`, `interval`, `lookbackBars`, `offsetBars`, `outputVariable`, `params`, `source`, `sourceField`, `sourceSeries`, `symbol`, `tailBars` |
| `intervals` | action | 无 | `outputVariable` |
| `log` | action | 无 | `level`, `message` |
| `margin` | action | 无 | `action`, `exchange`, `outputVariable`, `price`, `priceType`, `pricetype`, `product`, `quantity`, `symbol`, `triggerPrice`, `trigger_price` |
| `mathExpression` | action | `expression` | `outputVariable` |
| `modifyOrder` | order | `orderId` | `action`, `exchange`, `newPrice`, `newQuantity`, `newTriggerPrice`, `outputVariable`, `price`, `priceType`, `pricetype`, `product`, `quantity`, `symbol`, `triggerPrice` |
| `multiQuotes` | action | `symbols` | `exchange`, `outputVariable` |
| `notGate` | gate | 无 | `inputCount` |
| `openPosition` | action | `symbol`, `exchange` | `outputVariable`, `product` |
| `optionChain` | action | `underlying` | `exchange`, `expiryDate`, `outputVariable`, `strikeCount` |
| `optionSymbol` | action | `underlying`, `optionType` | `exchange`, `expiryDate`, `offset`, `outputVariable` |
| `optionsMultiOrder` | order | `underlying`, `quantity` | `action`, `exchange`, `expiryDate`, `expiryType`, `legs`, `orderLegs`, `outputVariable`, `price`, `priceType`, `product`, `strangleWidth`, `strategy`, `strategyTag`, `strategyType`, `triggerPrice` |
| `optionsOrder` | order | `underlying`, `action`, `quantity` | `exchange`, `expiryDate`, `expiryType`, `offset`, `optionType`, `outputVariable`, `price`, `priceType`, `product`, `splitSize`, `strategyTag`, `triggerPrice` |
| `orGate` | gate | 无 | `inputCount` |
| `orderBook` | action | 无 | `outputVariable` |
| `orderUpdateTrigger` | trigger | 无（见条件必填） | 无 |
| `placeOrder` | order | `symbol`, `exchange`, `action`, `quantity` | `outputVariable`, `price`, `priceType`, `product`, `strategyTag`, `triggerPrice` |
| `positionBook` | action | 无 | `outputVariable` |
| `positionCheck` | condition | `symbol`, `exchange`, `condition` | `product`, `threshold` |
| `priceAlert` | trigger | `symbol`, `exchange`, `condition` | `outputVariable`, `price`, `priceLower`, `priceUpper`（条件必填还有 `percentage`） |
| `priceCondition` | condition | `symbol`, `exchange`, `operator` | `field`, `threshold`, `value` |
| `priorPeriodOhlc` | action | `symbol`, `exchange` | `outputVariable`, `period`, `source` |
| `slackAlert` | action | `message` | 无 |
| `smartOrder` | order | `symbol`, `exchange`, `action`, `quantity` | `outputVariable`, `positionSize`, `price`, `priceType`, `product`, `strategyTag`, `triggerPrice` |
| `splitOrder` | order | `symbol`, `exchange`, `action`, `quantity`, `splitSize` | `outputVariable`, `price`, `priceType`, `product`, `strategyTag`, `triggerPrice` |
| `start` | trigger | 无（强烈建议显式写 `marketHoursOnly` 等调度键） | 调度键见下方说明 |
| `strategyPnl` | action | 无 | `outputVariable`, `strategy` |
| `subscribeDepth` | action | `symbol`, `exchange` | `outputVariable` |
| `subscribeLtp` | action | `symbol`, `exchange` | `outputVariable` |
| `subscribeQuote` | action | `symbol`, `exchange` | `outputVariable` |
| `symbol` | action | `symbol`, `exchange` | `outputVariable` |
| `syntheticFuture` | action | `underlying` | `exchange`, `expiryDate`, `outputVariable` |
| `telegramAlert` | action | `message` | 无 |
| `timeCondition` | condition | 无 | `conditionType`, `operator`, `targetTime` |
| `timeWindow` | condition | 无 | `endTime`, `invertCondition`, `startTime` |
| `timings` | action | 无 | `date`, `outputVariable` |
| `tradeBook` | action | 无 | `outputVariable` |
| `unsubscribe` | action | 无 | `exchange`, `streamType`, `symbol` |
| `varCondition` | condition | `leftValue`, `operator` | `rightValue` |
| `variable` | action | `variableName` | `jsonPath`, `name`, `operation`, `sourceVariable`, `value` |
| `waitUntil` | action | `targetTime` | 无 |
| `webhookTrigger` | trigger | 无（`label` 可选标签） | 无 |
| `whatsappAlert` | action | `message` | `to` |

补充说明：`start` 触发器除执行器读取的 `interval` 等调度参数外，上游调度层还读取 `marketHoursOnly`、`marketHoursStart`、`marketHoursEnd`、`marketHoursExchange`；为确保非交易时段不误跑，显式写全这几个键。`webhookTrigger` 的 webhook 路径 token 与 secret 在 `/flow` 界面导入后由后端/界面分配与展示，不在节点 `data` 里硬编 secret。

## 二、常用枚举取值（匹配不区分大小写）

`"buy"` 与 `"BUY"` 等价；订单节点的 `symbol` 自动转大写。

| 字段 | 合法取值 |
|:--|:--|
| `action` | `BUY`、`SELL` |
| `exchange`（上游 Flow 校验表） | `BCD`, `BFO`, `BSE`, `BSE_INDEX`, `CDS`, `CRYPTO`, `GLOBAL_INDEX`, `MCX`, `MCX_INDEX`, `NCDEX`, `NCO`, `NFO`, `NSE`, `NSE_INDEX`（国内期货交易所代码能否过 Flow 校验请先在 `/flow` 实测核对，见 SKILL.md 提醒） |
| `product` | `CNC`（现货/交付）、`MIS`（日内）、`NRML`（普通/期货隔夜） |
| `priceType`（部分节点同时认 `pricetype`） | `LIMIT`、`MARKET`、`SL`、`SL-M` |
| `optionType` | `CE`（看涨 Call）、`PE`（看跌 Put） |
| `expiryType` | `current_week`、`next_week`、`current_month`、`next_month`，或 `DDMMMYY` 格式日期（如 `28OCT25`） |
| 腿内 `strikeMode` | `OFFSET`（按平值偏移档位数）、`STRIKE`（指定行权价） |
| `offset` | `ATM`、`ITM1`～`ITM50`、`OTM1`～`OTM50` |

## 三、`optionsMultiOrder` 的腿（`legs`）字段

`legs` 数组中每一项会被读取的键：
`action`、`expiry`、`expiryType`、`offset`、`optionType`、`price`、`priceType`、`pricetype`、`product`、`quantity`、`splitSize`、`splitsize`、`strike`、`strikeMode`、`triggerPrice`、`trigger_price`。

- 腿内的 `expiry` 和 `expiryType` 会**覆盖节点级的到期日设置**。
- 使用 `strikeMode: "OFFSET"` 时偏移档位写 `offset`（如 `"OTM2"`），不要写成 `strikeOffset`（后者被静默忽略）。

## 四、条件必填规则（代码里的规则，不只是表格）

- `fundCheck`：至少提供 `minAvailable` 或 `threshold` 之一。
- `priceAlert`：
  - `condition` 为 `greater_than`、`less_than`、`crossing`、`crossing_up`、`crossing_down` 时必须提供 `price`。
  - `condition` 为 `entering_channel`、`inside_channel`、`exiting_channel`、`outside_channel` 时必须同时提供 `priceLower` 和 `priceUpper`。
  - `condition` 为 `moving_up_percent`、`moving_down_percent` 时必须提供 `percentage`。
- `indicator`：除非设置了 `sourceSeries`，否则必须提供 `symbol` 和 `exchange`。
- `optionSymbol`、`optionChain`：除非 `underlying` 本身已指明到期日或是 `{{引用}}`，否则必须提供 `expiryDate`。
- `syntheticFuture`：必须提供 `expiryDate`。
- `variable`：`operation` 为 `get` 或 `stringify` 时须给 `sourceVariable`；为 `add`、`subtract`、`multiply`、`divide` 或 `parse_json` 时须给 `value`。
- `orderUpdateTrigger`：必须给 `orderId`（**字面量，不能是 `{{引用}}`**）或 `symbol`。
- `optionsMultiOrder`：当 `strategy` 为 `custom` 时必须有非空 `legs`。**显式写出 `strategy`**（导入器缺省按 `straddle` 读，执行器缺省按 `custom` 读）。

## 五、五种 Kind（类别）的行为契约

- **trigger（触发器）**：`orderUpdateTrigger`、`priceAlert`、`start`、`webhookTrigger`。一个工作流**有且仅有一个** trigger，它是唯一执行入口。其中 `priceAlert` 也像条件一样分出 TRUE/FALSE 分支。
- **condition（条件）**：`fundCheck`、`positionCheck`、`priceCondition`、`timeCondition`、`timeWindow`、`varCondition`。分出 TRUE 与 FALSE 两条分支；离开它的边把 `sourceHandle` 设为 `"true"` 或 `"false"`（`"yes"`/`"no"` 也行）。**不写 `sourceHandle` 的出边无论结果真假都会执行**。注意读取失败（接口异常）是节点报错，不走 FALSE 分支。每个条件在一次运行中只评估一次。
- **gate（门控）**：`andGate`、`orGate`、`notGate`。等待所有已连接输入并凑满 `inputCount` 后才触发一次，然后像条件一样分 TRUE/FALSE 分支。连入 `andGate`/`orGate` 的边可用 `targetHandle: "input-0"`、`"input-1"` 等指定输入槽位（编号小于 `inputCount`）。
- **order（订单）**：会触达券商/模拟撮合引擎的节点（`placeOrder`、`smartOrder`、`splitOrder`、`basketOrder`、`optionsOrder`、`optionsMultiOrder`、`modifyOrder`、`cancelOrder`、`cancelAllOrders`、`closePositions`）。
  - 在**订单定义字段**（`action`, `exchange`, `expiryDate`, `legs`, `newPrice`, `newQuantity`, `newTriggerPrice`, `optionType`, `orderId`, `orders`, `positionSize`, `price`, `priceType`, `pricetype`, `product`, `quantity`, `splitSize`, `strike`, `symbol`, `triggerPrice`, `underlying`）上出现解析不了的 `{{引用}}` 时，该节点直接失败，绝不退化为默认值。
  - `strategyTag` 与 `outputVariable` 等标签字段不做这个未解析检查。
  - 安全平仓提示：`smartOrder` 同样是 smart order 语义——空仓时发 `action: "SELL"` 且 `quantity` 非零会开出空头。平仓优先用 `closePositions` 节点或 `close` 类安全路径，不要拿非零 `quantity` 的反向 `smartOrder` 当平仓。
- **action（动作）**：其余所有数据获取、变量/数学计算、日志、外部告警、延时等待与订阅退订节点。

## 六、没有独立执行器方法的节点

`group`：由图遍历与内联逻辑处理，不对应单独的 `execute_<type>` 方法，只作分组容器用途。
