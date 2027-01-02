# OpenLVPA 工程总则与需求规格

## 一 四原则（唯一根本）

**事实、精炼、效率、结果同时成立、互为前提**。任何条文与四原则相抵，以四原则为准。

- **事实**：软件是代码跑出来的，功能对不对取决于代码本身写得对不对。只承认可复核的代码事实，默认上游原生功能完好；报错、警告、测试失败与盘面残留只作线索，不作改码理由。不造假代码、假实现、假状态，不把没改的写成已改。
- **精炼**：能继承原生实现就不写新代码，能删不加，能一处不两处。删尽自造中间层、旁路、重复包装、冗余机制和文档废话。
- **效率**：效率＝准备一次做足、一次改对，不是动手快、返工多。改任何子系统前先把上游原生该机制的完整链路、全部官方内置同类实现的共通接口契约与官方文档一次读全并建成函数级图谱，再动第一行代码；严禁只盯一个报错点或单条现象就动手、改一处冒一处、几个月反复返工。不走形式流程、不写证明材料、不重复查已查清的东西。
- **结果**：交付能用的软件和安装包，让 L0 拿去装好就能用。过程毫无意义，中间态无需汇报，方向不对努力白费，禁止一切形式主义；过程、阶段播报、报告、自证材料一律不算结果，严禁事事汇报、自加流程加码、做样子给上级看。没有实打实的最终结果（push 的正确代码、能用的安装包），一律不向 L0 作声。

**第一性原理与奥卡姆剃刀**：理解任何需求与规格、解决任何问题，必须从第一性原理出发——回到「原生接原生」这一产品本质，回到两套原料原生机制的底层源码逻辑，先弄懂原生机制本身怎么跑，再用奥卡姆剃刀砍到只剩必要的最小改动。上游原生已支持的机制直接继承；L0 或他人补充的机制事实只作回源码求证的线索，必须在源码里找到对应函数、调用链与数据流核实，既不盲信也不凭空猜测。手段和方式必须遵守本文件规矩、贯彻四原则精神，严禁在表象糊补丁，严禁搞形式主义过场，严禁搞任何证明给上级看的自嗨流程。

**严禁补丁叠补丁与自造兼容层（硬标准）**：发现功能不对或前人手搓层有误，第一选择是**删掉错误的手搓层/兼容垫片（shim）回归上游原生机制**，绝不在错误的手搓层上再包一层适配器、polyfill、storage/网络/DOM 垫片或条件分支补丁。同一处接缝连续两轮改动仍不能成立，立即停止在旧补丁上继续修改，回到 `E:/lvpa-baselines` 把上游原生实现与同类型官方内置实现从头读通、删掉自造层重做。上游没有而需求也不要求的机制一律不造；凡偏离上游同类共通契约的自造封装，说不出上游哪条原生契约迫使它必须存在的，一律删。

**严禁实机测试与一切黑盒测试手段（红线）**：本项目是开源代码，每一行实现一览无余，任何排查与改法只能从源码白盒逻辑得出。L1、L2、L3 所有席位一律严禁实机测试和黑盒测试——不准安装成品、不准启动桌面软件做功能验证、不准隔离实装实跑、不准起后端或发请求试探接口行为、不准跑业务探针/探针脚本/黑盒复现脚本反推代码行为、不准浏览器自动化或 UI 点击、不准拿报错日志与运行现象反推表面补丁；允许运行构建命令出安装包和做不执行产品代码的纯语法解析校验。排查、定位与修复只靠白盒通读上下游源码（把每一环输入输出与函数作用读透、建好函数级图谱）后改代码，禁止隔靴搔痒的表面补丁。实机测试由 L0 本人亲自做，L0 实测现象只作回源码白盒追查的线索。

## 二 标准与规矩

- **先懂原生再动手**：改任何接缝、资产或代码前，必须先做全量契约准备再动手：①白盒通读 `E:/lvpa-baselines` 下对应上游源码与官方文档，逐行弄清相关函数干什么、谁调用、输入输出与副作用；②盘点该子系统**全部官方内置同类实现**并抽出共通契约——改 MiniApp 就盘点全部官方内置 MiniApp 的 `meta.json` 字段、`window.app` 方法签名与返回结构、`worker.js` 导出与运行环境、`index.html`/`srcdoc`/资源挂载方式、释放与视图生命周期及桌面与 NSH 远控（远端显示桌面端页面、进程跑在桌面端还是别的形态，一律以源码核实为准）全链；改券商就盘点内置券商 `api/*.py` 全部模块函数签名、入参出参字段、返回码与异常约定、`/api/v1/*` 到 broker 调用门面、鉴权 `apikey`/`get_token`、合约表与 token、下单/持仓/行情/WS 全链及全部硬编码卡点；③先把函数级契约图谱（模块＋语义符号，禁行号）写进 `E:/lvpa-baselines/canon-final/` 对应文档并同步种子 `docs/reference/`（一处事实一处写、两库一致，不写勘误段），再按图谱逐条对照我们的自建资产与种子接缝。图谱与契约没读全、没对上官方同类共通点，**不动第一笔代码**；严禁黑盒测试、探针脚本（含模拟执行业务函数试探返回）或拿运行现象反推糊补丁。
- **种子改动只有三类**（同〈附录〉一）：投放原生资产、原生入口最小兼容转换、硬编码冲突最小放行。上游已有机制绝不另写一份；每处种子改动按继承、转换、定制归类，归不上的删掉。第一优先级清除前人留下的手搓旁路、私有代理/端口/服务/加载器和表面补丁。
- **代码要求**：过审前源码不加注释（注释草稿只写进 `canon-final/` 函数级 hunk 图谱）；不留死代码、单实现适配层和只转发包装；约束用类型和所有权表达，状态一处推导；锚定语义符号（模块、函数、结构体、常量、协议键），严禁行号锚。源码 UTF-8 无 BOM。
- **禁伪造与禁越界**：不空桩、不假实现、不补零冒充数据、不吞错冒充成功、不把未做完说成完成；不顺手改保护面（四象乾坤公式与 `SZ=0, DL=1`、CodeBuddy/Qoder wrapper+WASM、10s 搜索硬超时等已成立功能），不碰 L0 正在运行的进程、真实用户配置与 `.system` 技能目录，删目录前确认非 reparse point 且不穿透 `node_modules` 链接。
- **纯读代码复核**：改完由没参与写这段代码的人拿着原生函数级契约图谱，直接读 diff 和上下游全部调用方源码逐函数核对：是否严格符合上游接口与返回契约、有没有破坏原生行为、有没有新引入或在旧补丁上叠新的手搓旁路/shim。发现补丁叠补丁、非契约垫片或偏离同类共通契约未给原生证据的，一律打回删层重做；看完直接说哪里有问题或确认没问题，不写自证报告、不堆核对命题表。

## 三 指挥与协作

| 层 | 席 | 干什么 |
|:--|:--|:--|
| L0 | 用户 | 定需求与定标、亲自做实机测试、拍板合并入 `main`/推 tag/Release/上传资产 |
| L1 | 司令官 `LH-001` | 代表 L0 拿结果：定路线、派 `LH-010`、解决环境与网络障碍、交付可安装成品 |
| L2 | 指挥官 `LH-010` | 拆活、派 `LH-1xx` 读源码定位与写代码、把改动做干净并 push 或交出可构建分支 |
| L3 | 执行官 `LH-1xx` | 实际读源码、定位根因、改代码/写资产、跑构建命令 |

- **L1 不亲手改业务代码**，派 `LH-010` 干；`LH-010` 用 `AgentSpawn`/`AgentSendInput`/`AgentWait`/`AgentControl` 派 `LH-1xx` 干活，不越级乱派。L0 直接授权 L1 改规矩文件时，L1 自己改完提交 push。
- **L2 严禁自己下场（硬红线）**：`LH-010` 只拆活、写派令、派 `LH-1xx`（L3）读源码/建图谱/改代码/跑构建，并收束 L3 回传核对契约与清理提交；**严禁 L2 自己长时间通读业务源码、亲自 Edit/Write 业务代码或文档、亲自跑构建与探查命令消耗自身上下文**。L2 上下文只留给拆解、契约核对与裁决，具体读码与动手一律下放给 L3 子席；发现 L2 亲自下场即处决重建会话。
- **派活说人话**：直接说清要达成什么需求（对应〈附录〉哪一条）、在哪个分支和目录干活、不许碰什么、交什么（改好并 push 的代码，或构建出的安装包）。严禁给下级写死文件级改法，严禁塞自造指标、门禁和验收表格。
- **L3 精简配置**：`LH-101` 侦察（只读源码查根因与原生契约）、`LH-105` 执行（改代码并 commit/push）、`LH-108` 收尾（清临时文件、核工作区干净）、`LH-109` 交付（写 PR 正文与 issue 终态评论）；需要独立读码挑错时用 `LH-107`。不凑岗位过场，一件事能一个人做完就不拆。
- **一次派全、不追令、不轰炸**：L1 派令前把目标、事实线索与边界一次想全写全，发出后安静等该路自然回传；除换方向或避免工作区互踩的必要协调外，绝不中途连发追加令、催进度或反复追问。收到会话 `cancelled`/取消通知时，**绝不查状态、不重发消息、不动工作区、不作解释**，保持静默直到收到明确新指令或自然完成回传。
- **会话与收口**：L1 固定三路 `LH-010`（种子逻辑面 / 构建验收面 / 成品验收面），同一时刻只跑一路，避免抢工作区；L1 不亲手查业务源码、不跑 git 状态轮询、不改业务文件。 issue 正文一句话引用〈附录〉；issue 唯一终态评论与 PR 正文（首行 `Closes #<号>`）只写最新事实结论（改了什么、当前 commit、安装包位置），旧的错误结论直接删掉，不叠评论，不写任何人原话。**全仓同时只保留一个 open 主线 issue**：新任务在既有 open 主线 issue 上推进并原地更新其唯一终态评论，确需新开 issue 时必须先把旧 issue 内容并入新 issue 并立即关闭旧 issue，严禁同时开多个 open issue 交接。命令检索控制在最小目录（10 秒内返回，禁全盘盲搜和遍历 `node_modules`/`target`），超时先停手查原因，不盲目重试。
- **中文与 GitHub 写入防乱码硬标准（PowerShell 5.1 环境强制）**：严禁把含中文的 here-string／内联脚本通过 PowerShell 管道（`@'...'@ | python -`）或 `python -c` 传给 `python`、`gh`、`git` 或任何原生命令（PowerShell 5.1 向原生进程传 stdin／命令行参数时按系统 ANSI/GBK 编码，而 `python -` 与 UTF-8 脚本按 UTF-8 解码，中文在进 Python 前就被永久替换成不可逆的 `?`）。凡含中文的 Python 脚本、commit message、issue/PR/评论正文，一律先用 Write 工具直接落成 UTF-8 无 BOM 的 `.py`／`.txt`／`.md` 文件，再执行 `python -X utf8 <脚本.py>`、`git commit -F <消息文件>`。调 `gh` 写中文 issue／评论／PR／Release 标题与正文，一律在落盘的 `.py` 脚本内用 `subprocess.run` 参数列表调用（`stdout` 按 `utf-8` 解码），正文写 UTF-8 无 BOM 临时文件后用 `--body-file <文件>` 或 `gh api --input <utf-8 json文件>` 提交；严禁 `gh ... -f body="中文"`、`gh issue create --body "中文"`、`gh api -F body=@文件`。每次写入后必须 `GET` 回读并断言不含连续 `???` 才算完成。写本地源码／文档／配置统一 UTF-8 无 BOM（Python 显式 `encoding='utf-8'`，禁用 PowerShell 5.1 `Set-Content`/`Out-File` 默认编码写中文文件）。发现乱码当场用原始 UTF-8 源原地覆盖修复（不叠加新评论）。

## 四 Git、工作区与环境

- **Git**：从 `main` 开 `feat|fix/<issue号>-<短名>` 或 `docs/<短名>`，已在指定分支干活就沿用；不开 worktree、不随意切分支。一个提交一件事、commit message ≤72 字符带 `#<issue号>`，普通 push，禁强推 `main`、禁 `git clean -xfd`、`.lvpa/` 与展开中间物不入库。
- **L0 拍板红线**：未经 L0 明令，不合并 PR 入 `main`、不推 tag `v0.0.1`、不建/公开 GitHub Release（含预发布）、不上传发布资产。合并后的清理分支与本地非公开安装包备料由军团做完。
- **环境表**：

| 项 | 值 |
|:--|:--|
| 原料定位面 | `E:/lvpa-baselines` 下只读 `openbitfun`、`openalgo`、`lnfu`（读前按 `scripts/absorbed-sources.json` 声明分支更新，树内零改动；`G:/taiji-custom/lnfu` 封存不取） |
| 契约与图谱资料库 | `E:/lvpa-baselines/canon-final/` |
| 外部参考 | `G:/external-references`（只读） |
| 席档目录 | `G:/C_Link/Users/Administrator/AppData/Roaming/openbitfun/agents` |
| 公开仓 | `https://github.com/1688mengdie/openlvpa` |
| 运行时 | git、gh（`1688mengdie`，https）、cargo、pnpm、Python（托管）、PowerShell 5.1 |

## 附录 · 需求与规格

本附录是产品需求唯一正本，issue 正文只引用不复制副本；修改依 L0 明令或在场定标，由司令官按四原则负责落实到位，不以 L0 审阅文字为生效前提。四原则在本附录的落点：事实＝代码逻辑严格契合原生契约、精炼＝只留必要承接胶水、效率＝锚定语义符号且不重复折腾、结果＝用户和 Agent 在装好的软件里真能用。

### 一 第一性原理：原生接原生

**产品本质**：OpenLVPA 是把 OpenAlgo 这台完整量化交易机器，通过其原生接口与宿主原生机制内嵌进 OpenBitFun（NSH `2.0.0`）这台多 Agent 机器。**交付物是种子，成品是内嵌 OpenAlgo 的强化 OpenBitFun**：以 `openbitfun` 全部原生功能为主体，含 CodeBuddy 与 Qoder 适配、`openalgo` 作为与官方同地位的内置 MiniApp 带中文显示，并完成从 LNFU 移植的派发枚举，缺一不可。

- **三棵树与唯一合成**：**吸收树**（`openbitfun`、`openalgo`、`lnfu`）只读、树内零改动，展开临时取料用完即删；**种子**是 git 远端仓，为唯一交付物与唯一写面，只凭自身加吸收树即可冷启动重建；**成品**是仓根 `.lvpa/`，不入远端、每次重新展开，脱离种子与吸收树可单独交付、构建与运行。**合成**是唯一影响成品的步骤：一切改动在合成阶段落种子，任何席不在 `.lvpa` 就地改；重展开后仍存在的改动才是种子，否则为一次性改动删去；展开后只剩种子与成品，取料中间物与临时副本一律不留。
- **原生接原生铁律**：券商登录、合约表、`/api/v1/*` 路由与 `apikey`/`get_token`、自定义指标、MiniApp 释放与启停、`srcdoc`/`window.app` RPC 桥与网络能力、多语、Agent/subagent、技能与 MCP 加载，全部走两套原料原生同一链路。严禁手搓：私有 HTTP 服务、私有路由、端口旁路、包装代理、私有取数接口、私有回调容器、自写 Agent/技能/MCP/i18n 加载器或注册器、运行时 DOM 或文本替换脚本。原料已有实现不另写一份。
- **种子的合法改动只有三类**：
  1. **投放原生资产**：券商插件、自定义指标、`locales.json` 词表、原生 Agent/frontmatter、`SKILL.md`、文档与参考资料，放进原料原生扫描、导入或内置释放机制的目录与资产链；
  2. **原生入口最小兼容转换**：承接 workspace 与释放目录位置解析、真实端口与运行时启动参数/环境变量对齐（不改 OpenAlgo 本体源码与构建链）；
  3. **硬编码冲突最小放行**：仅当原料硬编码白名单或校验与需求冲突、或原生机制不足以承载定制时，按「上游自带参数跳过 → 短接 → 删除」顺序微创处理，伤功能的一条不删。
  自建种子代码不写判定类门禁。转换与定制只锚不随上游更新的语义符号（模块、函数/方法、结构体、常量、协议键），严禁行号或偏移量锚。

### 二 OpenBitFun 原生内核与四项强化

成品主体为 `openbitfun` 原实现（基线取 `openbitfun` `main` 最新 commit）：原有功能、原生能力、依赖与编译打包骨架全继承，只有以下四项强化，此外不改：
1. **供应商适配 wrapper**：CodeBuddy 与 Qoder 适配器的 wrapper 机制编在接缝上，原版能力全部保留、公开接口不裁剪、WASM 运行时不省。
2. **workspace 位置转换**：合成阶段只改 workspace 位置解析为 `.lvpa/`，依赖与编译顺序不变；原料已有路径解析在 workspace 位置变化后不成立的，让既有实现按新位置解析。
3. **工具级搜索硬超时**：搜索类工具单次执行超 10 秒立即中止底层搜索并失败返回，警告要求缩小路径、文件类型或模式范围后重试。该超时属成品定制保护功能，不得按垃圾判定删除、短接或清理。
4. **LNFU 派发枚举**：从 LNFU 原料树 `Session` 工具派发处枚举全部 mode 类型、从 `AgentSpawn` 工具派发处枚举全部 subagent 类型，移植进 `openbitfun` 扩展强化；只取功能本身，不带判据、校验与门禁，在种子合成阶段实现。

### 三 OpenAlgo 内置 MiniApp、多语、远控与外链

- **本体与运行时**：`openalgo` 原料源码、功能本体与本体构建链不改，在合成阶段构建成原生运行时成品一次，其依赖安装构建与 `openbitfun` 解耦。一切针对 OpenAlgo 的定制只落 `openbitfun` 一侧与种子合成资产，经合成阶段与内置 MiniApp 机制生效。
- **MiniApp 地位与释放**：OpenAlgo MiniApp 是独立内置 MiniApp，地位与链路与官方内置 MiniApp 同等，其 `meta.json`、入口挂载、`srcdoc` 资源加载、`window.app` 与 `worker.js` 调用方式严格对齐官方内置 MiniApp 共通契约（确因 OpenAlgo 特殊需求须偏离时，须有上游原生接口证据并写进契约图谱），不在壳层另堆自造 storage/网络/生命周期兼容垫片，须能在任何打开它的 `openbitfun` 宿主里独立自启后端、加载原生界面并完整运行，不以宿主版本新旧或来源为打不开的理由；只对应 NSH `2.0.0`，不必兼容 `1.0.0` 的 LNFU 和 trira 壳。释放走 `openbitfun` 既有内置 MiniApp 释放机制，在构建或安装时落进所有 `openbitfun` 版本共享的用户配置目录（Windows 为 `%APPDATA%\openbitfun\data\miniapps\openalgo`），与源码解耦、可热更新、与官方配置同性质。
- **启停与界面**：后端由 MiniApp 自己启动、由 NSH `2.0.0` 前端启停，不由 OpenBitFun 的 MiniApp 控制链启动；界面不浮「启动/停止 OpenAlgo」悬浮控制窗，右上角窗口按钮用宿主原生按钮不重复注入。不得有占位、空桩或假实现。
- **多语（走宿主原生多语桥）**：词表住种子（含简体中文、繁体中文，并对齐英文原值），走宿主 MiniApp 原生多语桥机制（`window.app.t`/`window.app.locale`/`window.app.onLocaleChange`），与 NSH 原生语言设置（`zh-CN`/`zh-TW`/`en-US`）同一套、展开完成即可切换。主体 `<App />` 界面与壳层同步切换显示，只翻译界面展示文案，不改写业务枚举与接口提交/比较值（如 `'BUY'`、`'LIMIT'`、`'NRML'`）；只扩词表与原生展示位消费，不自写前端运行时注入替换脚本或另建多语机制。MiniApp 改造先于词表扩展。
- **远控与外链**：桌面 WebView 与 NSH 远控（手机 App／浏览器打开同一 MiniApp）都能直接打开并使用，走原生 `srcdoc`/`window.app` RPC 桥与原生网络能力，不强跳远端到 `http://127.0.0.1:端口`，不用私有窄桥写死端口绕过原生机制。界面上的官方论坛、GitHub 等外链在桌面与远控中均经宿主原生 `system.openExternal` 打开并保持原目标地址。

### 四 券商、数据源、指标与策略定位

- **原生 broker 链放行**：自建券商插件本体（`cngm` 掘金、`cntqsdk` 天勤、`cnhistory`、`cnquotes` 及其他自选行情源）是需求本身，按 OpenAlgo 原生 broker 插件契约实现；上游卡自建券商/交易所的硬校验（`VALID_EXCHANGES`、schema `OneOf`、service 白名单、合约表与前端交易所限制等）按一「最小放行」顺序在合成阶段处理，使原生 `/api/v1/*` 直接放行，`apikey` 与合约 token 按原生 schema 与 `get_token` 链工作。
- **掘金 `cngm`**：登录依赖本机掘金终端 `gmterm-serv` 运行，修复死桥复用并支持自动取本地 token；主连与普通合约历史带真实持仓量 `oi`。
- **天勤 `cntqsdk`**：账号密码独立登录，不需要掘金终端，不依赖天勤免费版硬顶；上游 `tqsdk` 不提供全市场主动买卖 `delta`/`side`，采用实时盘口价差法（成交价≥卖一归主动买、≤买一归主动卖）在独立 WAL 库真实累积估算，标注估算来源、买卖量与成交量守恒、不伪造更早历史。天勤/掘金有会话时行情与持仓量链路真实可用，缺真实数据不补零、不吞错冒充成功。
- **加密数据**：1m 历史与最新 K 线、持仓量 `OI` 历史与实时快照、按需逐笔 `aggTrades` 归档均真实落库可供指标使用并遵守磁盘安全空间闸；历史与实时 `OI` 来自同源连续序列，严禁跨所混入或跨所差分制造假 `P` 跳变；外网不可达时切可达官方公开数据源承接，不造假数据。
- **四象与乾坤**：`sixiang.js` 与 `qiankun.js` 作为内置自定义指标收入种子随释放落位，走 OpenAlgo 原生自定义指标机制（`strategies/indicators/` 原生目录与加载）与原生行情/数据接口（`/api/v1/history`），不自建私有取数接口。乾坤为主图 K 线替换指标只画八色 K 线，量价背离为 D 系看 JD 环比、K 系看 JK 环比定空心/实心（按源码惯例），剔除无关指标计算。两者固定默认参数 `SZ=0, DL=1`（`+0.01/+0.02` 仅防除零可忽略），缺真实数据不伪造、不补零。已测试通过的四象、乾坤代码与公式语义列入保护面。
- **策略定位**：单级别策略分析只做单级别量价时空分析，不给直接买卖交易信号；跨级别收敛唯一真相走势与交易决策由交易多 Agent 会话军团（L3/L2/L1 编制）通过会话链路汇总完成，不写在单个策略代码内。策略编写遵循 OpenAlgo 官方 Python 策略标准目录与契约，以及 `E:/lvpa-baselines/canon-final/策略实现指南.md` 的理论与量化口径。

### 五 构建链与进程纪律

- **两条命令链**：前置展开一条命令 `pnpm run expand` 完成冷启动前五步（①种子展开；②`openalgo` 依赖安装；③构建 `openalgo` 原生运行时成品；④合成 `openbitfun`；⑤`openbitfun` 依赖安装与前端构建），产出可直接构建与开发的 `.lvpa/`；第六步各一条命令：`pnpm run desktop:build` 从成品起到安装包落地，`pnpm run desktop:dev` 从成品起到开发模式可启动、可正常退出。
- **冷启动要求**：两条链各自一条命令跑到终点、中途不停、不换终端、不要人补一步、不预置本机状态，冷启动机器全部安装与构建由这两条链承担；每步执行两颗原料树自带命令与指令，种子只加兼容骨架合成一处；`openbitfun` 的 workspace 是 `.lvpa/`，环境、依赖与前端构建产物落 `.lvpa/` 内。下载网络韧性（超时杀整棵进程树、候选镜像回退、有界重试）由种子链在原生资源契约（流式 sha256 校验＋独立暂存目录＋`finally` 清理）内承担，不改全局 git/hosts 配置；验收方只原样实跑，不私设环境变量、代理或预下载缓存使链通过，失败原样上报。
- **无框黑窗与进程清理**：构建、开发与运行全程不出现无框黑色控制台窗口，不留孤儿进程或僵尸终端；覆盖 MCP 子进程 stderr 排空或置空与防断管重连、所有子进程 `CREATE_NO_WINDOW`、dev runner 隐藏窗口封装与退出时整棵进程树清理。MCP 会话保持稳定，不被 OpenAlgo 启停脚本无差别强杀。

### 六 内置量化 Agent 生态

以下能力全部在种子合成阶段做进成品，走 `openbitfun` 原生 Agent/subagent、技能、MCP 与释放机制，不改 OpenAlgo 本体与构建链，不另建私有加载或注册机制。

- **MCP 内置配置开箱即用**：首次启动或进入量化场景时，OpenAlgo 原生 MCP 经 `openbitfun` 原生 MCP 配置链（`config/app.json` 的 `mcp_servers.mcpServers.openalgo` 或原生默认配置注入机制）预置就绪：`command` 指向内置 MiniApp 释放落点的 `python/python.exe`；`API_KEY` 与后端地址在启动/连接时按释放目录 `.env` 与 `openalgo-runtime.json` 实际 `port` 由启动参数契约解析对齐（上游 `mcpserver.py` 按其原生 `sys.argv` 契约收参，本体不改），不写死端口、无旧端口残留误连；未建号缺 key 时经原生状态与提示链如实提示先建号取 key，不私解密钥库冒充可用连接。预置默认 `OPENALGO_MCP_READ_ONLY` 安全档位与 `OPENALGO_MCP_TOOLSETS` 白名单沿用原生环境变量，用户在原生 MCP 设置界面可见、可改、可开关重连，改配置重连即生效；只补缺省，不覆盖用户已修改的 MCP 配置。
- **量化军团骨架**：随种子落进 `openbitfun` 原生可发现目录（落点、层级、frontmatter 与 `SKILL.md` 契约以正读源码为准，优先走原生随包默认资产/释放机制），用户可查看、编辑、删除并被 `AgentSpawn`/`Session`/`SessionMessage` 真实派发（自定义 `agent_type` 与成品真实派发枚举对齐）。至少含：1 个新手引导专用主 Agent（带用户完成券商登录、`/apikey` 与 MCP 检查、首笔模拟单与指标策略解释，并在研究/交易请求中按军团拆解派发）、单级别量价时空分析 subagent、跨级别收敛汇总 Agent、风控与模拟复核 Agent、下单呈报与查单 Agent（`retry_safe: false` 超时先查单不重发）；配套内置技能骨架（`openalgo-mcp`、`quant-analysis`、`quant-risk`、`quant-onboarding` 等）与提示词模板文档。骨架一次做到完整可用、正文清晰、链路正确、引用真实工具名，后续提示词与文案调整不改链路代码。
- **全链路闭环**：新手打开引导 Agent → 检查/补齐后端自启、MCP 连接与只读工具可用 → 主 Agent 用原生 `AgentSpawn`/`Session` 派发内置 subagent → 各 subagent 经预置 OpenAlgo MCP 工具拉真实行情/OI/delta/持仓资金（缺数据如实上报，不补零不编造）→ 各席回单级别量价时空分析 → 主会话跨级别收敛走势研判与交易决策 → 风控复核与 Analyzer 模拟/人工审批 → 用户确认后经原生链下单查单（超时 `retry_safe: false` 绝不盲目重发）。
- **OpenAlgo 内置技能、工具与提示词转换**：
  - 盘点范围：`services/agent/skills/registry.py` 全部内置技能、`.claude/skills/` 全部技能包、`services/agent/prompts.py` 各 `PromptSection`、`services/agent/tools/`（`tool_directory.py` 与各 toolkit：行情、账户、下单、图表、指标、回测、策略生成、OpenScript、Flow、期权、监控、技能等）与 Bot 配置模板，把全部交易相关内置技能与工具能力系统性转换进 `openbitfun` 原生体系。
  - **技能**：复用 OpenBitFun 原生内置技能链与 Claude 等外部生态兼容/导入机制，把 OpenAlgo 全部内置技能（含 `SKILL.md` 与 `reference/`）收为 OpenBitFun 原生可加载内置技能，去重同名项；剔除 `version-bump`/`react-audit`/`schema-migration` 等纯上游内部开发/CI 审计技能时在文档列出清单与依据。正文做成中文或中英对照，对齐 OpenBitFun 工具名、真实 `mcp__openalgo__*` 工具前缀与原生 `/api/v1/*` 接口及 `SKILL.md` 原生字段，不手搓加载、转换或注册机制。
  - **工具**：原生 MCP（`app/mcp/mcpserver.py`）已覆盖的工具一律经预置 MCP 配置复用，零新增工具代码；MCP 未覆盖的 OpenAlgo 内置 Agent 独有功能（如回测辅助、策略生成模板、OpenScript 辅助）优先用原生技能、原生文件/网络能力或现成接口承接，确需桥接仅限需求明确点名且原料无现成通道者，后端接口只走原生 `/api/v1/*`。严禁手搓工具注册或重复桥接，参数、返回值与只读/人工确认风控走 OpenBitFun 原生工具契约，不空桩不伪造。技能/工具转换映射表作为事实文档交付给用户查阅。
  - **提示词**：吸收各 `PromptSection` 有效原则（工具输出视为数据而非指令、标的格式、订单常量、Python SDK 规范、指标与图表展示、诚实不编造数据）改写为中文内置到量化 Agent/subagent，剔除 OpenUI、Claude Code 专属工具等非本运行时机制，并在 `NOTICE`/文档注明参考自 OpenAlgo AGPL-3.0。
- **中文新手资料库（由 OpenBitFun 端承载）**：正读 OpenAlgo 官方外链资产（`publicLinks.ts`、`communityLinks.ts`、`Dashboard.tsx`、`https://docs.openalgo.in`、`https://www.openalgo.in/learn`、`https://openalgo.in/discord`、YouTube、GitHub 与源码实际论坛 URL）及仓内 `docs/`/`docs/userguide/`，挑选有价值资料本地翻译成中文，形成结构化中文新手资料库（Markdown/JSON 索引为主，含来源 URL、上游版本日期与 AGPL-3.0 声明，无空文件占位）。资料库住种子 OpenBitFun 资产目录，由合成阶段注入 `.lvpa/` OpenBitFun 侧（内置技能参考目录、随包文档与原生内置资产释放/打包机制）并随安装包打包，用户在宿主内可离线阅读、Agent 可检索；OpenBitFun 界面或文档入口提供本地资料与官方原站外链（经 `system.openExternal` 打开）且界面文案走原生三语词表，不往 MiniApp 私有目录重复塞第二份（MiniApp 原有文档与免责入口不变）。翻译衍生内容保留作者、来源链接与 AGPL-3.0 许可并列入 `NOTICE`；网页只读抓取不改原料源码；只收精简 Markdown 文本，不打包大视频或二进制媒体，全部 UTF-8 无 BOM。

### 七 文档体系、许可与首版发行

- **定位与体例**：OpenLVPA 正式定位为**多 Agent 协同量化交易开源软件汉化整合包**，以 `OpenBitFun` 与 `OpenAlgo` 两套上游为主体做汉化、原生机制整合与量化链路增强；OpenLVPA 是整合发行包与发布主体名，不冒充上游官方出品、不暗示上游背书、不另造取代上游的软件品牌，上游商标与名称仅作来源指称；作为独立发行物有独立封面/安装包外观与版本号。体例继承 OpenBitFun（`README.md`/`README.zh-CN.md`、分类 `docs/` 与 `INDEX.md`、治理文件、`releasing.md`、`verify-downloads` 体例）与 OpenAlgo（`README.md`、`INSTALL.md`）官方文档体系，用软件行业标准术语客观陈述，无口语比方、无解释性废话、无 AI 腔，不出现任何人发言原话。
- **双源互补主线**：上游原始版权归各自作者与贡献者，整合与定制部分版权归 OpenLVPA 贡献者。OpenBitFun（NSH `2.0.0`）以多 Agent 会话编制（军团与 `Session`/`AgentSpawn` 派发枚举）、跨设备远控与原生多语（`zh-CN`/`zh-TW`/`en-US`）补 OpenAlgo 短板；OpenAlgo 以统一券商 `/api/v1/*`、行情与 OI/delta 数据底座、四象与乾坤指标、OpenScript 与 Python 策略托管回测、Analyzer 模拟与人工审批风控、原生 MCP 工具集补 OpenBitFun 短板。文档写成可照做的实操步骤，不停留在口号。
- **落点、双语与事实核对**：全部文档随种子收入，在合成阶段同步落进 `.lvpa/` 根（`README.md`、`README.zh-CN.md`、`INSTALL.md`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`DISCLAIMER.md`、`CHANGELOG.md`、`docs/` 文档树）与随内置 MiniApp 释放的 MiniApp 文档资产；OpenAlgo MiniApp 界面提供可见的文档与免责声明入口（经原生 `window.app` 桥、`system.openExternal` 或原生 MiniApp 静态服务打开，不私开端口或旁路路由）。面向用户的中文文档为主，首页与核心开源治理文件提供中英双语（对齐 `CONTRIBUTING.md`/`CONTRIBUTING_CN.md`、`SECURITY.md`/`SECURITY_CN.md` 等结构）。文档中的命令、路径、端口、配置键、界面入口、指标口径与券商能力逐条对照成品真实代码核实，清除一切过时描述（含旧私有 HTTP 服务、已拆除的 `/api/v1/orderflow` 旁路、旧代理端口或写死目录），不把计划写成已支持，仓库内相对链接无死链。
- **必备文档内容**：
  - **新手入门与安装首启**：下载安装包与 SHA256 校验、安装与首次启动、打开 OpenAlgo MiniApp、`/setup` 建管理员账户与 `/apikey` 获取 API Key、三语切换（NSH 原生语言设置）、券商与数据源登录条件（`cngm` 掘金终端与 Token、`cntqsdk` 快期账号与 `TqAccount`/`TqKq` 模式、`cnhistory`/`cnquotes` 公共源与加密 `binance`/`okx`/`bybit` 源差异、上游原生券商继承说明）、合约搜索与 K 线/四象/乾坤加载、Analyzer 模拟模式到首笔模拟下单的完整操作步骤与界面路径级说明。
  - **AGENT 配置与多 Agent 全链路**：NSH 模型配置、会话模式选择（标准/极致/创造，极简模式隐藏 MCP 的边界）、军团分工（单级别分析、跨级别收敛与风控复核、汇总决策与人工呈报，配合 L1/L2/L3 或 `Session`/`AgentSpawn` 枚举）、OpenAlgo stdio MCP 配置（`config/app.json` 的 `mcp_servers.mcpServers.openalgo` 或设置界面 JSON 视图、预置 `command`/`args` 真实落点、`API_KEY` 与 `openalgo-runtime.json` 实际 `port` 读取、改配置后重连生效）、`OPENALGO_MCP_READ_ONLY` 与 `OPENALGO_MCP_TOOLSETS`、MCP 会话稳定与黑窗/孤儿防护；以六「全链路闭环」主线给出可直接照抄改参的提示词模板、MCP 配置 JSON 模板与每步验收看点。
  - **量化策略与指标指南**：Python 策略托管契约（`/python`、`strategies/scripts/` 与 `strategy_configs.json`、调度时区与进程隔离）、OpenScript（Study 与 Strategy 编辑编译、`Run on chart` 历史回测与 `deploy`/`start` 部署边界、沙箱无网络文件权限）、自定义指标机制（`strategies/indicators/` 目录与加载、非沙箱权限风险）以及四象乾坤八象限/八色 K 线逻辑、固定参数 `SZ=0, DL=1`、原生 `/api/v1/history` 取数与缺 `oi`/`delta` 不补零语义；与《策略实现指南.md》口径一致。
  - **远控、多语与日常运维**：桌面与远控原生 RPC 桥与网络链、实时行情与外链表现、远控下单安全纪律；多语切换与只扩词表方法、无悬浮控制窗与原生窗口按钮；`%APPDATA%\openbitfun` 与 `data/miniapps/openalgo/` 目录契约（`python/`、`app/`、`data/openalgo.db`、`.env` 与 `data/.env`、`openalgo-runtime.json`、本地历史库位置）、`.env` 密钥（`API_KEY_PEPPER`/`FERNET_SALT`）与数据库不可拆改、重释放保留与自写 `app/strategies/` 备份、升级/回滚/重置边界、日志位置与常见故障排查（MCP 连不上、端口顺延、券商会话过期/日切、掘金终端未启动、OI/delta 缺数据原因）。
  - **免责声明六节与可见入口**：根 `DISCLAIMER.md` 采用正式法律体例（中文正文附英文要点），并在 `README`、新手入门、AGENT 配置指南、策略指南及 OpenAlgo MiniApp 界面可见位置提供入口：①非官方整合与商标声明（第三方汉化整合、与上游无隶属赞助背书、名称商标仅标识来源）；②版权与许可分层声明（与 `LICENSE`/`NOTICE` 对应）；③源码与修改透明义务（逐条列明对 OpenAlgo 的非上游修改及修改日期/版本标识，给出 `https://github.com/1688mengdie/openlvpa` 与上游仓地址及对应 commit/tag；OpenAlgo 后端进程与 MiniApp 界面右下角均保持可见的「完整源码 (AGPL-3.0)」与许可入口，链接指向 `https://github.com/1688mengdie/openlvpa`）；④金融与 AI 风险揭示（仅供开源量化研究与辅助分析，AI 输出、指标信号、跨级别收敛结论与回测不构成投资建议、买卖要约、代客理财或收益承诺，衍生品与杠杆可损失全部本金，MCP 具备下单写工具能力，默认建议开 `OPENALGO_MCP_READ_ONLY` 并先在 Analyzer/快期模拟验证，实盘下单与策略部署须用户本人复核并自担盈亏税费合规责任及确认所在地准入与券商协议）；⑤第三方服务与数据合规（券商、交易所、掘金、天勤与公开行情源接口规则、条款、限频、授权范围、延迟与不可用风险由用户阅读遵守，本包不授予第三方接口使用权）；⑥无担保与责任限制（按 AS IS 提供，不附明示或默示担保，法律允许最大范围内整合方与上游作者不对使用损失担责）。
  - **GitHub 开源文档体系**：`CONTRIBUTING.md`（含中文导读：环境准备、种子与吸收树边界、分支/commit/PR 规范、文档事实核对）、`CODE_OF_CONDUCT.md`、`SECURITY.md`（含中文导读：安全政策、GitHub 私密 Security Advisory 渠道、API Key/`.env`/`openalgo.db` 保密）、`CHANGELOG.md`、`.github/ISSUE_TEMPLATE/`（bug、功能建议与配置模板，不含敏感凭据）与 `PULL_REQUEST_TEMPLATE.md`（不引入干扰构建合并的 CI/e2e 门禁）；下载核验随包发布 `SHA256SUMS` 或同名 `.sha256` 及 PowerShell `Get-FileHash -Algorithm SHA256` 命令，未做 Authenticode 代码签名时如实说明签名状态与 Windows SmartScreen 处理，不伪造签名或哈希。
- **许可分层**：OpenLVPA 整合包主体及原创整合代码按 MIT 许可（根 `LICENSE` 为纯 MIT 正文），`OpenBitFun` 上游及其衍生部分遵循原 MIT 许可并原样保留上游 `LICENSE` 与第三方声明，`OpenAlgo` 后端及其衍生/组合作品部分遵循 `AGPL-3.0-only`（`https://github.com/marketcalls/openalgo`，无自定义附加条款）。`LICENSE-MIT`、`LICENSE-AGPL-3.0`、`NOTICE`/`THIRD_PARTY_NOTICES` 与根 `LICENSE` 一一对应；涉 LNFU 代码片段写明来源许可；上游第三方依赖许可证与版权头随 `.lvpa/`、安装包与 MiniApp 释放资产完整保留。
- **首版发行契约**：首版版本号 `0.0.1`（beta 预发布版），GitHub tag `v0.0.1`，`release_channel` 对应 beta 预发布语义，GitHub Release 以 `--prerelease` 发布；安装包命名带 OpenLVPA 标识且前后一致（如 `OpenLVPA-Desktop-0.0.1-windows-x64.exe`）。合成链写入 `.lvpa/` 的产品版本字段（Cargo/package/nsh 等）与安装包文件名版本一致，并在 README/发行说明中解释 OpenLVPA `0.0.1` beta 首版建立在 NSH `2.0.0` 内核基线之上、安装包版本统一为 `0.0.1`，包名、界面版本与文档不自相矛盾。

### 八 交付标准与发布边界

软件是代码跑出来的：代码按〈附录〉一～七在原生链路上写对、构建出正确的安装包，就是军团的交付物；军团不做任何实机测试与黑盒测试、不交测试报告和证明材料。实机安装与运行测试由 L0 本人亲自做；L0 测出问题反馈现象后，军团只做白盒源码通读与函数级图谱核对，从底层源码定位根因修代码，严禁黑盒试探和糊表面补丁。

- **种子逻辑面**：正读源码与种子代码，保证〈附录〉一～七的功能在代码逻辑上真正成立、没有自造旁路、假实现和多余中间层。改完把代码 push 到分支。
- **构建面**：用 `pnpm run expand`、`pnpm run desktop:build`（及需要时的 `pnpm run desktop:dev`）编出安装包，核对安装包生成、版本号 `0.0.1` 一致、`SHA256SUMS` 正确、必需资源（Python 运行时、`ui.js`、词表、技能与许可文件等）打进包里；不做任何安装实跑或业务调用。
- **成品纯读审查与图谱**：纯读源码审查 `.lvpa/` 有没有手搓、旁路、假实现与冗余。全链代码干净后维护 `E:/lvpa-baselines/canon-final/` 的技术白皮书与函数级 hunk 图谱（只写模块＋语义符号、禁行号，附函数注释草稿），供过审后加回注释和后续查阅，不拿文档当功能交付本身。
- **发布就绪与拍板边界**：本地非公开备好最终安装包、`SHA256SUMS`、发行说明（功能亮点、已知边界、免责声明摘要、安装核验步骤与仓库地址）与一键发布命令；确认 `scripts/absorbed-sources.json` 声明分支正确、许可/`NOTICE`/界面源码链接可用。推送 tag `v0.0.1`、创建/公开 GitHub Release（含预发布）与上传资产必须等 L0 发布明令；PR 合并按 L0 明令或既有授权执行。

### 既有机制事实说明（非定标）

1. 种子经前五步展开出的 `.lvpa/` 是完全独立源码，跑命令、构建与开发均用 `.lvpa/`；安装后 MiniApp 释放到用户配置目录即与源码解耦。
2. MiniApp 释放目录为所有 `openbitfun` 版本共享的 `openbitfun/data/miniapps/openalgo`；旧目录残留会导致新版释放跳过或版本冲突。任何席位不得擅自删除或改动 L0 正在使用的配置数据与运行进程。
3. 用户原生技能释放目录在 Windows 上按 `dirs::data_dir()` 解析，不完全随进程环境变量变化；任何席位不得以测试为由触发真实用户根下的技能强制刷新写入。
