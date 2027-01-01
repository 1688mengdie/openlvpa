# OpenLVPA 文档导航

[简体中文](INDEX.md) · 项目主页见 [README](../README.md)

OpenLVPA 是**多 Agent 协同量化交易开源软件汉化整合包（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包）**，属社区/第三方维护的开源软件汉化整合发行，不是 OpenBitFun 或 OpenAlgo 上游官方发行版，与上游作者无隶属、赞助或背书关系。OpenLVPA `0.0.1` 是整合包自身的发行版本号，底座为 OpenBitFun（NSH 2.0.0 内核基线）与 OpenAlgo；原生能力来自两套上游，本整合包的贡献为汉化与多语词表扩展、OpenAlgo 原生内置 MiniApp 整合与桥接、国内期货/加密数据源适配及多 Agent 量化会话链路整合。完整边界见 [DISCLAIMER.md](../DISCLAIMER.md) 与文末许可文件。

本索引是 OpenLVPA 汉化整合包文档的唯一导航中心：先按主题分组找到对应文档，再进入正文查阅操作步骤与契约说明。文中所有界面入口、端口、目录、工具数与接口路径均以合成后成品源码为准。

## 入门与安装

| 文档 | 一句话说明 |
|:--|:--|
| [README.md](../README.md) | 项目首页（中文）：整合包定位、双源互补主线、快速开始与发行信息 |
| [README.en.md](../README.en.md) | 英文项目首页：面向英文用户的整合包介绍与快速上手 |
| [INSTALL.md](../INSTALL.md) | 安装与部署专篇：安装包安装、目录约定、首次启动与升级要点 |
| [getting-started/installation.md](getting-started/installation.md) | 系统要求、下载与 SHA256 核验、SmartScreen 说明、安装启动与首启界面导览 |
| [getting-started/first-run-and-apikey.md](getting-started/first-run-and-apikey.md) | 打开 OpenAlgo MiniApp、`/setup` 建管理员、`/apikey` 生成密钥与三语切换 |
| [getting-started/brokers-and-data.md](getting-started/brokers-and-data.md) | 掘金、天勤、国内公共源、加密源与上游继承券商的选择、登录和合约搜索 |
| [getting-started/indicators-and-charts.md](getting-started/indicators-and-charts.md) | 图表终端 `/charts`、K 线周期、内置指标与四象/乾坤指标加载 |
| [getting-started/paper-trading-and-analyzer.md](getting-started/paper-trading-and-analyzer.md) | Analyzer 模拟模式开启、下首笔模拟单、查委托成交持仓与风控纪律 |

## AGENT 与多 Agent 军团

| 文档 | 一句话说明 |
|:--|:--|
| [agent/model-and-modes.md](agent/model-and-modes.md) | NSH 模型供应商与模型池配置、Standard/Ultimate/Minimal/Creative 会话模式边界 |
| [agent/openalgo-mcp.md](agent/openalgo-mcp.md) | OpenAlgo stdio MCP 配置 JSON、`openalgo-runtime.json` 端口读取、只读与工具集筛选、51/37 工具口径 |
| [agent/agent-roles-and-prompts.md](agent/agent-roles-and-prompts.md) | 自定义 Agent frontmatter、`agents/` 目录优先级、5 个自动释放的内置角色与参考模板 |
| [agent/openalgo-native-conversion.md](agent/openalgo-native-conversion.md) | OpenAlgo 技能/51 个 MCP 工具/未覆盖工具/提示词到 NSH 原生机制的转换映射表，内置 MCP 预置契约与 24 篇中文新手资料索引 |
| [agent/multi-agent-trading-workflow.md](agent/multi-agent-trading-workflow.md) | 单级别量价时空分析到跨级别收敛、风控复核与人工呈报的端到端会话流程 |
| [crates/seams/edge/assets/agents/](../crates/seams/edge/assets/agents/) | 5 个内置量化军团角色 `.md` 唯一来源目录（自动释放到用户级 `agents/`） |

本地中文新手入门资料库：随内置技能 `quant-onboarding` 释放到 `%APPDATA%\openbitfun\skills\.system\quant-onboarding\references\`（24 篇中文教程 + `index.json`，离线可读），也可在 NSH「关于」弹窗点击「本地量化新手资料（打开目录）」（`about.quantGuideLocal`，经 `openLocalGuideFolder` 调 `get_skill_configs` 定位 `quant-onboarding` 技能目录后，用原生命令 `reveal_in_explorer` 打开其 `references` 目录）、「OpenAlgo 官方文档」（`about.openalgoDocs`，经原生 `openUrl` 打开 `https://docs.openalgo.in`）与「OpenVarsity 官方教程」（`about.openalgoLearn`，经原生 `openUrl` 打开 `https://www.openalgo.in/learn`）三个按钮进入；逐篇清单与许可说明见 [agent/openalgo-native-conversion.md](agent/openalgo-native-conversion.md) 第 5.4 节。

## 策略与指标

| 文档 | 一句话说明 |
|:--|:--|
| [strategy/python-strategies.md](strategy/python-strategies.md) | `/python` Python 策略目录、`strategy_configs.json` 契约、进程隔离与 IST 调度时区 |
| [strategy/openscript.md](strategy/openscript.md) | OpenScript Study/Strategy 编辑编译、`Add to chart`/`Run on chart` 与 `deploy`/`start` 边界及沙箱权限 |
| [strategy/custom-indicators.md](strategy/custom-indicators.md) | `strategies/indicators/` 自定义 JS 指标契约、`null` 缺口语义与非沙箱权限风险 |
| [strategy/sixiang-qiankun.md](strategy/sixiang-qiankun.md) | 四象八象限与乾坤八色 K 线量价背离逻辑、固定参数与缺 `oi`/`delta` 不补零语义 |

## 远控、多语与运维

| 文档 | 一句话说明 |
|:--|:--|
| [remote-i18n-ops/remote-access.md](remote-i18n-ops/remote-access.md) | 桌面 WebView 与手机/浏览器远控共用 `srcdoc`/`window.app` 桥原理、连接方法、外链与远控下单纪律 |
| [remote-i18n-ops/i18n.md](remote-i18n-ops/i18n.md) | 原生 `zh-CN`/`zh-TW`/`en-US` 多语切换机制与只扩 `locales.json` 词表的规范方法 |
| [remote-i18n-ops/directories-and-backup.md](remote-i18n-ops/directories-and-backup.md) | 用户配置目录契约、`.env` 与 `openalgo.db` 密钥绑定、重释放保留清单与备份/升级/重置边界 |
| [remote-i18n-ops/troubleshooting-and-faq.md](remote-i18n-ops/troubleshooting-and-faq.md) | 覆盖 MCP、MiniApp 释放、后端日志、券商会话、OI/delta、超时、进程、IST 时区与远控的故障排查 FAQ |
| [reference/openalgo-broker-contracts-and-session-chain.md](reference/openalgo-broker-contracts-and-session-chain.md) | 券商插件契约、登录与外部 OAuth 会话链、MCP stdio 契约、i18n 机制与种子转换审计表源码级参考 |

## 发行与合规

| 文档 | 一句话说明 |
|:--|:--|
| [releasing/verify-downloads.zh-CN.md](releasing/verify-downloads.zh-CN.md) | 安装包 `SHA256SUMS` PowerShell 核验步骤、未签名 SmartScreen 处理与防伪提示 |
| [releasing/verify-downloads.md](releasing/verify-downloads.md) | 英文版下载核验指南（SHA256SUMS 与 Authenticode/SmartScreen 说明） |
| [releasing/releasing.md](releasing/releasing.md) | 首版 `0.0.1` 版本契约、发布前检查、隔离环境全链路验收与 L0 发布命令模板 |
| [CONTRIBUTING.md](../CONTRIBUTING.md) / [CONTRIBUTING_CN.md](../CONTRIBUTING_CN.md) | 中英文贡献指南：种子与吸收树边界、分支提交规范与文档事实核对要求 |
| [SECURITY.md](../SECURITY.md) / [SECURITY_CN.md](../SECURITY_CN.md) | 中英文安全政策：私密漏洞报告渠道与 API Key、`.env`、数据库保密要求 |
| [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) | 开源社区行为准则 |
| [DISCLAIMER.md](../DISCLAIMER.md) | 免责声明与风险揭示（中文正文附英文要点）：非投资建议、衍生品杠杆风险与实盘责任 |
| [CHANGELOG.md](../CHANGELOG.md) | 首版发行记录与后续滚动变更规范 |
| [LICENSE](../LICENSE) / [LICENSE-MIT](../LICENSE-MIT) / [LICENSE-AGPL-3.0](../LICENSE-AGPL-3.0) | 主体 MIT 与 OpenAlgo 部分 AGPL-3.0-only 许可全文 |
| [NOTICE](../NOTICE) | 第三方与上游 OpenBitFun（MIT）、OpenAlgo（AGPL-3.0-only）版权与许可声明 |

## 合规入口提示

本整合包主体及原创整合代码按 MIT 许可，OpenBitFun 上游及其衍生部分遵循其原 MIT 许可，OpenAlgo 后端及其衍生/组合部分沿用 `AGPL-3.0-only`（上游 `https://github.com/marketcalls/openalgo`）。OpenAlgo MiniApp 界面右下角常驻「完整源码 (AGPL-3.0)」链接指向 `https://github.com/1688mengdie/openlvpa`，与 [DISCLAIMER.md](../DISCLAIMER.md) 共同构成使用与风险边界说明。
