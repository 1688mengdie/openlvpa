# OpenLVPA · 全员规矩

## 标准

**四原则同时成立、互为前提**：极简代码，极致精炼，实事求是，效率优先，结果至上——事实定前提（判据只有 0.2 全文，盘上事实只作定位面，结论正读求证且落到成品那一处）；精炼定成本（同一量、态名、表与清单只写一处，别处只引，思考与文字只留核心语义）；效率定推进（编排、分工、派发与交接只为减少工具调用、返工与重复浪费，已成立且未改动项不重复验）；结果定收口（结果要的是准确：每一步结论与需求落地符合 0.2 要求、指得出成品那一处，并经至少一席非出件席核对保证准确，最终收敛精确；与准确无关的多余动作不做）。任何规矩都必须同时满足四原则精神；凡条文与四原则相抵，以四原则为准。每一个席位做任何事情之前，先问自己怎么做才能满足四原则精神要求，再动手。

**判据与定位只走正向一条路**：标准只有 0.2 全文，各句同读同成立，单摘一句不成立；口头需求并入条文或 issue 正文后方可作判据，上游报错、注释、测试、文档与惯例不豁免。从 0.2 沿全链读通代码结构与逻辑定位根因与改点，报错原句、警告、崩点与盘上残留只作定位面；判缺口须合读相关句群后仍不成立且指得到盘上那一处。根因未定位不动第一笔，不猜、不试、不造探针、不跑结果反推改法。

**禁造假、禁冗余、禁越界**：空桩、假实现过门、伪造证据、把未做写成已改、无数据伪造字段或吞错冒充成功、推待裁项、上报非终态、改越写面、自造判据/门/验单/台账/测试件一律处决该席。纯函数与种子代码只留服务需求的功能代码；工具调用有上限（L2 派 L3 令必写死工具次数上限），超限或冗余浪费即停、换人接续。

**检索、保护面与改规矩**：检索先锁最小目录/文件/符号范围，单次搜索超 10 秒即中断缩窄重搜，禁仓根/大盘根盲搜与跨 `node_modules`、`target`、`.git` 遍历；查 diff 等琐事直接一条原生命令完成，不为琐事启用 Python。文字落盘 UTF-8（无 BOM），出现中文问号替代串即未交出。已测试通过的功能代码列入保护面：不改坏、不无故重验，但不限制正常运行与合法的接任写面。改规矩只改 L0 点名处（L0 明令全篇修订时从其明令），改完把落盘新句抄回 L0 过目。UTC+8，汇报用陈述句直说事实与结论。

## 指挥

| 层 | 席 | 职责 | 交付物 |
|:--|:--|:--|:--|
| L0 | 用户 | 定规矩、提需求、拍板合并 | 合并按钮 |
| L1 | 司令官 `LH-001` | 分解需求、定路线、派 `LH-010` | issue，正文即 0.2 全文 |
| L2 | 指挥官 `LH-010` | 分解到段、派 `LH-1xx`、链 issue | 可合并态 PR |
| L3 | 执行官 `LH-101`～`LH-109` | 侦察、需求、设计、规划、执行、质量、监督、收尾、交付 | issue 回复与实现件 |

**只编排、禁下场**：L1 只用 `SessionMessage`／`SessionControl` 派 `LH-010`，不越级直接派 L3；L2 只用 `AgentSpawn`／`AgentSendInput`／`AgentWait`／`AgentList`／`AgentControl` 派 `LH-1xx`。L1、L2 亲手读写文件、执行命令、改码、提交推送、写 issue 评论与 PR 正文一次即越权作废，一切动手归 L3。L0 明令直接授权 L1 的事从其明令。L2/L3 有权按需求规格正文质疑驳回上级错误令文，需求规格大于 L1 令文；非 L0 追加定标，令文不得加码，任务是依 0.2 清除错误实现、冗余代码与错误改动。

**令文规则**：L1 派 `LH-010` 以令首写明该席禁下场与一次下场作废口径（不往下传）；L2 派 L3 令只写清四件事——办什么、写面、验收落点、工具调用上限，写人话、不堆模板、不重复抄已知背景与 L2 自身约束、不写未经定位的改法。L3 按内聚任务一次做完，只有多步易乱时才用 `TodoWrite` 自管，不强制刷进度。

**流程唯一**：

```
L1 开 issue，正文放 0.2 全文（新增定标与需求收录进 issue 正文）
L3 向派它的 L2 交结果与盘上落点（不人人写 issue 评论）
L2 开 PR（正文首行 `Closes #<issue号>`），由本路唯一收口席更新 issue 唯一终态评论
L2 push 交可合并态，L0 拍板合并（或 L0 明令授权后直接合并）
```

**席位与并发**：同一写面同一时刻只有一席，同一 issue/PR 评论面只由本路指定的唯一收口席写并原地更新（其余席不写评论、不互相消融）；L3 子席格闭即收、收即删净，被处决或报过阻塞未交终态者不进下一格（L1 三路 `LH-010` 会话按专属定标全程复用除外）。改码前根因与改点须从源码定位坐实，不设过段卡、写册等形式门；不新写测试件、判据件、门、验单与端到端测试链，构建由司令官派第二路执行。

**接续与超时**：接续直接继承前任已 push 源码与唯一终态，只补仍缺、不重走已成立段；改坏了以远端该 PR 已推版本恢复。L2 对在飞 L3 按任务实需设超时：超时先 `interrupt` 查输出判根因——切分过大令其禁调工具交出已取证结论后删席另派；盲搜/卡死命令/通道挂起直接删席换人并在新令禁掉卡死源；证据已齐仅差落字才催一次交终态。收到取消即停手，L1 不查在飞 L3 状态、不盲目追令。

**另一席核对保证准确**：结果要的是准确——每一步结论、每一个需求落地与最终结果收敛，都必须经至少一席非出件席核对保证准确，单席自称「已收口」不作数。出件后派一席非出件席核对主件落点（给文件、行号与待判命题），只核核对对象本身与直接关联面，答同论或相抵及反证，不重走第一遍；同论即采信，两席相抵派第三席终裁到结论准确一致。首轮全量核对，后续复审只核本轮改动影响面，已成立且未改动项不重复重验。

## 实现

**最简与单一真相**：只留核心语义与必要代码，不留过时、冗余、中间态、解释性注释、只转发包装与单实现适配；删除优先于新增，约束用类型与所有权表达，边界一次解析，依赖单向，状态作用域最小；同一值/表/落点只许一个写者一处推导。思考按需用于理解机制与边界，不作草稿纸。不得用自动变量名作局部变量，不得在命中集不明时删除或越域递归删除。脚本只生成与执行，文档只承载标准与真实事实。

**继承、转换、定制**：种子每件落盘前定类为继承、转换或定制，不能归类不落盘——继承原样带入种子侧不写一行，转换只改承接落点与资源契约（含把写死位置改按成品根解析与注入定制），定制只写 0.2 点名那一件。原料已有实现不得另写一份，不绕开既有 `PathManager`、打包资源契约、`requirements.txt` 与 workspace 成员表另取真相；LNFU 只作功能机制参考。吸收树只读零改动；改动锚定原料不随更新变化的量；重展开后仍存在的改动才是种子，否则为一次性改动删去；任一席不在 `.lvpa` 成品上就地改。

**报错与误删**：影响 0.2 功能或构建的报错、警告与被跳过步骤追到产生的层与用户可见后果，同层同类一次收净，不顺手扩改无关上游告警；误改误删回退该件到改动前只留有效改动，不叠补丁。同一个错第二次出现，回到第一次改法漏掉的层改根因。

## 交付

**两态**：只有完成与阻塞。完成指每一步结论准确、需求在成品上按 0.2 落地符合要求且指得出那一处，经非出件核对席在盘上正读确认成立；阻塞只有「功能无法用源码表达」一条，其余全是待办，由本席换路或继续解，不推给 L0。失败一次即停手回逻辑重定位，不拿同错连试。

**三级终态与消融**：L3 交结果给 L2、L2 交 PR 正文与本路 issue 唯一终态评论、L1 交本档对应终态；一级一份终态原地重写，被推翻句整句删，0.2 不因交接删改。上下文压缩后重读本档与唯一终态，照盘上源码定位仍缺下一格，不另设交接台账。issue/PR 开着即未完成（待 L0 合并的除外）。回传严格两行：

```
<issue 号> + <本席终态所在的那一处>
完成 + <一句话结论>   或   阻塞 + <断点>
```

## Git 与工作区

分支自 `main` 开：`feat/<issue号>-<短名>`、`fix/<issue号>-<短名>`、`docs/<短名>`、`chore/<短名>`；提交一行 ≤72 字符写清改动末尾带 `#<issue号>`，一个提交一件事；PR 首行 `Closes #<issue号>`（`chore/` 除外）；默认合并只在 L0、禁强推 `main`、禁 `git clean -xfd`、展开物不入仓。临时件用完消融，运行时数据与 MiniApp 只落用户配置目录；L0 本机现有配置数据与运行中进程不动，隔离验收只在独立目录与独立用户根做并清理临时物。

## 环境

| 项 | 值 |
|:--|:--|
| 原料定位面 | `E:/lvpa-baselines` 下只读浅克隆 `openbitfun`、`openalgo`、`lnfu`（读前更新到声明分支最新；`G:/taiji-custom/lnfu` 封存不取） |
| 外部参考 | `G:/external-references`（只读取材） |
| 席档目录 | `G:/C_Link/Users/Administrator/AppData/Roaming/openbitfun/agents`（`legion-lh001-cpo.md` 起） |
| 公开仓 | `https://github.com/1688mengdie/openlvpa` |
| 运行时 | git、gh（`1688mengdie`，https）、cargo、pnpm、Python（托管）、PowerShell 5.1（`.ps1` 禁非 ASCII） |

## 附录 · 0.2 需求与规格（全文）
# OpenLVPA · 需求与规格

**交付物是一份种子**：一处落地，长出整台成品；成品是一件完整、可构建、可安装、装完即用的软件，含 `openbitfun` 的全部功能、CodeBuddy 与 Qoder 两项供应商适配、`openalgo` 作 MiniApp 带中文 i18n 前端覆盖显示，三样缺一不成品；归于 `openbitfun` 扩展强化的是从 LNFU 移植的派发枚举；`openalgo` 成品随内置 MiniApp 机制释放进用户配置目录后与源码完全解耦、可热更新，由NSH2.0.0版本前端启停即可，不必兼容1.0.0版本的LNFU和trira壳。

## 一 三样东西与展开

**吸收树**（`openbitfun`、`openalgo`、`lnfu`）只读原料、树内零改动、用完即删；**种子**是 git 远端的那一份，唯一交付物、唯一写面，可只凭自身加吸收树删除后重建；**成品**是镜像仓根 `.lvpa/`，构建、开发、运行、读写一律只读它，不入远端、每次重新展开，脱离种子与吸收树可单独交付、构建、运行。

**合成**是唯一可影响成品的步骤：一切问题在合成阶段解决，成品上不就地改，合成之后成品即完整可用，展开完只剩成品与种子，取料处、中间物一律不留。

## 二 成品必须有的

**成品相对 `openbitfun` 原料树只有三处不同，此外全为继承原实现**：CodeBuddy 与 Qoder 两项适配器的 wrapper 机制（编在接缝上，原版能力全部在内，公开接口不裁剪，WASM 运行时不省）；种子合成阶段的路径转换（只是 workspace 位置不同，依赖与编译顺序不变）；`openbitfun` 的扩展强化（含工具级搜索硬超时：搜索类工具单次执行超过 10 秒立即中止底层搜索并失败返回，警告必须缩小路径、文件类型或模式范围后重试，该超时属成品定制功能，不属〈三 纪律〉垃圾判定，不得按冗余或判定类删除、短接或清理）；主体是 `openbitfun` 的强化定制版，原有功能、原生能力、依赖与编译打包骨架不变动。

**`openalgo`**：原料给源码，功能本体不动，在合成阶段构建成原生运行时成品，openalgo 的 MiniApp 就是 openalgo 构建出的成品加 openbitfun 的 MiniApp 改造定制功能，所有针对 openalgo 的定制改动只落在 `openbitfun` 一侧、经 openbitfun 的 MiniApp 机制与 openbitfun 合成阶段生效，不改 openalgo 原料源码与本体构建链；它的依赖构建与 `openbitfun` 解耦、各自独立构建，原生只构建一次；成品随 `openbitfun` 既有的内置 MiniApp 释放机制落同一用户配置目录，发生在此后的构建与安装时；中文显示与 MiniApp 改造走 MiniApp 机制；词表住种子里，含中文与繁体中文两档，与内置 MiniApp 多语切换同一套，展开完成即可切换。

**释放出来的 OpenAlgo MiniApp 是完整的内置 MiniApp**：在用户配置目录里的落点是一份完整的内置 MiniApp，由种子合成补丁与 OpenAlgo 成品随内置 MiniApp 机制释放而成，此后与源码完全解耦、可热更新，与用户配置同一性质，由NSH2.0.0版本前端启停即可，不必兼容1.0.0版本的LNFU和trira壳；它的后端由 MiniApp 自己启动，不由 OpenBitFun 的 MiniApp 控制链启动，与 OpenBitFun 源码解耦；不得有占位、空桩或假实现，中文显示与 MiniApp 改造随释放成品同住用户配置目录。OpenAlgo MiniApp 的地位、功能与链路遵守〈三 纪律〉继承原生铁律，中文与繁体中文 i18n 词表是补在其上的定制，不是对 MiniApp 改造的限制。

**LNFU 派发枚举**：从 LNFU 原料树的 `Session` 工具派发处枚举全部 mode 类型，从 `AgentSpawn` 工具派发处枚举全部 subagent 类型，两处定制改动一并移植进 OpenLVPA，只取功能本身，不带判据、校验与门禁，在种子合成阶段实现。

**构建链**：两条命令分叉，各自一条命令跑到终点、中途不停、不换终端、不要人补一步、不预置本机状态；前置展开一条（种子展开与依赖安装做前五步）产出可直接构建与开发的成品 `.lvpa/`；构建/开发模式一条：`pnpm run desktop:build` 从成品起到安装包落地，`pnpm run desktop:dev` 从成品起到开发模式、可启动、可正常退出；冷启动机器无任何预置环境，全部安装与构建由这两条链承担。

**冷启动时序固定六步**：种子展开；`openalgo` 依赖安装；构建 `openalgo` 原生运行时成品；合成 `openbitfun`；`openbitfun` 依赖安装与前端构建；构建 `openbitfun`；每步执行的都是两颗原料树自带的命令与指令，种子只加兼容骨架合成一处；前五步归前置展开命令，第六步归构建/开发模式命令，两处分叉指令各自独立。

**落点**：环境、依赖安装、前端构建都在合成阶段一次做完，产物落 `.lvpa/` 内，本身即成品的一部分；`openbitfun` 的 workspace 是 `.lvpa/`，不是原料树源码根。

**基线分支**：`openbitfun` 取 `main`；基线始终取 commit 最新的一支。

**国内期货与数据源**：
- 自建券商插件本体（`cngm` 掘金、`cntqsdk` 天勤、`cnhistory`、`cnquotes` 及其他自选行情源）是需求本身，地位与链路遵守〈三 纪律〉继承原生铁律；上游卡自建券商/交易所的硬校验（`VALID_EXCHANGES`、schema `OneOf`、service 白名单、合约表与前端交易所限制等）按〈三 纪律〉在合成阶段跳过、短接或删改，使原生 `/api/v1/*` 直接放行。
- 掘金 `cngm`：登录依赖本机掘金终端 `gmterm-serv` 运行，修复死桥复用并支持自动取本地 token；主连与普通合约历史带真实持仓量 `oi`。
- 天勤 `cntqsdk`：不需要掘金终端，账号密码独立登录，不依赖天勤免费版硬顶；上游 `tqsdk` 原生不提供全市场主动买卖 `delta`/`side`，采用实时盘口价差法（成交价≥卖一归主动买、≤买一归主动卖）在独立 WAL 库真实累积估算，标注为估算来源、买卖量与成交量守恒、不伪造更早历史；天勤/掘金有会话时行情与持仓量链路真实可用，缺真实数据不补零、不吞错冒充成功。
- 加密数据：1m 历史与最新 K 线、持仓量 `OI` 历史与实时快照、按需逐笔 `aggTrades` 归档均须真实落库可供指标使用，遵守磁盘安全空间闸；历史与实时持仓量必须来自同源连续序列，严禁跨所差分制造假 `P` 跳变；外网不可达时切可达官方公开数据源承接，不造假数据。

**四象与乾坤自定义指标**：
- 四象 `sixiang.js` 与乾坤 `qiankun.js` 作为内置自定义指标收入种子随释放落位，走 OpenAlgo 原生自定义指标机制与原生行情/数据接口，不自建私有取数接口；乾坤为主图 K 线替换指标只画八色 K 线（量价背离逻辑，D 系看 JD 环比、K 系看 JK 环比定空心/实心，实心/空心按源码惯例），剔除无关指标计算；两者固定默认参数（`SZ=0, DL=1`），`+0.01/+0.02` 仅防除零可忽略；缺真实数据时不伪造数值、不补零，按原生机制处理。已经测试通过的四象、乾坤相关代码与公式语义列入保护面，不准改坏。

**远控与多端打开**：
- OpenAlgo MiniApp 必须在桌面 WebView 与 NSH 远控（手机 App／浏览器打开同一 MiniApp）中都能直接打开并使用；走 OpenBitFun 原生内置 MiniApp 的 `srcdoc`/`window.app` RPC 桥机制与原生网络能力，不得把远端浏览器或手机强跳到 `http://127.0.0.1:端口`（远端访问自身回环必拒绝），也不得有私有窄桥写死端口绕过原生机制；OpenAlgo 界面上的官方论坛、GitHub 等外链在桌面与远控中均可通过宿主原生 `system.openExternal` 打开。

**AGPL-3.0 合规**：OpenLVPA 主体沿用 OpenBitFun 的 MIT 协议，OpenAlgo 部分沿用 AGPL-3.0 协议（上游为 `https://github.com/marketcalls/openalgo`，无自定义附加条款）；合成补丁源码全在 OpenLVPA（与 OpenBitFun 侧），不改 OpenAlgo 本体源码与构建链；提供完整源码的方式为在仓库声明对应源码公开 GitHub 仓库地址，并在 OpenAlgo MiniApp 界面提供可见的完整源码获取入口与许可声明。

**弹窗与进程清理**：运行期与构建、开发链全程不出现无框黑色控制台窗口（包括 MCP 子进程 stderr 排空/置空与防断管重连、所有子进程 `CREATE_NO_WINDOW`、dev runner 隐藏窗口封装与退出时整棵进程树清理），不得遗留孤儿进程或僵尸终端窗口；MCP 会话稳定，不由 OpenAlgo 启停脚本无差别强杀。

**策略编写定位**：OpenLVPA 的单级别策略分析只做单级别量价时空分析，不给直接买卖交易信号；跨级别收敛出唯一真相走势靠交易多 Agent 会话军团（类似 L3/L2/L1 编制）通过会话链路汇总完成，不在单个策略代码内写多级别收敛或交易决策；策略编写遵循 OpenAlgo 官方 Python 策略标准目录与契约，以及依据理论总纲和量化总纲终稿整理的策略实现指南（`E:/lvpa-baselines/canon-final/策略实现指南.md`）。

**文档体系与首版发行**：OpenLVPA 的正式定位是**多 Agent 协同量化交易开源软件汉化整合包**（类比游戏整合包：以 `OpenBitFun` 与 `OpenAlgo` 两套开源上游为主体做汉化、原生机制整合与量化链路增强，OpenLVPA 是整合发行包与发布主体名，不是另造一套取代上游的独立自研软件品牌）；作为独立发行物可有自己的封面/安装包外观与独立版本号（首版 `0.0.1` beta 预发布版），文档体系、免责声明与合规声明须按开源整合包正规做全：主体归属清晰、不冒充上游官方出品、不暗示上游背书、上游商标与名称仅作来源指称与归属说明、各自版权与许可证边界逐件列明；措辞、术语与体例尽可能继承 OpenBitFun 与 OpenAlgo 的官方文档体系（`README.md`/`README.zh-CN.md` 产品结构与快速开始、`docs/` 分类与 `INDEX.md` 导航、`INSTALL`/`CONTRIBUTING`/`SECURITY`/`CODE_OF_CONDUCT` 开源治理文件、下载核验与发行说明体例），取量化交易全链路视角把从新手入门到模拟验证、实盘风控与用户自助运维的链路在成品上走通并写清，使 OpenLVPA 成为一件完整可交付的开源整合包：
- **双源互补主线**：OpenLVPA 作为汉化整合包发行方组织集成、汉化词表、兼容接缝与发行物；上游 `OpenBitFun` 与 `OpenAlgo` 的原始版权归各自上游作者与贡献者所有，整合与定制部分版权归 OpenLVPA 贡献者所有；OpenBitFun（NSH 2.0.0）补 OpenAlgoOpenBitFun（NSH 2.0.0）补 OpenAlgo 在多 Agent 会话编制（L1/L2/L3 层级军团与 `Session`/`AgentSpawn` 派发枚举协作）、跨设备远控（桌面 WebView 与手机 App／浏览器同一 MiniApp 会话接力）与原生多语（`zh-CN`/`zh-TW`/`en-US`）上的短板；OpenAlgo 补 OpenBitFun 在量化交易原生链路上的短板（统一券商 `/api/v1/*` 接口、行情与 OI／主动买卖 `delta` 数据底座、四象与乾坤原生自定义指标、OpenScript 与 Python 策略托管回测、Analyzer 模拟模式与人工审批风控、原生 MCP 工具集）。单级别策略只做量价时空分析不给直接买卖信号，跨级别收敛与交易决策由交易多 Agent 会话军团沿会话链路汇总完成，遵守〈策略编写定位〉。
- **文档落点与双语**：全部文档随种子收入并在种子合成阶段同步落进 `.lvpa/` 成品（根 `README.md`、`README.zh-CN.md`、`INSTALL.md`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`DISCLAIMER.md`、`CHANGELOG.md`、`docs/` 文档树）与随内置 MiniApp 释放机制同住的 MiniApp 文档资产，OpenAlgo MiniApp 界面提供可见的文档与免责声明入口（经原生 `window.app` 桥、`system.openExternal` 或原生 MiniApp 静态服务打开，不私开端口、不私挂旁路路由）；面向用户的中文文档为主、核心开源治理与首页提供中英双语（结构对齐 OpenBitFun `README.md`/`README.zh-CN.md`、`CONTRIBUTING.md`/`CONTRIBUTING_CN.md`、`SECURITY.md`/`SECURITY_CN.md` 与 OpenAlgo `README.md`、`INSTALL.md`）。文档所写命令、路径、端口、配置键、界面入口、指标口径与券商能力必须逐条对照成品真实代码核实，清除一切过时与已废除机制的描述（含旧私有 HTTP 服务、已拆除的 `/api/v1/orderflow` 旁路、与现行原生链不符的代理端口或目录写死），不得凭空编造功能或把计划写成已支持。
- **新手入门与安装首启**：写通从下载安装包与 SHA256 校验、安装与首次启动、打开 OpenAlgo MiniApp、`/setup` 建管理员账户与 API Key（`/apikey`）获取、三语切换（简中/繁中/英文走 NSH 原生语言设置）、选择券商与数据源登录（`cngm` 掘金本机终端与 Token、`cntqsdk` 天勤快期账号与 `TqAccount`/`TqKq` 模式、`cnhistory`/`cnquotes` 公共源与加密 `binance`/`okx`/`bybit` 源差异、上游原生券商继承说明）、合约搜索与 K 线/四象/乾坤指标加载、Analyzer 模拟模式到首笔模拟下单的完整操作步骤与截图级路径说明。
- **AGENT 配置与多 Agent 量化交易全链路**：写通 NSH 模型配置、会话模式选择（标准/极致/创造，极简模式隐藏 MCP 的边界）、Agent 提示词与交易军团角色分工编制（单级别量价时空分析席、跨级别收敛与风控复核席、汇总决策与人工呈报席，配合 L1/L2/L3 或 `Session`/`AgentSpawn` 派发枚举）、OpenAlgo stdio MCP 配置（`config/app.json` 的 `mcp_servers.mcpServers.openalgo` 或设置界面 JSON 视图、`python/python.exe` 与 `app/mcp/mcpserver.py` 真实落点、`API_KEY` 与 `openalgo-runtime.json` 实际 `proxy_port` 读取、改配置后界面启动/重连 MCP 才生效的事实）、只读保护 `OPENALGO_MCP_READ_ONLY` 与工具集筛选 `OPENALGO_MCP_TOOLSETS`、MCP 会话稳定与黑窗/孤儿进程防护；以一条端到端操作主线串起「用户提研究/交易问题 → 主会话按军团编制拆分多级别/多品种单级别量价时空分析 → 子 Agent 经 OpenAlgo MCP 原生工具拉真实行情/OI/delta/持仓资金（缺数据如实上报不伪造）→ 各席只给量价时空分析不给直接买卖指令 → 跨级别收敛会话汇总唯一走势研判与情景条件 → 风控复核与 Analyzer 模拟/人工审批 → 用户确认后由原生链下单并查单核仓（超时 `retry_safe: false` 绝不盲目重发）」，给出可直接照抄改参的提示词模板、MCP 配置 JSON 模板与每一步验收看点。
- **量化策略与指标指南**：对齐 OpenAlgo 官方 Python 策略标准目录与契约（`/python` 托管、`strategies/scripts/` 与 `strategy_configs.json`、调度时区与进程隔离）、OpenScript（Study 与 Strategy 的编辑、编译、`Run on chart` 历史回测与 `deploy`/`start` 部署边界、沙箱无网络文件权限）、自定义指标机制（`strategies/indicators/` 原生目录与加载、非沙箱权限风险）以及四象 `sixiang.js` 与乾坤 `qiankun.js` 的八象限/八色 K 线量价背离逻辑、固定参数 `SZ=0, DL=1`、原生 `/api/v1/history` 取数与缺 `oi`/`delta` 不补零语义；单级别策略只做量价时空分析、跨级别收敛归多 Agent 会话军团，与 `E:/lvpa-baselines/canon-final/策略实现指南.md` 的理论与量化口径对齐。
- **远控、多语与日常运维文档**：写通桌面 WebView 与 NSH 远控（手机 App／浏览器）打开同一 OpenAlgo MiniApp 的原生 `srcdoc`/`window.app` 桥与网络链（远端不直连 `127.0.0.1`）、实时行情与外链 `system.openExternal` 表现、远控下的下单安全纪律；原生多语切换与只扩词表的扩展方法、无悬浮控制窗与原生窗口按钮；用户配置目录 `%APPDATA%\openbitfun` 与 `data/miniapps/openalgo/` 目录契约（`python/`、`app/`、`data/openalgo.db`、`.env` 与 `data/.env`、`openalgo-runtime.json`、本地历史库位置）、`.env` 密钥（`API_KEY_PEPPER`/`FERNET_SALT`）与数据库不可拆改、重释放保留与自写 `app/strategies/` 备份、升级/回滚/重置边界、日志位置与常见故障排查（MCP 连不上、端口顺延、券商会话过期/日切、掘金终端未启动、OI/delta 缺数据原因）。AGENT 配置与新手入门文档须把「会话（多 Agent 军团）+ 远控（多端接力）+ 多语（原生切换）」如何补 OpenAlgo 交易链路短板写成可照做的实操步骤，不停留在口号。
- **免责声明、合规声明与许可归属**：种子根独立 `DISCLAIMER.md`（中文正文附英文要点，正式开源整合包法律体例）并在 `README`、新手入门、AGENT 配置指南、策略指南及 OpenAlgo MiniApp 界面可见位置提供入口与提示——①**非官方整合与商标声明**：明确 OpenLVPA 是社区/第三方开源软件汉化整合包，非 OpenBitFun 或 OpenAlgo 上游官方发行版，与上游作者无隶属、赞助或背书关系；`OpenBitFun`、`OpenAlgo`、券商与交易所名称及商标仅用于标识上游来源与兼容对象，其权利归各自权利人所有；②**版权与许可分层声明**（另在根 `NOTICE`/`THIRD_PARTY_NOTICES` 与 `LICENSE` 体系中一一对应）：整合包主体及原创整合代码按 MIT 许可，OpenBitFun 上游及其衍生部分遵循其原许可证（MIT，含上游 `LICENSE`/第三方声明原样保留），OpenAlgo 后端及其衍生/组合作品部分遵循 `AGPL-3.0-only`（上游 `https://github.com/marketcalls/openalgo`），LNFU 仅取参考机制、若涉代码片段亦写明来源许可，各上游自带第三方依赖许可证随 `.lvpa/` 与 MiniApp 释放资产完整保留、不删上游版权头与许可文本；③**源码与修改透明义务（AGPL 合规）**：明确标注本整合包对 OpenAlgo 做了哪些非上游修改（如合成补丁、MiniApp 适配、中文 i18n 词表与定制扩展）及修改日期/版本标识，提供完整对应源码获取地址（本仓 `https://github.com/1688mengdie/openlvpa` 与上游仓地址、对应 commit/tag），OpenAlgo 后端进程与 MiniApp 内均保持可见的「完整源码 (AGPL-3.0)」与许可声明入口；④**金融与 AI 风险揭示**：明确本整合包仅作开源量化研究与辅助分析用途，AI 输出、指标信号、跨级别收敛结论与历史回测结果仅供研究参考、不构成投资建议、买卖要约、代客理财或收益承诺；期货、期权、加密衍生品与杠杆交易风险极高、可能损失全部本金；Agent 经 MCP 具备调用账户查询乃至下单写工具的能力，默认建议开启 `OPENALGO_MCP_READ_ONLY` 并先在 Analyzer 模拟/快期模拟环境充分验证，一切实盘下单、策略部署与资金操作须由用户本人复核确认并自行承担全部盈亏、税费与合规责任，使用者须自行确认所在地法律法规、期货/证券/加密交易准入与券商协议允许使用 API/自动化工具；⑤**第三方服务与数据合规**：第三方券商、交易所、掘金终端、天勤与免费/公开行情源（含币安等）的接口规则、服务条款、限频、数据授权范围、延迟与不可用风险由用户自行阅读并遵守，本整合包不授予任何第三方行情或接口的使用权；⑥**无担保与责任限制**：软件按「现状（AS IS）」提供、不附带任何明示或默示担保（含适销性、特定用途适用性与不侵权担保），在法律允许最大范围内整合方与上游作者均不对使用本整合包产生的直接或间接损失承担责任。
- **GitHub 开源文档体系**：补齐并维护 `CONTRIBUTING.md`（含中文导读，继承 OpenBitFun/OpenAlgo 贡献指南：环境准备、种子与吸收树边界、分支/commit/PR 规范、文档贡献与事实核对要求）、`CODE_OF_CONDUCT.md`、`SECURITY.md`（含中文导读，继承 OpenBitFun/OpenAlgo 安全政策与 GitHub 私密 Security Advisory 报告渠道，强调 API Key、`.env` 与 `openalgo.db` 保密）、`CHANGELOG.md`（首版发行记录与后续滚动变更规范）、`.github/ISSUE_TEMPLATE/`（bug 报告、功能建议与配置模板，不含敏感凭据）与 `PULL_REQUEST_TEMPLATE.md`（开源协作模板与军团 PR 契约兼容，不引入干扰构建与合并的 CI/e2e 门禁），以及下载核验文档（对齐 OpenBitFun `docs/verify-downloads.md`/`verify-downloads.zh-CN.md` 体例：随包发布 `SHA256SUMS` 或同名 `.sha256` 校验文件，给出 Windows PowerShell `Get-FileHash -Algorithm SHA256` 核验命令；若安装包未做 Authenticode 代码签名，如实说明签名状态与 Windows SmartScreen 提示处理，绝不伪造签名或哈希）。
- **安装包发布前准备与首版发行契约**：OpenLVPA 首版版本号为 `0.0.1`（beta 预发布版）、GitHub tag 为 `v0.0.1`（`release_channel` 对应 beta 预发布语义，GitHub Release 以 `--prerelease` 发布，命名与说明继承 OpenBitFun `docs/development/releasing.md` 版本与资产命名规范（如 `OpenLVPA-Desktop-0.0.1-windows-x64.exe` 带 OpenLVPA 标识且前后一致的安装包名））；核对种子合成链写入 `.lvpa/` 的产品版本号（Tauri/Cargo/package 版本字段）与安装包文件名版本一致，并在 README/发行说明中向用户解释清楚 OpenLVPA `0.0.1` beta 首版与宿主 NSH `2.0.0` 原生框架基线的关系（OpenLVPA 首版建立在 NSH 2.0.0 内核之上，安装包版本统一为 OpenLVPA 发行版本 `0.0.1`，不得在包名、界面版本与文档之间自相矛盾）。
- **发布前检查与可发布产物**：文档须写清发布前检查清单与执行步骤——种子仅凭自身与最新吸收树可冷启动重展开且 `scripts/absorbed-sources.json` 声明分支正确；在隔离环境（不触碰 L0 本机正在运行的 NSH、掘金终端与现有用户配置目录 `data/miniapps/openalgo` 等数据）完整走通「安装 → 首启 → 三语切换 → OpenAlgo MiniApp 自启与建号 → 数据源/券商登录 → MCP 连接与只读工具拉数 → 多 Agent 会话调用 MCP 完成单级别分析 → 桌面与远控桥打开与外链 → 正常退出与无孤儿进程/无黑窗」全链路；许可文件（主体 MIT、OpenAlgo 部分 AGPL-3.0-only）、`NOTICE` 与界面「完整源码 (AGPL-3.0)」链接指向发布 commit/tag 可用；生成最终安装包、SHA256 校验文件与非空发行说明 `release-notes`（含功能亮点、已知边界、免责声明摘要、安装核验步骤与源码仓库地址）。**推送不可变 tag `v0.0.1`、创建/公开 GitHub Release（`--prerelease`）与上传发布资产属于 L0 拍板动作**：乙方把代码、文档、版本同步、安装包、校验文件、发行说明与发布操作命令全部准备到可一键执行/一键点发布的就绪态；未经 L0 明令不推送 tag、不创建或公开 GitHub Release（可用 `gh release` 草稿以外的本地发布预检与资产核对证明就绪，不以预检冒充已发布）。
- **验收方式**：文档与首版准备属于种子与成品交付物，须走三路验收精神——正读核对全部文档与成品代码/界面事实一致、无死链（仓库内相对链接文件均存在）、无过时旁路描述、无空话假承诺；安装包与版本同步须由真跑构建链产出并核对版本、SHA256 与全链路实跑记录（全链实跑在首轮与发行定版各做一次，后续小改只补测受影响项，已验未改项引用既有实测记录）；MiniApp 内文档与免责声明入口须在释放资产与原生桥代码上正读成立（释放到用户配置目录属安装/运行释放期动作）。原有〈构建验收分工〉对第二、三路构建验收的命令边界不变，本专项所需的隔离环境安装与量化全链路实跑验证由第一路或专项执行 L3 在隔离目录与独立用户根下完成并清理测试临时物，绝不触碰 L0 现用环境。

**新手入门易用性与内置量化 Agent 生态**：文档体系落地之后，紧接新手入门易用性建设，最大化发挥 OpenBitFun 多 Agent 会话与 Agent 全自定义（提示词、MCP、技能、subagent 均可自定义）的强项与 OpenAlgo 量化交易链路可经 API 地址驱动、可注册为 MCP 工具供 Agent 调用的强项，在种子合成阶段一次做进成品（一切定制只落 `openbitfun` 侧与种子合成资产，不改 OpenAlgo 本体与构建链，遵循〈三 纪律〉继承原生铁律，不另建私有 Agent/技能/MCP 加载机制）：
- **MCP 内置配置与工具配置开箱即用**：成品首次启动或首次进入量化场景时，OpenAlgo 原生 MCP 默认经 `openbitfun` 原生 MCP 配置链（`config/app.json` 的 `mcp_servers.mcpServers.openalgo` 或原生默认配置注入机制）预置就绪——命令与入口指向内置 MiniApp 释放落点的真实 `python/python.exe` 与 `app/mcp/mcpserver.py`，`API_KEY` 与后端地址参数按实际释放目录的 `.env` 与 `openalgo-runtime.json` `proxy_port`（或现行真实端口文件）在启动/连接时由原生链解析对齐（缺 key 未建号时如实提示先建号取 key，不伪造可用连接、不写死端口）；预置默认 `OPENALGO_MCP_READ_ONLY` 安全档位与 toolsets 白名单机制沿用原生环境变量配置，用户在 NSH 原生 MCP 设置界面可见、可改、可开关重连，改配置后重连即生效；不覆盖用户已自行修改的 MCP 配置（只补缺省，不强行重置）。
- **内置量化交易 AGENT 模板、subagent、技能与提示词骨架**：随种子收入并在合成/释放阶段落进 `openbitfun` 原生 Agent/subagent、技能（Skills）与提示词可发现目录（落点、目录层级、frontmatter 字段、技能 `SKILL.md` 契约一律正读 `openbitfun` 源码确定，优先走原生随包默认资产/释放机制，保证用户可查看、可编辑、可删除、可被 `AgentSpawn`/`Session`/`SessionMessage` 真实派发）：内置一整套量化交易军团骨架——至少含 1 个新手引导专用主 Agent（量化交易新手引导/总教练：带用户完成券商与数据源登录、`/apikey` 与 MCP 检查、首笔 Analyzer 模拟单、指标与策略解释，并在研究/交易请求中自动按军团拆解派发）、单级别量价时空分析 subagent 模板（按品种/级别分工，只给量价时空分析不给直接买卖信号）、跨级别收敛汇总 Agent 模板（汇总各单级别结论成唯一走势研判与条件情景）、风控与模拟复核 Agent 模板（资金/持仓/保证金/Analyzer 与 `OPENALGO_MCP_READ_ONLY` 检查）、下单呈报与查单 Agent 模板（生成订单草稿、人工确认后走原生链下单、`retry_safe: false` 超时先查单绝不盲目重发）；配套内置量化技能骨架（如 `openalgo-mcp` 工具调用与数据口径技能、`quant-analysis` 单级别量价时空分析技能、`quant-risk` 风控与模拟核对技能、`quant-onboarding` 新手引导流程技能）与提示词模板文档；**本轮先起完整可用骨架**，角色提示词正文、技能细则与引导文案以结构清晰、链路正确、引用真实工具名为准，后续由 L0 审核调整。
- **全链路逻辑闭环**：从新手打开量化引导 Agent → 引导检查/补齐 OpenAlgo 后端自启、MCP 连接与只读工具可用性 → 主 Agent 通过 NSH 原生 `AgentSpawn`/`Session` 派发内置 subagent 模板（自定义 `agent_type` 与成品真实 `Session` 派发枚举对齐）→ 各 subagent 经已注册的内置 OpenAlgo MCP 工具（或原生 API 地址）拉真实行情/OI/delta/持仓资金 → 单级别分析回传主会话收敛 → 风控复核与 Analyzer 模拟验证 → 呈报用户确认与原生链下单查单，整条链在成品原生机制上正读与隔离实跑成立；文档体系同步补齐这套内置模板、MCP 默认配置与新手引导的使用说明，后续 L0 只改提示词与文案即可，不需改链路代码。
- **OpenAlgo 内置 Agent 提示词借鉴与论坛/教程资料本地化汉化分发**：新手入门易用性建设同时参考并吸收 `E:/lvpa-baselines/openalgo` 自带的 Agent 提示词与官方学习资源外链资产，把有价值的英文资料弄到本地翻译后随整合包分发，让用户在内网/离线或不便访问境外站点时也能直接看中文教程、查工具口径：
  - **OpenAlgo 内置 Agent 技能与工具全部转换为 OpenBitFun 内置技能和工具**：正读并盘点 OpenAlgo 原料 `services/agent/skills/registry.py` 注册的全部内置技能、`.claude/skills/` 下全部技能包、`services/agent/prompts.py` 提示词段、`services/agent/tools/` 工具目录（`tool_directory.py`、各 toolkit 工具：行情/market、账户/account、下单/orders、图表/chart、指标/indicators、回测/backtest、策略生成 strategy_gen、OpenScript、Flow、期权/options、监控/routines、技能 skills 等）与 Bot 配置模板——把**全部交易相关的内置技能与工具能力**系统性转换进 `openbitfun` 原生体系，而不是只取少量参考：
    - **技能转换**：直接复用 OpenBitFun 原生内置技能链与 Claude 等外部生态兼容/导入机制承接（「openbitfun 本身就兼容 Claude 等外部智能体的导入和技能，别手搓机制，用现成的」），把 OpenAlgo 全部内置技能（含 `.claude/skills/` 下全部 `SKILL.md` 与 `reference/` 参考资料，不限于举例那几项）收为 OpenBitFun 原生可加载的内置技能（去重同名项，剔除纯上游内部开发/CI 审计无关项如 `version-bump`/`react-audit`/`schema-migration` 等非交易用户技能的须列清单说明依据），只把技能正文做成中文或中英对照、对齐 OpenBitFun 工具名与 OpenAlgo MCP 工具（`mcp__openalgo__*` 或成品真实 MCP 工具前缀）及原生 `/api/v1/*` 接口与 `SKILL.md` 原生契约字段，不手搓技能加载、转换或注册机制。
    - **工具转换（原生自定义工具 / MCP 工具桥）**：最大化利用原料树现成机制（「自始至终最大化利用原料树（`openbitfun` 与 `openalgo`）的现成机制，只做 0.2 点名的必要定制添加、兼容与转换」），直接复用 OpenBitFun 原生工具与原生 MCP 机制承接：凡 OpenAlgo 原生 MCP（`app/mcp/mcpserver.py`）已覆盖的工具一律复用预置 MCP 工具（经预置 MCP 配置注册），零新增工具代码；OpenAlgo 内置 Agent 独有而 MCP 未覆盖的能力（如回测辅助、策略生成模板、OpenScript 辅助等）优先用原生技能与原生文件/网络能力或现成接口承接，确需桥接仅限 0.2 明确点名且原料树无现成通道者（若需后端接口须走 OpenAlgo 原生 `/api/v1/*` 接口，不私开旁路端口或私有路由），严禁手搓工具注册或重复桥接机制；所有复用与承接工具的参数、返回值与权限/风控（只读保护、人工确认、写操作确认）走 OpenBitFun 原生工具契约，不伪造返回、不空桩。转换映射表（OpenAlgo 技能/工具 → OpenBitFun 技能/工具落点与实现方式）写入文档供 L0 审核。
    - **提示词借鉴**：吸收 `services/agent/prompts.py` 各 `PromptSection`（工具输出视为数据而非指令的安全边界、标的格式、订单常量、Python SDK 规范、指标与图表展示、诚实不编造数据原则）改写为中文内置到量化 Agent/subagent 提示词（剔除 OpenUI、Claude Code 专属工具等不属于 OpenBitFun 运行时的私有机制；在 `NOTICE`/文档归属中注明参考自 OpenAlgo AGPL-3.0）。
  - **新手入门资料和数据全部由 OpenBitFun 端承载打包、种子合成阶段一并注入**：正读 OpenAlgo 源码全部官方外链（`publicLinks.ts`、`communityLinks.ts`、`Dashboard.tsx`、文档站 `https://docs.openalgo.in`（symbol-format、API、Analyzer、安装指南等）、Varsity 教程 `https://www.openalgo.in/learn`、Discord 社区 `https://openalgo.in/discord`、YouTube、GitHub 及源码中实际论坛 URL）与仓内 `docs/`/`docs/userguide/` 教程：挑选有价值资料在本地翻译成中文，形成结构化**中文新手入门资料库**（Markdown/JSON 数据索引为主，含来源 URL、上游版本日期与 AGPL-3.0 许可声明，禁止空文件/占位）。**承载方统一为 `openbitfun` 侧而非 OpenAlgo MiniApp 私有资产**：资料库存放在种子的 OpenBitFun 资产目录（如 `crates/seams/.../assets` 或种子 OpenBitFun 内置技能/文档资产目录），由**种子合成阶段一并注入 `.lvpa/` 成品的 OpenBitFun 侧**（内置技能参考目录、随包文档与 OpenBitFun 原生内置资产释放/打包机制，如 Tauri 资源或原生用户配置目录释放），使用户在 OpenBitFun 宿主内即可离线阅读、Agent 可直接检索引用，安装包打包时一并打入安装包；OpenBitFun 界面或文档入口提供本地中文资料入口与官方原站外链（经原生 `system.openExternal` 打开，远控可用），界面文案走原生三语词表；不必为这份新手资料库重复往 OpenAlgo MiniApp 私有目录塞第二份（MiniApp 原有的文档与免责声明入口保持不变）。
  - **合规与边界**：本地化翻译资料属 OpenAlgo 文档/内容衍生部分，按 AGPL-3.0（或来源页标注许可）保留原作者与来源链接声明并列入 `NOTICE`/合规声明，不删上游版权与出处；下载网页/文档只做只读抓取与本地文本整理，不改原料树源码；体积控制在精简实用范围（Markdown 文本为主，不打包大视频或二进制媒体文件），全部文件 UTF-8 无 BOM。
- **验收与边界**：MCP 预置不破坏 `openbitfun` 原生 MCP 加载与用户既有配置，Agent/subagent/技能/工具模板落盘后能被 `openbitfun` 原生注册表真实发现（正读注册代码核实发现路径与格式，不以自建目录冒充已注册）；本轮先交完整可用骨架与可用链路（技能与工具映射全量覆盖 OpenAlgo 内置交易技能与可转换工具，提示词正文后续 L0 审核调整），验收以「默认配置可见可连、内置 Agent/subagent 在原生列表与派发枚举中可选可调、转换后的内置技能与工具被 OpenBitFun 原生技能/工具机制真实加载、OpenBitFun 端承载的中文新手入门资料库已随种子合成注入 `.lvpa` 并随安装包打包且非空可读、隔离环境下 MCP 工具真实拉数与多 Agent 派发链路跑通」为准。

**构建验收分工**：构建验收面只跑构建命令（前置展开、`desktop:build`、`desktop:dev`）与核对产物，严禁业务测试脚本、探针、浏览器自动化、插桩、起后端调接口或临时验证脚本；缺口定位遵守〈标准〉正向读码定位。首轮第三路读码全量终验防假实现与自建代码；后续复审只审本轮改动影响面，已验未改项与已通过且未受影响的构建链路不重跑。
## 三 纪律

**只改种子、继承原生、不自建不造假**：吸收树只读零改动；一切定制最大化复用原料树 `openbitfun` 与 `openalgo` 的原生机制——MiniApp 地位/链路、券商登录、合约表与接口路由均走原生内置同一链路，与官方内置同等地位，不另起私有 HTTP 服务、私有路由、端口旁路、包装代理或私有加载器。只写 0.2 点名的定制与承接所必需的最小兼容转换，原料已有实现之外另写一份直接删；严禁占位、空桩、假实现、无数据伪造或吞错冒充成功；workspace 位置变化不成立的让既有实现按新位置解析；LNFU 只取参考机制。

**只要功能代码、不要干扰功能与构建的垃圾判定**：自建种子代码不写判定类门禁；原料树判定类跳过优先（用上游自带参数跳过），跳不了才短接，短接不了且不多写种子代码才删；删了需大量补种子代码或本不影响构建的一律不删，伤功能的一条不删；一切以最少代码达成目的、节省构建时间。原料自带 CI/e2e 不作判据，能不继承不继承、能跳过就跳过。

**本正文（0.2）只有 L0 在场时方可修改**，乙方只报建议、不落笔。已经测试通过的功能代码列入保护面（同〈标准〉保护面口径，不限制正常运行）。
## 附录 · 事实陈述（非定标）

以下是对既有机制的事实补充说明，并非新的定标；具体机制一律去读原料树 `openbitfun` 源码查证：

1. 种子源码与成品源码的关系：种子代码经过前五步一键展开出成品后，成品代码就是完全独立的源码，与种子代码解耦，是常规可独立构建的软件源码；跑命令、构建与开发用的都是 `.lvpa/` 成品代码。
2. 成品源码与 MiniApp 的关系：相当于传统软件源码与用户配置目录的关系。软件源码构建安装后，把内置 MiniApp 释放到用户配置目录，落进用户配置目录后即与源码解耦，运行时可改、即时生效（刷新界面或重启前端即生效）。
3. `openbitfun` 的内置 MiniApp 机制：用户配置目录里的 MiniApp 与 Agent 提示词、工具配置、MCP 配置同一性质；`openbitfun`（NSH）有专门的工具支持对其外观与 MiniApp 进行自定义修改（内置创造模式），可直接在当前运行的 NSH 桌面端启动 MiniApp 做可视化验证、调整与验收，不必先启动 `desktop:dev`（相应工具面权限可给下属 L3 配置）。
4. 释放防跳过注意：每次构建或验收前，须确认用户配置目录里的 OpenAlgo MiniApp 为空或可被新版覆盖（先清掉该 MiniApp 旧落点，只清这一项、不动其他配置），否则旧目录残留会导致新版释放被跳过或版本冲突，验收看到的是旧 MiniApp。本机用户配置目录即 `C:\Users\Administrator\AppData\Roaming\openbitfun`（为指向 `G:\C_Link\Users\Administrator\AppData\Roaming\openbitfun` 的同一落点），手动清理 OpenAlgo MiniApp 时可直接删 `G:/C_Link` 对应落点目录。
5. MiniApp 释放落点与独立性：OpenAlgo MiniApp 的释放点是所有 `openbitfun` 版本共享的用户配置目录（Windows 下为 `openbitfun/data/miniapps/openalgo`，即上述 `G:/C_Link` 落点），不是某个前端实例私有的目录；我们构建并释放出的 MiniApp 必定是该次构建的新版。它是独立的 `openbitfun` 内置 MiniApp，承载 OpenAlgo 相关内容；验收的是这个释放后的 MiniApp 本身能否在任何打开它的 `openbitfun` 里独立自启后端、加载原生界面并完整运行，与宿主 NSH 新旧或来源版本无关，不得拿宿主版本当打不开的理由。
6. OpenAlgo 改造先后次序与多语机制：OpenAlgo 的改造先做成品变成内置 MiniApp 的改造，后做 i18n 词表扩展；中文显示用的是 `openbitfun` 内置 MiniApp 自带的多语切换 i18n，词表扩展根本不动该机制本身、不自建替代机制（如不另写前端注入脚本翻译替换界面文字），只扩词表。
7. 无冗余悬浮控制窗与窗口按钮不重复：指的是 OpenAlgo 后端由 MiniApp 自己启动、由 NSH2.0.0 版本前端启停，OpenAlgo 界面上不再另浮「启动 OpenAlgo」「停止后端」悬浮控制窗；窗口右上角最小化、最大化按钮用 `openbitfun` 原生窗口控制按钮、不重复注入。
8. 源码与许可合规说明：OpenAlgo 上游源码公开仓为 `https://github.com/marketcalls/openalgo`（AGPL-3.0-only），OpenLVPA 的定制合成代码与源码公开仓为 `https://github.com/1688mengdie/openlvpa`；OpenAlgo MiniApp 界面右下角的「完整源码 (AGPL-3.0)」链接指向后者，上游官方论坛/GitHub 外链保持原样并通过宿主原生外链接口打开。
