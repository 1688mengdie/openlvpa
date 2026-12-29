# CN GM (Goldminer) 使用说明

1. 先启动掘金量化终端 `goldminer3.exe` 并登录，确认本地终端服务 `gmterm-serv` 已监听（默认 `127.0.0.1:7001`，可用环境变量 `GM_SERV_ADDR` 指定）。
2. 「API Key」填掘金量化终端的 40 位 GM Token（不是掘金登录密码）。
3. 「API Secret」仅查行情时填 `market-only`（必填项不能留空）；需要资金/交易时填掘金资金账号 `account_id`。
