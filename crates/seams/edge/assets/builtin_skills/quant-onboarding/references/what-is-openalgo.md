# OpenAlgo 是什么：平台定位与能力地图

> - 来源：`docs/userguide/01-what-is-openalgo/README.md`（另参考官方在线首页 `https://docs.openalgo.in/.md`）
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/01-what-is-openalgo/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。OpenLVPA 为社区汉化整合包，非上游官方出品。

## 一句话定位

OpenAlgo 是一个开源、自托管的交易与量化中间层平台：它把不同券商、数据源的接口统一封装为同一套 REST API（`/api/v1/*`）、WebSocket 行情流与本地 Web 界面，让用户用 Python、OpenScript、图表终端、TradingView/Webhook 或 AI Agent 编写和运行策略，而不必为每家券商重写一套对接代码。

## 上游核心能力

1. **统一券商接口**：所有券商都走同一组下单、改单、撤单、查询接口。换券商通常只需要重新登录对应插件，策略代码里的接口路径与字段基本不变（具体交易品种规则仍受券商与交易所约束）。
2. **多语言与多入口策略**：
   - Python 策略托管：放在指定目录，由平台统一启动、停止、看日志、配定时调度。
   - OpenScript：平台自带的脚本语言，支持 Study（画图研究）与 Strategy（可回测、可部署运行）两种形态。
   - Webhook / REST：外部系统（如 TradingView 警报、自建程序、Excel 插件）通过 HTTP 调用 `/api/v1/*`。
3. **行情与图表**：内置图表终端（`/charts`），支持多周期 K 线、技术指标、自定义 JS 指标、期权链与持仓量（OI）相关展示。
4. **Analyzer 模拟模式**：同一套 API 在 Analyzer 开启时走本地模拟撮合账本，不触碰真实券商资金，便于验证策略逻辑与练习下单。
5. **Action Center（操作中心）与风控**：API Key 可分为自动执行（`auto`）与人工审批（`semi_auto`）等模式；敏感操作可要求人工确认。
6. **MCP 工具集**：平台自带 `app/mcp/mcpserver.py` MCP 服务器，把行情、账户、下单、研究等能力以 MCP 工具暴露给支持 MCP 的 AI 客户端（如 OpenBitFun / NSH）。

## OpenLVPA 整合包与上游的关系

- **主体与基线**：OpenLVPA 以 OpenBitFun（NSH 2.0.0 内核，MIT 许可）为宿主，以 OpenAlgo（AGPL-3.0-only）提供量化交易后端与原生界面。
- **MiniApp 形态**：OpenAlgo 在 OpenLVPA 中作为 OpenBitFun 的完整内置 MiniApp 释放到用户配置目录 `data/miniapps/openalgo/`，与 OpenLVPA 源码解耦、可热更新；后端由 MiniApp 自己启动，NSH 2.0.0 前端负责界面启停。
- **双端与多语**：支持桌面 WebView 与 NSH 远控（手机 App / 浏览器打开同一 MiniApp）；中文简体/繁体与英文切换沿用宿主与内置 MiniApp 的原生多语机制。
- **数据源增强**：在上游券商框架之外，整合包收入了 `cngm`（掘金）、`cntqsdk`（天勤）、`cnhistory`、`cnquotes` 以及加密源 `binance`/`okx`/`bybit` 等插件，全部沿用原生 `/api/v1/*` 与原生登录/插件机制，没有私有 HTTP 服务或旁路路由。
- **内置指标与 AI 军团**：内置四象 `sixiang.js` 与乾坤 `qiankun.js` 自定义指标，并提供预置 OpenAlgo MCP 配置与量化交易 Agent 骨架。单级别策略只做量价时空分析，跨级别收敛与交易决策由多 Agent 会话军团沿会话链路汇总，并需用户确认后下单。

## 新手最常见的三个预期校准

- 平台本身不是券商：行情和下单能否成功，取决于你已登录的券商/数据源会话、市场是否开市、合约代码是否正确。
- AI 不会自动保证盈利：MCP 给 Agent 的是查数据与按权限下单的工具，分析结论和信号仅供参考，实盘必须由用户把关。
- 模拟不等于实盘：Analyzer 能验证逻辑和流程，但真实滑点、涨跌停、流动性与拒单风险只有实盘环境才完整体现。
