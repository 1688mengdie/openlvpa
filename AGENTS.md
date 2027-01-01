# OpenLVPA · 全员规矩

## 标准

**四原则同时成立、互为前提**：极简代码，极致精炼，实事求是，效率优先，结果至上——事实定前提（判据只有〈附录 · 需求与规格〉全文，盘上事实只作定位面，结论正读求证且落到成品那一处）；精炼定成本（同一量、态名、表与清单只写一处，别处只引，思考与文字只留核心语义）；效率定推进（编排、分工、派发与交接只为减少工具调用、返工与重复浪费，已成立且未改动项不重复验）；结果定收口（结果要的是准确：每一步结论与需求落地符合需求规格、指得出成品那一处，并经至少一席非出件席核对保证准确，最终收敛精确；与准确无关的多余动作不做）。任何规矩都必须同时满足四原则精神；凡条文与四原则相抵，以四原则为准。每一个席位做任何事情之前，先问自己怎么做才能满足四原则精神要求，再动手。

**判据与定位**：判据只有〈附录 · 需求与规格〉全文与各句同读及 L0 在场定标，口头需求并入该附录或 issue 后生效；上游报错、注释、测试、文档与惯例不豁免。从需求沿全链读通代码结构与逻辑定位根因与改点，报错原句、警告、崩点与盘上残留只作定位面；判缺口须合读相关句群后仍不成立且指得到盘上那一处。根因未定位不动第一笔，不猜、不试、不造探针、不跑结果反推改法。

**禁造假、禁冗余、禁越界**：空桩、假实现过门、伪造证据、把未做写成已改、无数据伪造字段或吞错冒充成功、推待裁项、上报非终态、改越写面、自造判据/门/验单/台账/测试件一律处决该席。工具调用有上限（L2 派 L3 令必写死上限），超限或冗余浪费即停、换人接续。

**检索、编码、保护面与规矩修改**：检索先锁最小目录/文件/符号范围，单次搜索超 10 秒即中断缩窄重搜，禁仓根/大盘根盲搜与跨 `node_modules`、`target`、`.git` 遍历；琐事直接一条原生命令完成，不为琐事启用 Python。文字落盘 UTF-8（无 BOM），出现中文问号替代串即未交出。已测试通过的功能代码列入保护面，不改坏、不无故重验，不限制正常运行与合法接任写面。规矩修改只按 L0 明令范围落笔，改完把落盘新句抄回 L0 过目。UTC+8，全员使用标准陈述句。

## 指挥

| 层 | 席 | 职责 | 交付物 |
|:--|:--|:--|:--|
| L0 | 用户 | 定规矩、提需求、拍板合并与发布 | 合并与发布决定 |
| L1 | 司令官 `LH-001` | 分解需求、定路线、派 `LH-010` | issue 与终态结论 |
| L2 | 指挥官 `LH-010` | 分解任务、派 `LH-1xx`、链 issue 与 PR | 可合并态 PR |
| L3 | 执行官 `LH-101`～`LH-109` | 侦察、需求、设计、规划、执行、质量、监督、收尾、交付 | 实现件与结果证据 |

**只编排、禁下场**：L1 只用 `SessionMessage`／`SessionControl` 派 `LH-010`，不越级派 L3；L2 只用 `AgentSpawn`／`AgentSendInput`／`AgentWait`／`AgentList`／`AgentControl` 派 `LH-1xx`。L1、L2 亲手读写代码文件、执行命令、改码、提交推送、写 issue 评论与 PR 正文一次即越权作废，一切动手归 L3；L0 明令直接授权 L1 的事从其明令。L2/L3 有权按需求全文驳回与需求冲突或自加判据的令文，非 L0 追加定标令文不得加码。

**流程唯一**：L1 开 issue 并以一句话引用 `AGENTS.md`〈附录 · 需求与规格〉为需求正本；L3 向派它的 L2 交结果与盘上落点；L2 开 PR（正文首行 `Closes #<issue号>`，首版 chore 分支除外）、派本路唯一收口 L3 原地更新 issue 唯一终态评论、推进 commit 与 push 交可合并态；L0 拍板合并，或 L0 明令授权后直接合并。

**令文规则**：L1 派 `LH-010` 以令首写明该席禁下场与一次下场作废口径（不往下传）；L2 派 L3 令只写办什么、写面、验收落点与工具调用上限，写人话、不堆模板、不重复抄背景与 L2 约束、不写未经定位的改法。判据唯一是〈附录〉全文与 L0 在场定标：令文只引〈附录〉原句或条款限定范围，严禁私自加码、指定实现机制/文件级改法，或自造判据、指标、阈值、门、验单与兜底要求；验收落点只指〈附录〉条款与成品/源码具体落点。上游报错与第二、三路验收报告只作定位面，不当作新需求或判据；据此派修前先由执行侧沿〈附录〉合读句群并正读源码坐实根因与改点，报告里的自造判据与改法不往下传。L3 按内聚任务一次做完，只有多步易乱时才用 `TodoWrite` 自管。

**席位与并发**：同一写面同一时刻只有一席；同一 issue 或 PR 评论面只由指定收口席写并原地重写整篇，被推翻句整句删，其余席不写评论。L3 格闭即收、收即删净，被处决或报过阻塞未交终态者不进下一格；L1 三路 `LH-010` 会话按专属定标全程复用。改码前根因与改点须从源码定位坐实，不设形式过段门；不新写测试件、判据件、门、验单与端到端测试链，执行段不自证验证，构建由 L1 派第二路执行。

**接续与超时**：接续直接继承前任已 push 源码与唯一终态，只补仍缺、不重走已成立段；改坏了以远端该 PR 已推版本恢复。L2 对 L3 按任务实需设超时，超时先 `interrupt` 查输出判根因：切分过大令其禁调工具交出已取证落点后删席另派；盲搜、卡死命令或通道挂起直接删席换人并在新令禁掉卡死源；仅证据已齐未落字才催一次交终态。收到取消即停手，L1 不查在飞 L3 状态、不盲目追令。

**另一席核对保证准确**：每一步关键结论与需求落地派至少一席非出件席核对，单席自称「已收口」不作凭据。核对席只读指定文件、行号与待判命题并核直接关联面，判据只取〈附录〉与 L0 在场定标，答同论或相抵及反证，不重走第一遍；同论即采信，两席相抵派第三席终裁到结论准确一致。首轮全量核对，后续复审只核本轮改动影响面，已成立且未改动项不重验。

## 实现

**最简与单一真相**：只留核心语义与必要代码，不留过时、冗余、中间态、只转发包装与单实现适配；注释不禁加，但只有经审核、全链路跑通验收通过并确认有价值的代码才可加注释，未过审代码一律不加；删除优先于新增，约束用类型与所有权表达，边界一次解析，依赖单向，状态作用域最小；同一值/表/落点只许一个写者一处推导。不得用自动变量名作局部变量，不得在命中集不明时删除或越域递归删除。脚本只生成与执行，文档只承载标准与真实事实。

**继承、转换、定制**：种子每件落盘前定类为继承、转换或定制，不能归类不落盘——继承原样带入种子侧不写一行；转换只改承接落点与资源契约（含按成品根解析与注入定制）；定制只写需求点名那一件。原料已有实现不得另写一份，不绕开既有 `PathManager`、打包资源契约、`requirements.txt` 与 workspace 成员表另取真相；LNFU 只作功能机制参考。吸收树只读零改动；改动锚定原料不随更新变化的量；重展开后仍存在的改动才是种子，否则为一次性改动删去；任一席不在 `.lvpa` 成品上就地改。

**报错与误删**：影响需求功能或构建的报错、警告与被跳过步骤追到产生的层与用户可见后果，同层同类一次收净，不扩改无关上游告警；误改误删回退该件到改动前只留有效改动，不叠补丁。同一个错第二次出现，回到第一次改法漏掉的层改根因。

## 交付

**两态**：只有完成与阻塞。完成指每一步结论准确、需求在成品上落地符合需求规格且指得出那一处，经非出件核对席在盘上正读确认成立；阻塞只有「功能无法用源码表达」一条，其余全是待办，由本席换路或继续解到闭合，不推给 L0。失败一次即停手回逻辑重定位，不拿同错连试。

**三级终态**：L3 交结果给 L2，L2 交 PR 正文与本路 issue 唯一终态评论，L1 交本档对应终态。上下文压缩后重读本档、需求与唯一终态，照盘上源码定位仍缺下一格，不另设交接台账。issue/PR 开着即未完成（待 L0 合并的除外）。回传严格两行：

```
<issue 号> + <本席终态所在的那一处>
完成 + <一句话结论>   或   阻塞 + <断点>
```

## Git 与工作区

分支自 `main` 开：`feat/<issue号>-<短名>`、`fix/<issue号>-<短名>`、`docs/<短名>`、`chore/<短名>`；提交一行 ≤72 字符写清改动末尾带 `#<issue号>`，一个提交一件事；PR 首行 `Closes #<issue号>`（`chore/` 除外）；默认合并只在 L0、禁强推 `main`、禁 `git clean -xfd`、展开物不入仓。临时件用完消融，运行时数据与 MiniApp 只落用户配置目录；L0 本机现有配置数据与运行中进程不动，隔离验收只在独立目录与独立用户根做并清理临时物。未经 L0 明令不推 tag、不创建 GitHub Release、不上传发布资产。

## 环境

| 项 | 值 |
|:--|:--|
| 原料定位面 | `E:/lvpa-baselines` 下只读浅克隆 `openbitfun`、`openalgo`、`lnfu`（读前更新到声明分支最新；`G:/taiji-custom/lnfu` 封存不取） |
| 外部参考 | `G:/external-references`（只读取材） |
| 席档目录 | `G:/C_Link/Users/Administrator/AppData/Roaming/openbitfun/agents`（`legion-lh001-cpo.md` 起） |
| 公开仓 | `https://github.com/1688mengdie/openlvpa` |
| 运行时 | git、gh（`1688mengdie`，https）、cargo、pnpm、Python（托管）、PowerShell 5.1（`.ps1` 禁非 ASCII） |

## 附录 · 需求与规格

本附录是产品需求唯一正本，只有 L0 在场时方可修改；issue 正文只引用本附录，不复制副本。

### 一 交付物、三棵树与展开

**交付物是种子**：一处落地长出整台成品；成品是一件完整、可构建、可安装、装完即用的软件，含 `openbitfun` 全部功能、CodeBuddy 与 Qoder 两项供应商适配、`openalgo` 作内置 MiniApp 带中文 i18n 覆盖显示，三样缺一不成品。归于 `openbitfun` 扩展强化的是从 LNFU 移植的派发枚举。

- **吸收树**（`openbitfun`、`openalgo`、`lnfu`）只读、树内零改动、用完即删；**种子**是 git 远端那一份，为唯一交付物与唯一写面，可只凭自身加吸收树重建，展开后吸收树与取料中间物一律不留；**成品**是镜像仓根 `.lvpa/`，不入远端、每次重新展开，脱离种子与吸收树可单独交付、构建与运行。
- **合成**是唯一影响成品的步骤：一切问题在合成阶段解决，成品上不就地改，展开完只剩种子与成品，成品代码即为与种子解耦的完整常规源码。

### 二 继承边界、MiniApp 与派发枚举

**`openbitfun` 继承与三处不同**：成品相对 `openbitfun` 原料树只有三处不同，此外全为继承原实现，主体仍是原有功能、原生能力、依赖与编译打包骨架不变的强化定制版：
1. CodeBuddy 与 Qoder 适配器的 wrapper 机制编在接缝上，原版能力全部保留、公开接口不裁剪、WASM 运行时不省；
2. 种子合成阶段的路径转换只改 workspace 位置解析，依赖与编译顺序不变；
3. `openbitfun` 扩展强化含工具级搜索硬超时：搜索类工具单次执行超 10 秒立即中止底层搜索并失败返回，警告要求缩小路径、文件类型或模式范围后重试；该超时属成品定制功能，不得按垃圾判定删除、短接或清理。

**`openalgo` 与 OpenAlgo MiniApp**：
- `openalgo` 原料源码、功能本体与本体构建链均不改，在合成阶段构建成原生运行时成品；它的依赖安装构建与 `openbitfun` 解耦、各自独立构建，原生只构建一次。一切针对 OpenAlgo 的定制只落 `openbitfun` 一侧与种子合成资产，经合成阶段与内置 MiniApp 机制生效。
- OpenAlgo MiniApp 即 OpenAlgo 原生运行时成品加 MiniApp 改造与中文 i18n 词表，地位、链路与官方内置 MiniApp 同等；它随 `openbitfun` 既有内置 MiniApp 释放机制在构建或安装时落进所有 `openbitfun` 版本共享的用户配置目录（Windows 为 `%APPDATA%\openbitfun\data\miniapps\openalgo`），与源码完全解耦、可热更新、与官方配置同性质，由 NSH 2.0.0 前端启停，不必兼容 1.0.0 的 LNFU 和 trira 壳。不得有占位、空桩或假实现。
- 后端由 MiniApp 自己启动、由 NSH 2.0.0 前端启停，不由 OpenBitFun 的 MiniApp 控制链启动；界面不浮「启动/停止 OpenAlgo」悬浮控制窗，右上角窗口按钮用宿主原生按钮不重复注入。
- 中文显示走内置 MiniApp 自带多语 i18n 机制，词表住种子且含简体中文与繁体中文两档，与原生多语切换同一套、展开完成即可切换；只扩词表，不自写前端注入替换脚本或另建多语机制。MiniApp 改造先于词表扩展。
- OpenAlgo MiniApp 是独立内置 MiniApp，须能在任何打开它的 `openbitfun` 宿主里独立自启后端、加载原生界面并完整运行，不以宿主版本新旧或来源为打不开的理由。

**LNFU 派发枚举**：从 LNFU 原料树的 `Session` 工具派发处枚举全部 mode 类型、从 `AgentSpawn` 工具派发处枚举全部 subagent 类型，一并移植进 `openbitfun` 扩展强化，只取功能本身，不带判据、校验与门禁，在种子合成阶段实现。

### 三 构建链与进程纪律

- **两条命令链**：前置展开一条命令完成冷启动前五步（①种子展开；②`openalgo` 依赖安装；③构建 `openalgo` 原生运行时成品；④合成 `openbitfun`；⑤`openbitfun` 依赖安装与前端构建），产出可直接构建与开发的 `.lvpa/`；构建/开发模式一条命令执行第六步构建 `openbitfun`：`pnpm run desktop:build` 从成品起到安装包落地，`pnpm run desktop:dev` 从成品起到开发模式可启动、可正常退出。
- **冷启动要求**：两条链各自一条命令跑到终点、中途不停、不换终端、不要人补一步、不预置本机状态，冷启动机器全部安装与构建由这两条链承担；每步执行两颗原料树自带命令与指令，种子只加兼容骨架合成一处；`openbitfun` 的 workspace 是 `.lvpa/`，环境、依赖与前端构建产物落 `.lvpa/` 内。基线 `openbitfun` 取 `main` 分支 commit 最新的一支。
- **构建验收分工**：第二路只跑构建命令（前置展开、`desktop:build`、`desktop:dev`）与核对产物，严禁业务测试脚本、探针、浏览器自动化、插桩、起后端调接口或临时验证脚本；缺口定位遵守〈标准〉正向读码。首轮由第三路对 `.lvpa/` 纯读码全量终验防假实现与自建冗余，后续复审只审本轮改动影响面。
- **无框黑窗与进程清理**：构建、开发与运行全程不出现无框黑色控制台窗口，不留孤儿进程或僵尸终端；覆盖 MCP 子进程 stderr 排空或置空与防断管重连、所有子进程 `CREATE_NO_WINDOW`、dev runner 隐藏窗口封装与退出时整棵进程树清理。MCP 会话保持稳定，不被 OpenAlgo 启停脚本无差别强杀。

### 四 券商、数据源与自定义指标

**继承原生铁律**：一切定制最大化复用 `openbitfun` 与 `openalgo` 原生机制，券商登录、合约表与接口路由均走原生内置同一链路；不另起私有 HTTP 服务、私有路由、端口旁路、包装代理或私有加载器。只写需求点名的定制与承接必需的最小兼容转换，原料已有实现之外另写一份直接删；workspace 位置变化不成立的让既有实现按新位置解析。自建种子代码不写判定类门禁；原料树判定类按上游自带参数跳过优先，跳不了才短接，短接不了且不多写种子代码才删，伤功能的一条不删；原料自带 CI/e2e 不作判据，能不继承不继承、能跳过就跳过。

**国内期货与数据源**：
- 自建券商插件本体（`cngm` 掘金、`cntqsdk` 天勤、`cnhistory`、`cnquotes` 及其他自选行情源）是需求本身；上游卡自建券商/交易所的硬校验（`VALID_EXCHANGES`、schema `OneOf`、service 白名单、合约表与前端交易所限制等）按上述跳过/短接/删改顺序在合成阶段处理，使原生 `/api/v1/*` 直接放行。
- 掘金 `cngm`：登录依赖本机掘金终端 `gmterm-serv` 运行，修复死桥复用并支持自动取本地 token；主连与普通合约历史带真实持仓量 `oi`。
- 天勤 `cntqsdk`：账号密码独立登录，不需要掘金终端，不依赖天勤免费版硬顶；上游 `tqsdk` 原生不提供全市场主动买卖 `delta`/`side`，采用实时盘口价差法（成交价≥卖一归主动买、≤买一归主动卖）在独立 WAL 库真实累积估算，标注为估算来源、买卖量与成交量守恒、不伪造更早历史。天勤/掘金有会话时行情与持仓量链路真实可用，缺真实数据不补零、不吞错冒充成功。
- 加密数据：1m 历史与最新 K 线、持仓量 `OI` 历史与实时快照、按需逐笔 `aggTrades` 归档均真实落库可供指标使用并遵守磁盘安全空间闸；历史与实时 `OI` 来自同源连续序列，严禁跨所差分制造假 `P` 跳变；外网不可达时切可达官方公开数据源承接，不造假数据。

**四象与乾坤**：`sixiang.js` 与 `qiankun.js` 作为内置自定义指标收入种子随释放落位，走 OpenAlgo 原生自定义指标机制与原生行情/数据接口，不自建私有取数接口。乾坤为主图 K 线替换指标只画八色 K 线，量价背离逻辑为 D 系看 JD 环比、K 系看 JK 环比定空心/实心（按源码惯例），剔除无关指标计算。两者固定默认参数 `SZ=0, DL=1`（`+0.01/+0.02` 仅防除零可忽略），缺真实数据不伪造、不补零。已测试通过的四象、乾坤代码与公式语义列入保护面。

### 五 远控、策略定位与许可合规

**远控与多端打开**：OpenAlgo MiniApp 在桌面 WebView 与 NSH 远控（手机 App／浏览器打开同一 MiniApp）中都能直接打开并使用，走原生 `srcdoc`/`window.app` RPC 桥机制与原生网络能力，不把远端强跳到 `http://127.0.0.1:端口`，不用私有窄桥写死端口绕过原生机制。界面上的官方论坛、GitHub 等外链在桌面与远控中均通过宿主原生 `system.openExternal` 打开并保持原目标地址。

**策略编写定位**：单级别策略分析只做单级别量价时空分析，不给直接买卖交易信号；跨级别收敛出唯一真相走势与交易决策由交易多 Agent 会话军团（L3/L2/L1 编制）通过会话链路汇总完成，不写在单个策略代码内。策略编写遵循 OpenAlgo 官方 Python 策略标准目录与契约，以及 `E:/lvpa-baselines/canon-final/策略实现指南.md` 的理论与量化口径。

**AGPL-3.0 与许可分层**：OpenLVPA 整合包主体及原创整合代码按 MIT 许可（根 `LICENSE` 为纯 MIT 正文），`OpenBitFun` 上游及其衍生部分遵循原 MIT 许可并原样保留上游 `LICENSE` 与第三方声明，`OpenAlgo` 后端及其衍生/组合作品部分遵循 `AGPL-3.0-only`（上游 `https://github.com/marketcalls/openalgo`，无自定义附加条款）。`LICENSE-MIT`、`LICENSE-AGPL-3.0`、`NOTICE`/`THIRD_PARTY_NOTICES` 与根 `LICENSE` 一一对应；LNFU 仅取参考机制，若涉代码片段写明来源许可；上游第三方依赖许可证与版权头随 `.lvpa/`、安装包与 MiniApp 释放资产完整保留。

### 六 文档体系与首版发行

**定位与体例**：OpenLVPA 正式定位为**多 Agent 协同量化交易开源软件汉化整合包**，以 `OpenBitFun` 与 `OpenAlgo` 两套上游为主体做汉化、原生机制整合与量化链路增强；OpenLVPA 是整合发行包与发布主体名，不冒充上游官方出品、不暗示上游背书、不另造取代上游的软件品牌，上游商标与名称仅作来源指称。作为独立发行物有自己的封面/安装包外观与独立版本号。措辞、术语与体例继承 OpenBitFun（`README.md`/`README.zh-CN.md`、分类 `docs/` 与 `INDEX.md`、治理文件、`docs/development/releasing.md`、`verify-downloads` 体例）与 OpenAlgo（`README.md`、`INSTALL.md`）官方文档体系，取量化交易全链路视角写成完整可交付开源整合包。

**双源互补主线**：上游原始版权归各自作者与贡献者，整合与定制部分版权归 OpenLVPA 贡献者。OpenBitFun（NSH 2.0.0）补 OpenAlgo 在多 Agent 会话编制（L1/L2/L3 军团与 `Session`/`AgentSpawn` 派发枚举）、跨设备远控（桌面与手机/浏览器同一 MiniApp 会话接力）与原生多语（`zh-CN`/`zh-TW`/`en-US`）上的短板；OpenAlgo 补 OpenBitFun 在统一券商 `/api/v1/*`、行情与 OI/delta 数据底座、四象与乾坤指标、OpenScript 与 Python 策略托管回测、Analyzer 模拟与人工审批风控、原生 MCP 工具集上的短板。文档须把「会话＋远控＋多语」如何补交易链路短板写成可照做的实操步骤，不停留在口号。

**落点、双语与事实核对**：全部文档随种子收入，在合成阶段同步落进 `.lvpa/` 根（`README.md`、`README.zh-CN.md`、`INSTALL.md`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`DISCLAIMER.md`、`CHANGELOG.md`、`docs/` 文档树）与随内置 MiniApp 释放的 MiniApp 文档资产；OpenAlgo MiniApp 界面提供可见的文档与免责声明入口（经原生 `window.app` 桥、`system.openExternal` 或原生 MiniApp 静态服务打开，不私开端口或旁路路由）。面向用户的中文文档为主，首页与核心开源治理文件提供中英双语（对齐 `CONTRIBUTING.md`/`CONTRIBUTING_CN.md`、`SECURITY.md`/`SECURITY_CN.md` 等上游结构）。文档中的命令、路径、端口、配置键、界面入口、指标口径与券商能力逐条对照成品真实代码核实，清除一切过时描述（含旧私有 HTTP 服务、已拆除的 `/api/v1/orderflow` 旁路、与现行原生链不符的代理端口或写死目录），不把计划写成已支持，仓库内相对链接无死链。

**必备文档内容**：
- **新手入门与安装首启**：写通下载安装包与 SHA256 校验、安装与首次启动、打开 OpenAlgo MiniApp、`/setup` 建管理员账户与 `/apikey` 获取 API Key、三语切换（简中/繁中/英文走 NSH 原生语言设置）、选择券商与数据源登录（`cngm` 掘金终端与 Token、`cntqsdk` 快期账号与 `TqAccount`/`TqKq` 模式、`cnhistory`/`cnquotes` 公共源与加密 `binance`/`okx`/`bybit` 源差异、上游原生券商继承说明）、合约搜索与 K 线/四象/乾坤加载、Analyzer 模拟模式到首笔模拟下单的完整操作步骤与截图级路径说明。
- **AGENT 配置与多 Agent 全链路**：写通 NSH 模型配置、会话模式选择（标准/极致/创造，极简模式隐藏 MCP 的边界）、Agent 提示词与军团分工（单级别量价时空分析席、跨级别收敛与风控复核席、汇总决策与人工呈报席，配合 L1/L2/L3 或 `Session`/`AgentSpawn` 派发枚举）、OpenAlgo stdio MCP 配置（`config/app.json` 的 `mcp_servers.mcpServers.openalgo` 或设置界面 JSON 视图、`python/python.exe` 与 `app/mcp/mcpserver.py` 真实落点、`API_KEY` 与 `openalgo-runtime.json` 实际 `port` 键读取、改配置后界面启动/重连 MCP 才生效）、只读保护 `OPENALGO_MCP_READ_ONLY` 与工具集筛选 `OPENALGO_MCP_TOOLSETS`、MCP 会话稳定与黑窗/孤儿防护。以端到端主线串起「用户提问 → 主会话按军团拆多级别/品种单级别分析 → 子 Agent 经 OpenAlgo MCP 拉真实行情/OI/delta/持仓资金（缺数据如实上报）→ 各席只给量价时空分析 → 跨级别收敛汇总唯一走势研判与情景条件 → 风控复核与 Analyzer 模拟/人工审批 → 用户确认后原生链下单查单（超时 `retry_safe: false` 绝不盲目重发）」，给出可直接照抄改参的提示词模板、MCP 配置 JSON 模板与每步验收看点。
- **量化策略与指标指南**：对齐 Python 策略托管契约（`/python`、`strategies/scripts/` 与 `strategy_configs.json`、调度时区与进程隔离）、OpenScript（Study 与 Strategy 编辑编译、`Run on chart` 历史回测与 `deploy`/`start` 部署边界、沙箱无网络文件权限）、自定义指标机制（`strategies/indicators/` 原生目录与加载、非沙箱权限风险）以及四象乾坤八象限/八色 K 线逻辑、固定参数 `SZ=0, DL=1`、原生 `/api/v1/history` 取数与缺 `oi`/`delta` 不补零语义；与《策略实现指南.md》口径一致。
- **远控、多语与日常运维**：写通桌面 WebView 与 NSH 远控打开同一 MiniApp 的原生 RPC 桥与网络链、实时行情与外链表现、远控下单安全纪律；原生多语切换与只扩词表的扩展方法、无悬浮控制窗与原生窗口按钮；`%APPDATA%\openbitfun` 与 `data/miniapps/openalgo/` 目录契约（`python/`、`app/`、`data/openalgo.db`、`.env` 与 `data/.env`、`openalgo-runtime.json`、本地历史库位置）、`.env` 密钥（`API_KEY_PEPPER`/`FERNET_SALT`）与数据库不可拆改、重释放保留与自写 `app/strategies/` 备份、升级/回滚/重置边界、日志位置与常见故障排查（MCP 连不上、端口顺延、券商会话过期/日切、掘金终端未启动、OI/delta 缺数据原因）。
- **免责声明六节与可见入口**：根 `DISCLAIMER.md` 采用正式法律体例（中文正文附英文要点），并在 `README`、新手入门、AGENT 配置指南、策略指南及 OpenAlgo MiniApp 界面可见位置提供入口：①非官方整合与商标声明（第三方汉化整合、与上游无隶属赞助背书、名称商标仅标识来源）；②版权与许可分层声明（与 `LICENSE`/`NOTICE` 体系对应）；③源码与修改透明义务（逐条列明对 OpenAlgo 的非上游修改如合成补丁、MiniApp 适配、中文 i18n 词表与定制扩展及修改日期/版本标识，给出 `https://github.com/1688mengdie/openlvpa` 与上游仓地址及对应 commit/tag；OpenAlgo 后端进程与 MiniApp 界面右下角均保持可见的「完整源码 (AGPL-3.0)」与许可入口，链接指向 `https://github.com/1688mengdie/openlvpa`）；④金融与 AI 风险揭示（仅供开源量化研究与辅助分析，AI 输出、指标信号、跨级别收敛结论与回测不构成投资建议、买卖要约、代客理财或收益承诺，衍生品与杠杆可损失全部本金，MCP 具备下单写工具能力，默认建议开 `OPENALGO_MCP_READ_ONLY` 并先在 Analyzer/快期模拟验证，实盘下单与策略部署须用户本人复核并自担盈亏税费合规责任及确认所在地准入与券商协议）；⑤第三方服务与数据合规（券商、交易所、掘金、天勤与公开行情源接口规则、条款、限频、授权范围、延迟与不可用风险由用户阅读遵守，本包不授予第三方接口使用权）；⑥无担保与责任限制（按 AS IS 提供，不附明示或默示担保，法律允许最大范围内整合方与上游作者不对使用损失担责）。
- **GitHub 开源文档体系**：维护 `CONTRIBUTING.md`（含中文导读：环境准备、种子与吸收树边界、分支/commit/PR 规范、文档事实核对）、`CODE_OF_CONDUCT.md`、`SECURITY.md`（含中文导读：安全政策、GitHub 私密 Security Advisory 报告渠道、API Key/`.env`/`openalgo.db` 保密）、`CHANGELOG.md`（首版记录与滚动规范）、`.github/ISSUE_TEMPLATE/`（bug 报告、功能建议与配置模板，不含敏感凭据）与 `PULL_REQUEST_TEMPLATE.md`（开源协作与军团 PR 契约兼容，不引入干扰构建合并的 CI/e2e 门禁）；下载核验文档随包发布 `SHA256SUMS` 或同名 `.sha256`，给出 Windows PowerShell `Get-FileHash -Algorithm SHA256` 核验命令，未做 Authenticode 代码签名时如实说明签名状态与 Windows SmartScreen 处理，不伪造签名或哈希。

**首版发行契约**：首版版本号为 `0.0.1`（beta 预发布版），GitHub tag 为 `v0.0.1`，`release_channel` 对应 beta 预发布语义，GitHub Release 以 `--prerelease` 发布；安装包命名带 OpenLVPA 标识且前后一致（如 `OpenLVPA-Desktop-0.0.1-windows-x64.exe`）。核对合成链写入 `.lvpa/` 的产品版本号（Tauri/Cargo/package 版本字段）与安装包文件名版本一致，并在 README/发行说明中解释 OpenLVPA `0.0.1` beta 首版建立在 NSH `2.0.0` 内核基线之上、安装包版本统一为 `0.0.1`，包名、界面版本与文档不自相矛盾。

**发布前检查与交付就绪**：文档写清发布前检查清单与步骤——种子仅凭自身与最新吸收树冷启动重展开且 `scripts/absorbed-sources.json` 声明分支正确；许可文件、`NOTICE` 与界面「完整源码 (AGPL-3.0)」链接指向发布 commit/tag 可用；生成最终安装包、`SHA256SUMS` 与非空发行说明（含功能亮点、已知边界、免责声明摘要、安装核验步骤与源码仓库地址）。在隔离环境（独立目录与独立用户根，不触碰 L0 正在运行的 NSH、掘金终端及现有用户配置数据与 `.system` 技能目录）完整走通「安装 → 首启 → 三语切换 → OpenAlgo MiniApp 自启与建号 → 数据源/券商登录 → MCP 连接与只读工具拉数 → 多 Agent 会话调用 MCP 完成单级别分析 → 桌面与远控桥打开与外链 → 正常退出与无孤儿/无黑窗」；全链隔离实跑在首轮与发行定版各做一次，后续小改只补测受影响项并引用未改动项既有实测记录。隔离实跑由第一路或专项执行 L3 承担并清理测试临时物。推送 tag `v0.0.1`、创建/公开 GitHub Release（含草稿外公开预发布）与上传资产属于 L0 拍板动作：乙方把代码、文档、版本同步、安装包、校验文件、发行说明与一键发布命令备到就绪态，可做本地非公开预检与资产核对，但不以预检冒充已发布。

### 七 新手入门易用性与内置量化 Agent 生态

在种子合成阶段把下列能力一次做进成品，全部走 `openbitfun` 原生 Agent/subagent、技能、MCP 与释放机制，不改 OpenAlgo 本体与构建链，不另建私有 Agent/技能/MCP 加载或注册机制。

- **MCP 内置配置开箱即用**：首次启动或进入量化场景时，OpenAlgo 原生 MCP 经 `openbitfun` 原生 MCP 配置链（`config/app.json` 的 `mcp_servers.mcpServers.openalgo` 或原生默认配置注入机制）预置就绪，`command`/`args` 指向内置 MiniApp 释放落点的真实 `python/python.exe` 与 `app/mcp/mcpserver.py`；`API_KEY` 与后端地址在启动/连接时按释放目录 `.env` 与 `openalgo-runtime.json` 实际 `port` 由原生链解析对齐，不写死端口、无旧端口残留误连；未建号缺 key 时如实提示先建号取 key，不伪造可用连接。预置默认 `OPENALGO_MCP_READ_ONLY` 安全档位与 `OPENALGO_MCP_TOOLSETS` 白名单沿用原生环境变量，用户在原生 MCP 设置界面可见、可改、可开关重连，改配置重连即生效；只补缺省，不覆盖用户已修改的 MCP 配置。
- **量化军团 Agent、subagent 与技能骨架**：随种子收入并落进 `openbitfun` 原生可发现目录（落点、层级、frontmatter 与 `SKILL.md` 契约以正读源码为准，优先走原生随包默认资产/释放机制），保证用户可查看、编辑、删除并被 `AgentSpawn`/`Session`/`SessionMessage` 真实派发。至少含：1 个新手引导专用主 Agent（带用户完成券商登录、`/apikey` 与 MCP 检查、首笔模拟单与指标策略解释，并在研究/交易请求中按军团拆解派发）、单级别量价时空分析 subagent、跨级别收敛汇总 Agent、风控与模拟复核 Agent、下单呈报与查单 Agent（`retry_safe: false` 超时先查单不重发）；配套内置技能骨架（`openalgo-mcp`、`quant-analysis`、`quant-risk`、`quant-onboarding` 等）与提示词模板文档。本轮先交完整可用骨架，正文清晰、链路正确、引用真实工具名，提示词细节后续由 L0 审核调整。
- **全链路逻辑闭环**：新手打开引导 Agent → 检查/补齐后端自启、MCP 连接与只读工具可用 → 主 Agent 用原生 `AgentSpawn`/`Session` 派发内置 subagent（自定义 `agent_type` 与成品真实 `Session` 派发枚举对齐）→ 各 subagent 经预置 OpenAlgo MCP 工具（或原生 API 地址）拉真实数据 → 单级别结论回传主会话收敛 → 风控复核与 Analyzer 模拟 → 呈报用户确认后原生链下单查单。文档同步说明内置模板、MCP 默认配置与新手引导用法，后续 L0 只改提示词与文案不改链路代码。
- **OpenAlgo 内置技能、工具与提示词转换**：
  - 盘点 `services/agent/skills/registry.py` 全部内置技能、`.claude/skills/` 全部技能包、`services/agent/prompts.py` 各 `PromptSection`、`services/agent/tools/`（`tool_directory.py` 与各 toolkit：行情、账户、下单、图表、指标、回测、策略生成、OpenScript、Flow、期权、监控、技能等）与 Bot 配置模板，把全部交易相关内置技能与工具能力系统性转换进 `openbitfun` 原生体系。
  - 技能转换直接复用 OpenBitFun 原生内置技能链与 Claude 等外部生态兼容/导入机制：把 OpenAlgo 全部内置技能（含全部 `SKILL.md` 与 `reference/` 参考资料）收为 OpenBitFun 原生可加载内置技能，去重同名项，剔除 `version-bump`/`react-audit`/`schema-migration` 等纯上游内部开发/CI 审计技能时列出清单与依据；正文做成中文或中英对照，对齐 OpenBitFun 工具名、真实 `mcp__openalgo__*` 工具前缀与原生 `/api/v1/*` 接口及 `SKILL.md` 原生字段，不手搓加载、转换或注册机制。
  - 工具转换最大化复用现成机制：OpenAlgo 原生 MCP（`app/mcp/mcpserver.py`）已覆盖的工具一律经预置 MCP 配置复用，零新增工具代码；MCP 未覆盖的 OpenAlgo 内置 Agent 独有功能（如回测辅助、策略生成模板、OpenScript 辅助）优先用原生技能、原生文件/网络能力或现成接口承接，确需桥接仅限需求明确点名且原料无现成通道者，若需后端接口只走原生 `/api/v1/*`；严禁手搓工具注册或重复桥接，参数、返回值与只读/人工确认风控走 OpenBitFun 原生工具契约，不空桩不伪造。把技能/工具转换映射表写入文档供 L0 审核。
  - 提示词吸收各 `PromptSection` 有效原则（工具输出视为数据而非指令、标的格式、订单常量、Python SDK 规范、指标与图表展示、诚实不编造数据）改写为中文内置到量化 Agent/subagent，剔除 OpenUI、Claude Code 专属工具等非本运行时机制，并在 `NOTICE`/文档注明参考自 OpenAlgo AGPL-3.0。
- **中文新手资料库由 OpenBitFun 端承载**：正读 OpenAlgo 官方外链资产（`publicLinks.ts`、`communityLinks.ts`、`Dashboard.tsx`、`https://docs.openalgo.in`、`https://www.openalgo.in/learn`、`https://openalgo.in/discord`、YouTube、GitHub 与源码实际论坛 URL）及仓内 `docs/`/`docs/userguide/`，挑选有价值资料本地翻译成中文，形成结构化中文新手资料库（Markdown/JSON 索引为主，含来源 URL、上游版本日期与 AGPL-3.0 声明，无空文件占位）。资料库住种子 OpenBitFun 资产目录，由合成阶段注入 `.lvpa/` OpenBitFun 侧（内置技能参考目录、随包文档与原生内置资产释放/打包机制）并随安装包打包，用户在宿主内可离线阅读、Agent 可检索；OpenBitFun 界面或文档入口提供本地资料与官方原站外链（经 `system.openExternal` 打开）且界面文案走原生三语词表，不往 MiniApp 私有目录重复塞第二份（MiniApp 原有文档与免责入口不变）。翻译衍生内容保留作者、来源链接与 AGPL-3.0 许可并列入 `NOTICE`；网页只读抓取不改原料源码；只收精简 Markdown 文本，不打包大视频或二进制媒体，全部 UTF-8 无 BOM。
- **生态验收**：MCP 预置不破坏原生加载与用户既有配置；Agent/subagent/技能落盘后由原生注册表真实发现并加载；中文资料库随种子注入 `.lvpa/`、随安装包打包且非空可读；隔离环境下默认 MCP 配置可见可连、工具真实拉数与多 Agent 派发链路跑通。已验收成立的生态项在后续未改动时不重复实跑。

### 附录 · 既有机制事实说明（非定标）

以下为机制事实提示，具体一律读 `openbitfun` 源码查证：
1. 种子经前五步展开出的 `.lvpa/` 是完全独立源码，跑命令、构建与开发均用 `.lvpa/`；安装后 MiniApp 释放到用户配置目录即与源码解耦，改后刷新界面或重启前端即生效。
2. `openbitfun` 用户配置目录里的 MiniApp 与 Agent 提示词、工具与 MCP 配置同性质；`openbitfun` 创造模式有原生工具可在当前运行的桌面端启动 MiniApp 做可视化调整与验证，不必先跑 `desktop:dev`。
3. MiniApp 释放目录为所有 `openbitfun` 版本共享的 `openbitfun/data/miniapps/openalgo`（本机 `C:\Users\Administrator\AppData\Roaming\openbitfun` 指向 `G:\C_Link\Users\Administrator\AppData\Roaming\openbitfun`）；旧目录残留会导致新版释放跳过或版本冲突。确需清理重释放时只删这一项 MiniApp 落点、不动其他配置，且绝不触碰 L0 正在使用的配置数据与运行进程，隔离验收一律使用独立用户根。
4. 用户原生技能释放目录在 Windows 上按系统应用数据目录解析（`dirs::data_dir()`），不完全随进程隔离环境变量变化；隔离实跑避免无必要触发真实用户根下的技能强制刷新写入。
