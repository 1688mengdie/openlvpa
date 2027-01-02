# CNGM 掘金券商插件

1. 登录无需在卡片中填写 API Key：直接点击原生 `Login with CNGM 掘金`，插件通过 `_credentials()` 自动读取本机掘金终端 `gmterm-serv`（`127.0.0.1:7001`，或 `GM_SERV_ADDR`）的本地 token（`gm_session.local_token()`）。也可在 Broker Configuration 可选保存一个 40 位 GM Token 作为 API Key 优先使用。
2. API Secret 字段可选填掘金资金账号 `account_id`：留空时行情与持仓量查询正常可用；调用原生下单接口时要求已配置 `account_id`，未配置会返回明确错误而不会向空账户发单。
3. 历史与实时持仓量 `oi` 来自掘金终端真实返回；终端未返回该字段时为 `null`，不补 0。
