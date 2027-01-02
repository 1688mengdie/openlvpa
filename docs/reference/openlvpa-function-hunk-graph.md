# OpenLVPA 函数级 hunk 语义图谱与注释草稿

本图谱对应种子 commit `e826a6043a7daaea19a96cfa0c42ccdb3c8b3aff`（分支 `fix/47-miniapp-i18n-coverage`，含 #47 MiniApp 多语覆盖与后端启停实例归属收口）。条目按文件相对路径与语义符号定位，不使用行号或字节偏移量。代码条目附预写代码注释草稿（`//` 或 `#`），供后续验收通过后照图加回种子自有代码；纯上游继承原样文件与纯配置、文档资产以资产或配置说明列明，不强塞代码注释。

## A 展开构建链、配置与 rewrite 接缝引擎

### package.json :: scripts.expand
- 归类：定制
- 原生锚点：种子自有合成入口，承接上游 openbitfun package.json scripts 的 pnpm 命令转发契约
- 注释草稿：
  ```js
  // 声明前置展开命令，转交 node scripts/run-chain.mjs expand 执行吸收源克隆、载荷构建、接缝合成与依赖和前端构建。
  ```

### package.json :: scripts."desktop:build" / scripts."desktop:dev"
- 归类：定制
- 原生锚点：上游 openbitfun package.json scripts."desktop:build" 与 scripts."desktop:dev"
- 注释草稿：
  ```js
  // 声明桌面安装包构建与开发模式入口，均转交 scripts/run-chain.mjs 在成品仓根 .lvpa/ 内调用对应上游 pnpm run 命令。
  ```

### package.json :: name / private
- 归类：定制
- 原生锚点：种子自有 Node 包标识（private 防止误发布）
- 注释草稿：
  ```js
  // 将种子根声明为私有包 openlvpa，使其 scripts 字段可通过 pnpm run 解析，不作为独立 npm 包发布。
  ```

### scripts/absorbed-sources.json :: projects
- 归类：定制
- 原生锚点：上游 GitHub 仓库 GCWing/BitFun 与 marketcalls/openalgo 的 main 分支
- 资产/配置说明：声明两颗吸收源（id、url、branch）及成品仓内落点 product：openbitfun 落 `.`（镜像仓根），openalgo 落 `openalgo`；可选 commit 字段由 sync-upstream.mjs 支持固定提交。

### scripts/absorbed-sources.mjs :: REPOSITORY_ROOT
- 归类：转换
- 原生锚点：种子仓库根路径（支持 OPENLVPA_REPO_ROOT 环境变量覆盖）
- 注释草稿：
  ```js
  // 解析种子仓根绝对路径：优先采用环境变量 OPENLVPA_REPO_ROOT，否则取本脚本所在 scripts/ 目录的上一级目录。
  ```

### scripts/absorbed-sources.mjs :: DECLARATION_PATH / SHAPE_PATH / SEAMS_PLACE
- 归类：定制
- 原生锚点：种子自有配置 scripts/absorbed-sources.json、crates/wiring/shape/chain.json 与 crates/seams/ 目录
- 注释草稿：
  ```js
  // 集中定位吸收源声明、链形状卡和种子接缝 crate 目录三个固定路径。
  ```

### scripts/absorbed-sources.mjs :: SERIES_MECHANISM / PAYLOAD_MECHANISM
- 归类：定制
- 原生锚点：上游 openbitfun Cargo workspace 与 openalgo Python 载荷两种承接形态
- 注释草稿：
  ```js
  // 区分产品落点是否为 `.`：`.` 走 Cargo workspace 源码镜像合成，其余子目录走 Python 运行时载荷构建。
  ```

### scripts/absorbed-sources.mjs :: BUILTIN_ASSETS_PLACE / SEED_BUILTIN_ASSETS
- 归类：转换
- 原生锚点：上游 src/crates/contracts/product-domains/src/miniapp/builtin/assets 与种子 crates/seams/edge/assets/openalgo
- 注释草稿：
  ```js
  // 记录上游内置 MiniApp 资产目录的相对段序列与种子侧 OpenAlgo MiniApp 资产源目录，供落位时拼接。
  ```

### scripts/absorbed-sources.mjs :: PRODUCT_PLACE / WORK_PLACE
- 归类：转换
- 原生锚点：crates/wiring/shape/chain.json 中的 products 与 work 命名项
- 注释草稿：
  ```js
  // 以中文名称 `成品仓` 与 `中间区` 索引链形状卡，统一推导 .lvpa 与 .work 的位置。
  ```

### scripts/absorbed-sources.mjs :: CARRIED_DIRECTORIES / hiddenFromWalk
- 归类：转换
- 原生锚点：上游仓与中间克隆树中不应进入成品的 .git、.github、node_modules、__pycache__、.venv
- 注释草稿：
  ```js
  // 列出拷贝吸收树时需排除的目录名，并按路径分段判断给定路径是否命中这些目录。
  ```

### scripts/absorbed-sources.mjs :: readJsonIn
- 归类：转换
- 原生锚点：Node fs.readFileSync 与 JSON.parse 读取种子声明或形状卡
- 注释草稿：
  ```js
  // 读取指定路径文本并解析 JSON，解析失败时抛出带文件路径和原始原因的错误。
  ```

### scripts/absorbed-sources.mjs :: declaration / absorbedProjects
- 归类：转换
- 原生锚点：scripts/absorbed-sources.json 的 projects 数组
- 注释草稿：
  ```js
  // 读取吸收源声明文件并返回 projects 列表，作为克隆与镜像展开的输入清单。
  ```

### scripts/absorbed-sources.mjs :: mechanism / compiledProjects / seriesHome
- 归类：定制
- 原生锚点：吸收源声明中 product 字段（`.` 对应 Cargo workspace 主仓）
- 注释草稿：
  ```js
  // 按 project.product 判定承接机制，筛出需做源码镜像的 Cargo workspace 项目，并找出 product 为 `.` 的主仓项目。
  ```

### scripts/absorbed-sources.mjs :: crateCard / adapterCrates
- 归类：转换
- 原生锚点：crates/seams/ 下各子目录 Cargo.toml 的 [package] name（排除含 [workspace] 的目录）
- 注释草稿：
  ```js
  // 扫描 crates/seams 一级子目录，逐行解析 Cargo.toml 的 [package] name，跳过含 [workspace] 表的独立工具 crate（如 lvpa-rewrite），返回名称与相对路径列表。
  ```

### scripts/absorbed-sources.mjs :: landAdapters
- 归类：转换
- 原生锚点：上游 MiniApp 内置资产目录与 src/crates/assembly/core/builtin_skills 目录，以及 Cargo workspace 成员路径 crates/seams/*
- 注释草稿：
  ```js
  // 把各适配器 crate 拷入成品仓对应 crates/seams 子目录（排除 assets/openalgo 与 assets/builtin_skills），再将 edge/assets/openalgo 拷入内置 MiniApp 资产目录、将 builtin_skills 各技能目录拷入上游核心 crate 的 builtin_skills 目录，返回已落位清单。
  ```

### scripts/absorbed-sources.mjs :: shape / placeAt / statedPlace
- 归类：转换
- 原生锚点：crates/wiring/shape/chain.json 的 products 与 work 项
- 注释草稿：
  ```js
  // 合并形状卡的 products 和 work 列表并按 name 查找对应 at 相对路径，拼接种子仓根得到绝对路径；未声明的名称抛错。
  ```

### scripts/absorbed-sources.mjs :: productRoot / workPath / takeRoot / mirrorRoot
- 归类：转换
- 原生锚点：形状卡成品仓（.lvpa）与中间区（.work）落点
- 注释草稿：
  ```js
  // 推导成品仓根、中间区根及其子路径、吸收源在中间区的克隆目录（takeRoot）和成品仓内镜像目录（mirrorRoot）。
  ```

### scripts/absorbed-sources.mjs :: segmentsOf / seamRoot
- 归类：转换
- 原生锚点：跨平台相对路径规范化与 product 为 `.` 的成品根
- 注释草稿：
  ```js
  // 将任意分隔符路径拆成非空且非 `.` 的路径段数组；seamRoot 返回 openbitfun 主仓在成品仓中的镜像根（即 productRoot()）。
  ```

### scripts/absorbed-sources.mjs :: layFresh
- 归类：转换
- 原生锚点：Node fs.cpSync 递归拷贝契约与吸收树只读边界
- 注释草稿：
  ```js
  // 先递归删除目标路径再重建父目录，从源路径拷贝新鲜副本；默认过滤 CARRIED_DIRECTORIES，支持调用方追加 filter 与 verbatimSymlinks 选项。
  ```

### scripts/absorbed-sources.mjs :: landTreeCards
- 归类：转换
- 原生锚点：上游 openbitfun 顶层目录树、种子 PRODUCT_DOCS、scripts/release-notes/0.0.1.md 与 docs/ 目录
- 注释草稿：
  ```js
  // 将各 Cargo workspace 吸收树中间克隆的顶层条目（跳过携带排除项）覆盖拷入成品仓，复制存在的根级文档与发行说明及 docs 文档树，最后调用 applyReleaseMetadata 同步首版发行元数据。
  ```

### scripts/absorbed-sources.mjs :: RELEASE_VERSION / PRODUCT_DOCS
- 归类：定制
- 原生锚点：〈附录〉六首版发行契约版本号 0.0.1 与根级双语治理/许可文档清单
- 注释草稿：
  ```js
  // 固定首版版本号为 0.0.1，并列出需从种子同步进成品仓根目录的 README、安装、治理、许可与 NOTICE 文件。
  ```

### scripts/absorbed-sources.mjs :: applyReleaseMetadata
- 归类：定制
- 原生锚点：上游 .release-please-manifest.json、scripts/set-build-version.mjs 的 setBuildVersion 与版本正则、scripts/package-desktop-nsh-windows.mjs 的 buildWindowsInstaller 调用
- 注释草稿：
  ```js
  // 将 .release-please-manifest.json 根版本改为 0.0.1；放宽 set-build-version.mjs 主版本非零限制后调用 setBuildVersion 写入 Cargo 等版本字段；在 package-desktop-nsh-windows.mjs 中将安装包 identity 覆盖为 fileStem/displayName 均为 OpenLVPA，并在生成安装包后写出 SHA256SUMS 文件。
  ```

### scripts/run-chain.mjs :: EXPAND / hasIscc
- 归类：定制
- 原生锚点：展开命令名与 Inno Setup 6 ISCC.exe 标准安装路径及 PATH
- 注释草稿：
  ```js
  // 定义 expand 子命令常量；hasIscc 依次检查 ISCC_PATH 环境变量、ProgramFiles、LOCALAPPDATA 和 PATH 各目录中是否存在 ISCC.exe。
  ```

### scripts/run-chain.mjs :: runChain
- 归类：定制
- 原生锚点：上游 pnpm run desktop:build / desktop:dev 命令链与种子 expand 入口；Inno Setup winget 包 JRSoftware.InnoSetup
- 注释草稿：
  ```js
  // 清理 SSL_CERT_FILE 后调用 layToolchain 准备 Node/Rust/uv/MSVC 环境并回写 process.env；expand 直接执行 compose 完成前五步，其余入口先按 .lvpa/package.json 对齐 pnpm 版本，desktop:build 设置 OPENBITFUN_RELEASE_CHANNEL=beta 并在缺 ISCC 时用 winget 静默安装 Inno Setup 6，最后在 .lvpa/ 中以隐藏窗口方式运行 pnpm run 目标命令。
  ```

### crates/wiring/shape/chain.json :: products / work
- 归类：定制
- 原生锚点：成品仓 `.lvpa/`（镜像仓根，不入远端）与合成中间区 `.work`
- 资产/配置说明：声明链形状落点：`成品仓` 指向 `.lvpa`，`中间区` 指向 `.work`；由 absorbed-sources.mjs 读取解析，避免在脚本中散落硬编码目录名。

### crates/seams/rewrite/Cargo.toml :: [package] / [workspace] / [dependencies]
- 归类：定制
- 原生锚点：独立 Rust 工具 crate lvpa-rewrite 与 toml_edit 0.22
- 资产/配置说明：声明合成期重写工具包 lvpa-rewrite（edition 2021、不发布），以空 [workspace] 表使其脱离吸收树 Cargo workspace 独立编译，仅依赖 toml_edit 0.22 保留格式修改 TOML。

### scripts/seams.mjs :: SEAM_CARD / REWRITE_CRATE / BINARY
- 归类：定制
- 原生锚点：种子接缝卡 crates/wiring/seams.json 与重写工具 crates/seams/rewrite
- 注释草稿：
  ```js
  // 定位接缝卡与 lvpa-rewrite 工具源码目录，并按当前平台确定可执行文件名 lvpa-rewrite.exe 或 lvpa-rewrite。
  ```

### scripts/seams.mjs :: EDGE_CRATE / EDGE_MEMBER / QODER_CRATE / CODEBUDDY_CRATE / CODEBUDDY_MEMBER
- 归类：转换
- 原生锚点：种子 crates/seams/edge、qoder-adapter、codebuddy-adapter crate 名与上游目录布局
- 注释草稿：
  ```js
  // 定义需要接入上游 Cargo workspace 的扩展 crate 包名（lvpa_edge、lvpa-qoder-adapter、lvpa-codebuddy-adapter）及其在成品仓内的成员路径常量。
  ```

### scripts/seams.mjs :: CARD / AGENT_SDK / AGENT_SDK_CARD
- 归类：转换
- 原生锚点：上游根 Cargo.toml 与 third_party/agent-sdk/Cargo.toml
- 注释草稿：
  ```js
  // 定位成品根 Cargo 清单和上游内嵌 agent-sdk 工作区清单路径。
  ```

### scripts/seams.mjs :: pathDependency / WORKSPACE_DEPENDENCIES
- 归类：转换
- 原生锚点：上游根 Cargo.toml 与 third_party/agent-sdk/Cargo.toml 的 [workspace.dependencies] 表
- 注释草稿：
  ```js
  // 生成指向种子 crate 的相对 path 依赖声明；WORKSPACE_DEPENDENCIES 列出需写入根与 agent-sdk 工作区依赖表的 wasmi 0.31.2、getrandom 0.2、lvpa_edge、lvpa-qoder-adapter 与 lvpa-codebuddy-adapter。
  ```

### scripts/seams.mjs :: PROVIDERS_MEMBER / landEdgeDependency
- 归类：转换
- 原生锚点：上游 Cargo.toml [dependencies] 表及 providers、services-integrations、assembly/core、apps/desktop 成员清单
- 注释草稿：
  ```js
  // 生成 TOML 修改项列表，将 lvpa_edge 以 workspace = true 接入 providers、services-integrations、assembly/core 与 apps/desktop 的 dependencies，并将两个适配器 crate 接入 providers 的 dependencies。
  ```

### scripts/seams.mjs :: carryRewrite / buildRewrite
- 归类：转换
- 原生锚点：Rust cargo build --manifest-path 构建契约
- 注释草稿：
  ```js
  // 将种子 crates/seams/rewrite 干净拷贝到中间区 tools/rewrite 避免在种子侧生成 target，并在该目录以独立 CARGO_TARGET_DIR 执行 cargo build，返回调试二进制路径。
  ```

### scripts/seams.mjs :: laidRewrite
- 归类：转换
- 原生锚点：中间区一次性重写工具缓存
- 注释草稿：
  ```js
  // 缓存已构建的 rewrite 工具路径；仅当缓存为空或二进制不存在时才重新拷贝源码并编译，供一次合成内复用。
  ```

### scripts/seams.mjs :: landMembersCard / landWorkspaceDependencies
- 归类：转换
- 原生锚点：上游 Cargo.toml [workspace] members 数组与 [workspace.dependencies] 表
- 注释草稿：
  ```js
  // 把 adapterCrates() 发现的种子 crate 生成 workspace.members append 项，并将 WORKSPACE_DEPENDENCIES 转成 workspace.dependencies set 项。
  ```

### scripts/seams.mjs :: seamRows / seamChanges
- 归类：转换
- 原生锚点：lvpa-rewrite 读取的 JSON 变更卡 { changes: [...] } 契约
- 注释草稿：
  ```js
  // 合并依赖接线、工作区依赖与成员追加三类 TOML 变更行，写入中间区 changes.json 供重写二进制读取。
  ```

### scripts/seams.mjs :: applySeams
- 归类：定制
- 原生锚点：上游 Cargo.toml 工作区成员表、接缝卡 crates/wiring/seams.json、lvpa-rewrite apply 与成品 http.rs 常量契约
- 注释草稿：
  ```js
  // 确保 rewrite 工具已编译，生成 changes.json 后执行 lvpa-rewrite apply 把接缝卡语句与 Cargo 清单修改一次性落到 .lvpa 成品仓源码。
  // standRun(rewrite, ['apply', ...]) 完成后立即同步调用 materializeMiniAppFramePage()，把 ui-loader.js 接缝中的两个占位常量替换为成品 src/crates/adapters/obp/src/server/http.rs 中的真实 CSP 与 HTML。
  ```

### scripts/sync-upstream.mjs :: PAYLOAD_ID / MIRROR_PREFIXES / GIT_NET_ARGS / ATTEMPTS_PER_CANDIDATE / SHA_PATTERN
- 归类：定制
- 原生锚点：吸收源声明中 openalgo id 与 GitHub 官方 URL、Git HTTP/1.1 网络传输参数
- 注释草稿：
  ```js
  // 固定载荷项目 id 为 openalgo，配置 GitHub 加速镜像前缀、Git HTTP/1.1 低速超时参数、每候选地址重试次数和 40 位十六进制提交哈希校验式。
  ```

### scripts/sync-upstream.mjs :: dropDir
- 归类：转换
- 原生锚点：Node fs.rmSync 递归强删目录与重试参数
- 注释草稿：
  ```js
  // 以 recursive/force 和最多 10 次重试删除指定目录，用于清理克隆目标或失败残留。
  ```

### scripts/sync-upstream.mjs :: runGit
- 归类：转换
- 原生锚点：Git CLI 子进程契约与无黑窗（windowsHide）进程纪律
- 注释草稿：
  ```js
  // 以隐藏窗口、禁止终端交互提示方式 spawn git，收集末尾 32KB stdout/stderr；超时（默认 30 秒）时 Windows 用 taskkill /T /F 杀整棵进程树、其他平台杀进程组，退出码非零或超时时 reject 详细错误。
  ```

### scripts/sync-upstream.mjs :: parseLsRemote
- 归类：转换
- 原生锚点：git ls-remote 输出的 `<sha>\t<ref>` 行格式
- 注释草稿：
  ```js
  // 逐行解析 ls-remote 输出，返回精确匹配目标 ref 且符合 SHA_PATTERN 的小写提交哈希；无匹配返回 null。
  ```

### scripts/sync-upstream.mjs :: githubApiHead
- 归类：转换
- 原生锚点：GitHub REST API GET /repos/{owner}/{repo}/commits/{branch}
- 注释草稿：
  ```js
  // 从 project.url 解析 owner/repo，以 15 秒超时请求 GitHub commits API 获取分支最新 sha；非 GitHub URL 返回 null，HTTP 非成功状态抛错。
  ```

### scripts/sync-upstream.mjs :: authoritativeCommit
- 归类：转换
- 原生锚点：上游声明 branch/commit 与 git ls-remote / GitHub commits API
- 注释草稿：
  ```js
  // 解析吸收源权威提交：若声明 commit 先校验格式并直接采用，否则要求非空 branch，重试 git ls-remote 后回退 GitHub API 解析 refs/heads/<branch>；全部失败时汇总原因抛错，绝不退回本地缓存头。
  ```

### scripts/sync-upstream.mjs :: candidateUrls / checkedHead
- 归类：转换
- 原生锚点：GitHub 官方克隆地址与镜像前缀，及 git rev-parse HEAD
- 注释草稿：
  ```js
  // 为 GitHub URL 生成官方优先、镜像在后的候选地址序列；checkedHead 在目标目录执行 git rev-parse HEAD 返回小写提交哈希。
  ```

### scripts/sync-upstream.mjs :: cloneSource
- 归类：转换
- 原生锚点：git clone --depth 1 --single-branch 与 fetch/checkout 指定提交契约
- 注释草稿：
  ```js
  // 先解析期望权威提交，按候选 URL 各重试指定次数：清空目标目录后浅克隆声明分支，若 HEAD 不等于期望提交则按提交 fetch 并 detached checkout，复核 HEAD 严格一致后返回 { at, head, url }；每次失败清理目录，全部失败抛错。
  ```

### scripts/sync-upstream.mjs :: take / ensureTrees
- 归类：转换
- 原生锚点：中间区吸收树克隆目录 .work/<project.id>
- 注释草稿：
  ```js
  // 在中间区根目录下克隆全部或尚不存在的吸收树；ensureTrees 仅对 takeRoot 不存在的项目调用 take 补拉。
  ```

### scripts/sync-upstream.mjs :: landPayload / landSeams
- 归类：定制
- 原生锚点：openalgo-payload.mjs 的依赖/运行时构建函数、landAdapters/applySeams 接缝函数与 inlineOpenAlgoMiniAppBundle
- 注释草稿：
  ```js
  // 按冷启动顺序编排载荷与接缝落地：landPayload 先在 OpenAlgo 源码安装独立 Python 依赖并构建原生运行时，landSeams 再落适配器、应用 Cargo/源码接缝卡并内联 OpenAlgo MiniApp 前端产物。
  ```

### scripts/sync-upstream.mjs :: expand
- 归类：定制
- 原生锚点：〈附录〉三前置展开①种子展开、②openalgo 依赖安装、③构建 openalgo 原生运行时、④合成 openbitfun
- 注释草稿：
  ```js
  // 确保吸收树就绪后删除并重建成品仓 .lvpa，依次执行 landTreeCards 铺源码与文档、landPayload 构建 OpenAlgo 载荷、landSeams 合成 openbitfun 接缝。
  ```

### scripts/sync-upstream.mjs :: installProductDependencies
- 归类：转换
- 原生锚点：上游 openbitfun package.json 的 pnpm install --frozen-lockfile 与 desktop-nsh:web 脚本
- 注释草稿：
  ```js
  // 在成品仓根以隐藏窗口依次执行 pnpm install --frozen-lockfile 和 pnpm run desktop-nsh:web，完成第⑤步 openbitfun 依赖安装与前端构建。
  ```

### scripts/sync-upstream.mjs :: sweepWork / compose
- 归类：定制
- 原生锚点：〈附录〉一展开完只剩种子与成品，吸收树与取料中间物一律不留
- 注释草稿：
  ```js
  // compose 依次执行 expand、layDeclaredPackageManager 对齐 pnpm 版本、installProductDependencies 完成前五步并返回载荷 id，finally 中调用 sweepWork 删除整个中间区 .work（成功或失败均清理吸收树与中间物）。
  ```

### scripts/target-dir.mjs :: LAID / SEPARATOR / laidOnPath
- 归类：转换
- 原生锚点：Windows PATHEXT 可执行扩展与 PATH/Path 分隔符契约
- 注释草稿：
  ```js
  // 定义各平台命令扩展名候选（Windows 下 pnpm 优先 .exe/.cmd，其余含 .bat 与空扩展）和 PATH 分隔符；laidOnPath 在 Windows 且命令不含路径分隔符时遍历 PATH 返回首个实际存在的带扩展可执行文件路径。
  ```

### scripts/target-dir.mjs :: runFile / WORD / word / line
- 归类：转换
- 原生锚点：Windows cmd.exe /d /s /c 调用 .cmd/.bat 批处理的引号规则
- 注释草稿：
  ```js
  // 判断解析后的命令是否为 .cmd/.bat；按安全字符白名单决定参数是否加双引号，当可执行路径本身加引号时把整行再用双引号包住以兼容 cmd /c 外层剥离。
  ```

### scripts/target-dir.mjs :: MADE_BY_PNPM / MADE_BY_CARGO / MADE_BY_RUSTUP / TOOLCHAIN_CHANNEL
- 归类：定制
- 原生锚点：上游 pnpm 包管理器与 Rust stable 工具链名称
- 注释草稿：
  ```js
  // 定义 pnpm、cargo、rustup 工具标识与默认 stable 工具链通道常量，供工具链探测与安装逻辑引用。
  ```

### scripts/target-dir.mjs :: READ_ON_PATH / READ_ON_RUSTUP / MADE_BY_UV / UV_BIN
- 归类：定制
- 原生锚点：cargo、rustup、uv 可执行文件名与 ~/.local/bin 落点
- 注释草稿：
  ```js
  // 按平台声明 cargo 与 rustup 的探测文件名，并固定 uv 安装目录为用户主目录下 .local/bin。
  ```

### scripts/target-dir.mjs :: UV_RELEASE_URL / RUSTUP_INIT_URL / RUSTUP_INIT_FILE / RUSTUP_SCRIPT_URL / RUSTUP_SCRIPT_FILE
- 归类：定制
- 原生锚点：astral-sh/uv GitHub Releases 最新版 API 与 rustup 官方安装脚本地址
- 注释草稿：
  ```js
  // 记录在线获取 uv release 资产清单和 rustup-init（Windows exe / Unix sh）所需的官方 URL 与本地临时文件名。
  ```

### scripts/target-dir.mjs :: uvLay
- 归类：定制
- 原生锚点：单次 Node 进程内 uv 就绪状态缓存
- 注释草稿：
  ```js
  // 缓存 layUv 已完成安装或确认可用的布尔状态，避免同一次展开中重复查询或安装 uv。
  ```

### scripts/target-dir.mjs :: packageManagerAt
- 归类：转换
- 原生锚点：上游 package.json 的 packageManager 字段（如 pnpm@<version>+sha512...）
- 注释草稿：
  ```js
  // 读取指定目录 package.json 的 packageManager 字段，以正则拆出包管理器名称与版本（去掉 + 后校验哈希后缀），无声明返回 null。
  ```

### scripts/target-dir.mjs :: withLaidPath / raisedPath
- 归类：转换
- 原生锚点：进程环境 PATH 或 Path 键（保留原有大小写键名）
- 注释草稿：
  ```js
  // 把指定目录前置到环境变量 PATH（若环境仅有 Path 则写 Path）生成新环境对象；raisedPath 在该目录已存在于 PATH 时返回 null 避免重复前置。
  ```

### scripts/target-dir.mjs :: pnpmStands
- 归类：转换
- 原生锚点：pnpm --version 输出契约
- 注释草稿：
  ```js
  // 执行 pnpm --version 并比较输出是否严格等于 packageManager 声明的版本；执行失败或版本不符返回 false。
  ```

### scripts/target-dir.mjs :: rustupHome / toolchainRoot / toolchainNames / isDeclaredToolchain / toolchainBins
- 归类：转换
- 原生锚点：RUSTUP_HOME 环境变量（默认 ~/.rustup）与 toolchains/<name>/bin 目录布局
- 注释草稿：
  ```js
  // 解析 rustup 主目录与 toolchains 目录，列出已安装工具链名称，筛选 stable 及其主机三元组变体并返回其中真实含 cargo 可执行文件的 bin 目录列表。
  ```

### scripts/target-dir.mjs :: declaredToolchainBins / allToolchainBins
- 归类：转换
- 原生锚点：rustup 已安装工具链目录集合
- 注释草稿：
  ```js
  // declaredToolchainBins 仅返回按名称排序的 stable 工具链 bin 路径；allToolchainBins 先列 stable 变体再列其余工具链，供查找 cargo/rustup 二进制。
  ```

### scripts/target-dir.mjs :: cargoHomeBin / laidByToolchain
- 归类：转换
- 原生锚点：CARGO_HOME 环境变量（默认 ~/.cargo/bin）与 rustup 工具链 bin 目录
- 注释草稿：
  ```js
  // 定位 cargoHomeBin；laidByToolchain 对 cargo 或 rustup 优先从已装工具链 bin 或 CARGO_HOME/bin 中找出真实存在对应可执行文件的目录并前置到 PATH。
  ```

### scripts/target-dir.mjs :: answers / rustupStands / cargoStands / uvStands
- 归类：转换
- 原生锚点：rustup/cargo/uv 的 --version 退出码契约
- 注释草稿：
  ```js
  // 通过 laidOnPath 解析命令后用 spawnSync 隐藏窗口执行指定参数，无启动错误且退出码为 0 视为可用；三个包装函数分别探测 rustup、cargo 与 uv。
  ```

### scripts/target-dir.mjs :: fetchTo
- 归类：转换
- 原生锚点：Node fetch 下载响应与 fs.writeFileSync
- 注释草稿：
  ```js
  // 下载指定 URL 到目标文件路径，自动创建父目录；HTTP 状态非成功时抛出带状态码的错误，成功返回写入路径。
  ```

### scripts/target-dir.mjs :: wordOf / UV_ARCH_WORDS / UV_SYSTEM_WORDS / onlyAsset / releaseAssets / uvArchive
- 归类：转换
- 原生锚点：GitHub Releases API assets[].name 与 uv 发布包命名（<arch>-<platform>.zip/.tar.gz）
- 注释草稿：
  ```js
  // 维护 uv 架构（x64/arm64）与平台三元组映射；releaseAssets 临时下载 release.json 到中间区并在读取后删除，onlyAsset 要求按条件过滤后恰剩一个资产，uvArchive 据此选出匹配当前平台与架构的唯一 uv 压缩包。
  ```

### scripts/target-dir.mjs :: unpackArchive
- 归类：转换
- 原生锚点：PowerShell Expand-Archive 与 tar -xf 解压命令
- 注释草稿：
  ```js
  // 创建目标目录后，.zip 包用 powershell.exe -NoProfile -NonInteractive 调 Expand-Archive 解压，其余压缩包在目标目录执行 tar -xf 解压。
  ```

### scripts/target-dir.mjs :: envelopedContent / plantInto
- 归类：转换
- 原生锚点：压缩包常见单层顶层目录包裹结构与目标安装目录
- 注释草稿：
  ```js
  // 若解压目录下只有一个子目录则返回该内层目录作为内容根，否则返回解压目录本身；plantInto 将内容根下所有条目递归复制进目标主目录。
  ```

### scripts/target-dir.mjs :: NODE_VERSION / NODE_HOME / nodeStands
- 归类：定制
- 原生锚点：Node.js v22.24.0 发行包与固定安装目录 ~/.openlvpa/node
- 注释草稿：
  ```js
  // 固定内置 Node 版本为 22.24.0、安装目录为用户主目录 .openlvpa/node；nodeStands 检查该目录 node 可执行文件存在且 --version 输出严格等于 v22.24.0。
  ```

### scripts/target-dir.mjs :: layNode
- 归类：转换
- 原生锚点：https://nodejs.org/dist/ 官方 Node 发行包
- 注释草稿：
  ```js
  // 把 NODE_HOME 前置到 PATH 后若已有匹配版本 Node 直接返回环境；否则按平台与架构拼包名下载到系统临时目录，解压铺入 NODE_HOME，清理临时目录并复核版本，失败抛错。
  ```

### scripts/target-dir.mjs :: VS_COMPONENT / msvcVcvars
- 归类：转换
- 原生锚点：Microsoft.VisualStudio.Component.VC.Tools.x86.x64 与 vswhere.exe / vcvars64.bat
- 注释草稿：
  ```js
  // 通过 vswhere.exe 查找安装了 VC Tools 的最新 Visual Studio 实例路径，并验证其 VC/Auxiliary/Build/vcvars64.bat 存在，找不到返回 null。
  ```

### scripts/target-dir.mjs :: layMsvc
- 归类：转换
- 原生锚点：Visual Studio 2022 BuildTools winget 包与 vcvars64.bat 环境导出
- 注释草稿：
  ```js
  // 非 Windows 直接返回原环境；Windows 下若无 vcvars64.bat 则用 winget 静默安装 VS 2022 BuildTools（VCTools 工作负载），随后运行 vcvars64.bat && set 捕获全部环境变量合并返回（清理原 PATH 大小写键并写入导出环境）。
  ```

### scripts/target-dir.mjs :: layToolchain
- 归类：定制
- 原生锚点：rustup toolchain install stable 与 cargo/uv/MSVC/Node 冷启动工具链契约
- 注释草稿：
  ```js
  // 依次确保 rustup 可用、已装 stable 工具链（缺失则 rustup toolchain install stable）且 cargo 可运行，再就绪 uv、Node 22.24.0 与 MSVC 编译环境，返回合并后的完整环境对象供全流程子进程使用。
  ```

### scripts/target-dir.mjs :: layDeclaredPackageManager
- 归类：转换
- 原生锚点：成品仓 package.json packageManager 字段与 npm install -g --prefix
- 注释草稿：
  ```js
  // 读取 .lvpa/package.json 声明的 pnpm 版本，若当前环境 pnpm 版本不一致则用 npm 将其全局安装到内置 NODE_HOME 前缀目录。
  ```

### scripts/target-dir.mjs :: layRustup
- 归类：转换
- 原生锚点：rustup-init.exe -y --no-modify-path 与 sh rustup-init.sh -y
- 注释草稿：
  ```js
  // 先将 CARGO_HOME/bin 前置到 PATH，若 rustup 已可用直接返回；否则把官方 rustup 安装器下载到中间区，按平台静默执行安装并在 finally 删除安装器，最后复核 rustup 可运行。
  ```

### scripts/target-dir.mjs :: layUv
- 归类：转换
- 原生锚点：astral-sh/uv 最新 release 压缩包与 ~/.local/bin 落点
- 注释草稿：
  ```js
  // 已缓存就绪或 ~/.local/bin 下 uv 可运行时直接置位返回；否则查询最新 release、下载匹配平台压缩包到中间区解压并铺入 UV_BIN，清理下载物与解压目录后验证 uv 可运行。
  ```

### scripts/target-dir.mjs :: uvCall
- 归类：转换
- 原生锚点：uv 的 UV_NATIVE_TLS=1、UV_LINK_MODE=copy 与 SSL_CERT_FILE 环境行为
- 注释草稿：
  ```js
  // 对非 uv 命令原样透传；对 uv 命令确保 uv 可用并注入 UV_NATIVE_TLS=1、UV_LINK_MODE=copy 且移除 SSL_CERT_FILE 后返回调用参数。
  ```

### scripts/target-dir.mjs :: program
- 归类：转换
- 原生锚点：Node 子进程 spawn/spawnSync 参数契约、Cargo PATH 提升与 NODE_OPTIONS=--use-system-ca
- 注释草稿：
  ```js
  // 统一组装子进程调用：为 cargo/rustup 提升工具链 PATH、对 uv 应用网络与链接模式参数、补加 NODE_OPTIONS=--use-system-ca；Windows 下 .cmd/.bat 包装成 cmd.exe /d /s /c 并设置 windowsVerbatimArguments，其余直接返回解析后的可执行文件与参数。
  ```

### scripts/target-dir.mjs :: statedAt / noProgram / failed
- 归类：转换
- 原生锚点：子进程 cwd、CARGO_HOME、RUSTUP_HOME、CARGO_TARGET_DIR 上下文诊断
- 注释草稿：
  ```js
  // 格式化子进程执行位置与 Cargo 相关环境值，分别生成命令无法启动（noProgram）和退出码非零（failed，附 stderr/stdout 文本）的错误消息。
  ```

### scripts/target-dir.mjs :: standRun
- 归类：转换
- 原生锚点：Node child_process.spawnSync 同步执行契约（默认缓冲 1GB）
- 注释草稿：
  ```js
  // 调用 program 解析命令后同步执行（默认 cwd 为种子根），启动错误或退出码非零时抛出带环境与输出摘要的错误，成功返回 { said, read }（said 合并 stderr/stdout，read 为纯 stdout）。
  ```

### scripts/target-dir.mjs :: run
- 归类：转换
- 原生锚点：standRun 的文本回显包装
- 注释草稿：
  ```js
  // 以 encoding=utf8 调用 standRun，把非空 said 输出到父进程 stderr 后返回执行结果，供 uv/npm 构建步骤使用。
  ```

### scripts/target-dir.mjs :: speakRun
- 归类：转换
- 原生锚点：Node child_process.spawn 异步执行契约（支持 stdio 继承与隐藏窗口）
- 注释草稿：
  ```js
  // 以 program 解析命令后异步 spawn（透传调用方 options 如 stdio: inherit、windowsHide: true），error 事件 reject 启动失败错误，close 时退出码为 0 才 resolve，否则 reject 非零退出错误。
  ```

### scripts/openalgo-payload.mjs :: stripPythonCaches
- 归类：定制
- 原生锚点：Python 嵌入运行时包瘦身（__pycache__ 与 .pyc）
- 注释草稿：
  ```js
  // 递归遍历便携 Python 目录（跳过符号链接目录），删除所有 __pycache__ 目录与 .pyc 文件，减小随安装包分发的运行时体积。
  ```

### scripts/openalgo-payload.mjs :: CUSTOM_BROKERS
- 归类：定制
- 原生锚点：〈附录〉四定制券商 id：cngm、cntqsdk、cnhistory、cnquotes 与加密 binance、okx、bybit
- 注释草稿：
  ```js
  // 声明需在 OpenAlgo 环境模板与硬校验中放行的七家定制券商标识数组。
  ```

### scripts/openalgo-payload.mjs :: mergeEnvText
- 归类：转换
- 原生锚点：OpenAlgo 上游 .sample.env 模板中的 FLASK_PORT、REDIRECT_URL、BROKER_API_* 与 VALID_BROKERS 键
- 注释草稿：
  ```js
  // 由上游 .sample.env 生成默认 .env：剔除 FLASK_PORT 与 REDIRECT_URL 固定覆盖行，把值为 YOUR_BROKER_* 的占位密钥置空，并在保留原有券商的同时追加全部 CUSTOM_BROKERS 写入 VALID_BROKERS 行。
  ```

### scripts/openalgo-payload.mjs :: installOpenAlgoDependencies
- 归类：转换
- 原生锚点：〈附录〉三 openalgo 依赖安装独立解耦与 pyproject.toml，及上游 uv python/pip install 命令
- 注释草稿：
  ```js
  // 在成品仓 resources/miniapps/openalgo/python 下用 uv 安装独立 Python 3.12，写入临时 uv-overrides.txt 锁定 protobuf/cachetools/setuptools 版本并安装上游包本体及 tqsdk 3.10.6、gm 3.0.185；随后将 cpython 版本子目录内容上提为扁平 python/、清理符号链接与缓存测试库、写出 python-path.txt 指向 python/python.exe。
  ```

### scripts/openalgo-payload.mjs :: buildOpenAlgoRuntime
- 归类：转换
- 原生锚点：OpenAlgo 上游源码树、frontend/package.json npm ci/build 与 .sample.env，及种子许可与自建 broker 资产
- 注释草稿：
  ```js
  // 把中间区 openalgo 源码排除 .git/.venv/node_modules/.env 与符号链接后拷入载荷 app/，生成默认 .env，复制 MIT/AGPL 许可与 NOTICE 并写入 OPENALGO_LICENSE.txt 说明分层与源码地址；铺入种子自建 broker 插件、应用原生数据路由补丁，以 OPENUI_TELEMETRY_DISABLED=1 执行前端 npm ci 与 npm run build 并调 buildOpenAlgoMiniAppBundle 后清理 node_modules；最后在 index.html 注入指向种子仓的「完整源码 (AGPL-3.0)」与许可入口并落 MiniApp 文档。
  ```

### scripts/openalgo-payload.mjs :: collectMiniAppDocs / landMiniAppDocs
- 归类：转换
- 原生锚点：种子根级治理/README/INSTALL/DISCLAIMER/CHANGELOG 文档与 docs/ 文档树（排除 releasing.md）
- 注释草稿：
  ```js
  // 读取种子根指定治理与说明文档及 docs 下除 releasing.md 外的全部 .md，以仓库相对路径为键（根文档为文件名，docs 下文件为 `docs/...`）写入载荷 app/docs/ 下对应相对路径，随内置 MiniApp 释放供界面文档入口访问。
  ```

### scripts/openalgo-payload.mjs :: patchOpenAlgoNativeDataRoutes（29 处 replaceOnce）
- 归类：定制
- 原生锚点：OpenAlgo utils/constants.py、services/flow_node_contracts.py、frontend/src/lib/flow/constants.ts、database/historify_db.py、utils/{broker_keys,broker_setup_guide,symbol_utils}.py、services/history_service.py、restx_api/{data_schemas,history}.py、database/{market_calendar_db,token_db_enhanced}.py、blueprints/python_strategy.py 与前端 exchanges/SymbolSearch/BrokerSelect/terminal 接缝
- 注释草稿：
  ```js
  // 内部 replaceOnce(file, from, to) 断言 from 在目标文件中精确出现一次后替换（累积同一文件多次编辑）。共 29 处 replaceOnce，严格按序执行：
  // 1–6：VALID_EXCHANGES/交易所显示名/broker_setup_guide/历史 oi 缺失保留 None 不补 0/FNO 产品与 FALLBACK 交易所白名单放行国内期货与定制源。
  // 7：services/flow_node_contracts.py DERIVATIVE_EXCHANGES 并入 SHFE/DCE/CZCE/CFFEX/INE/GFEX（default_product_for_exchange 对 DERIVATIVE_EXCHANGES 返回 'NRML'，国内期货默认 NRML 而非 MIS）。
  // 8–9：frontend/src/lib/flow/constants.ts EXCHANGES 补 SH/SZ/BJ 与 6 期货所（value 与 label 均为代码，label 代码不被 i18n 插件翻译）、DERIVATIVE_EXCHANGES 补 6 期货所（marginPositions.ts VALID_EXCHANGES 派生自 EXCHANGES 自动生效）。
  // 10–11：database/historify_db.py 从 utils.constants import VALID_EXCHANGES 并令 SUPPORTED_EXCHANGES = list(VALID_EXCHANGES)（上游注释要求与 VALID_EXCHANGES 对齐，已核实无循环 import）。
  // 12–22：交易日历、Python 策略交易所白名单、CRYPTO_BROKERS/FNO_EXCHANGES/symbol_utils/F_AND_O_EXCHANGES/token_db_enhanced/SymbolSearchDialog/terminal.ts 等既有最小放行（保持原样）。
  // 23：utils/broker_keys.py resolve 在空 stored 分支对 6 个公共/定制源（cngm、cnhistory、cnquotes、binance、bybit、okx，不含 cntqsdk）返回确定性 BrokerKeys(source='public', ..., redirect_url=default_redirect_url(broker))，_resolve_or_refuse/pin_keys_for/_commit_refusal/keys_digest 保持上游原文（不触碰 _never_expires 会话过期判定）。
  // 24：frontend/src/pages/BrokerSelect.tsx 未配置白名单按钮放行同 6 源（不含 cntqsdk，cntqsdk 走原生账号密码配置/登录入口，不塞免配置白名单）。
  // 25–29：原生 /api/v1/history 链扩展 data_type=aggTrades 参数、HistorySchema.data_type 放行、history_service.get_history 签名与透传、cnhistory hist1m aggTrades 分支（第 29 项直接复用模块顶部全局 get_auth_token_broker，无函数内局部 import 导致 UnboundLocalError）。
  // 不修改 utils/broker_keys.py _never_expires 与 utils/session.py，保持上游原生 IST 日切会话过期语义（上游自带 DISABLE_SESSION_EXPIRY 环境开关但种子不改写用户 .env 该配置），也不改 mcpserver.py 与 utils/session.py。
  ```

### scripts/openalgo-payload.mjs :: writeSeedStamp
- 归类：定制
- 原生锚点：内置 MiniApp 资产释放版本标记文件 seed-stamp.json
- 注释草稿：
  ```js
  // 对给定标签目录递归收集非 __pycache__/.pyc/seed-stamp.json 文件，按名称排序后把标签相对路径与文件内容喂入 sha256，把摘要 JSON 写入目标 seed-stamp.json 供宿主判断资产内容版本。
  ```

### scripts/openalgo-payload.mjs :: inlineOpenAlgoMiniAppBundle
- 归类：转换
- 原生锚点：上游内置 MiniApp 资产目录 style.css/ui.js 与种子前端构建产物 app/frontend/miniapp-dist
- 注释草稿：
  ```js
  // 读取前端打包生成的 app.css 追加到内置资产 style.css，用打包后的 ui.js 覆盖内置资产 ui.js，删除中间 miniapp-dist 目录，并对内置资产目录与 app 运行时目录计算哈希写入 seed-stamp.json。
  ```

### crates/seams/rewrite/src/rewrite.rs :: Seam
- 归类：定制
- 原生锚点：seams.json 中替换类 statement（file/function/head/replacement）
- 注释草稿：
  ```rust
  // 定义替换接缝结构：file 指定目标文件，function 仅作错误提示中的可选函数名上下文，head 为待匹配原文行块，replacement 为替换文本。
  ```

### crates/seams/rewrite/src/rewrite.rs :: Removal
- 归类：定制
- 原生锚点：seams.json 中删除类 statement（file/remove）
- 注释草稿：
  ```rust
  // 定义纯删除接缝结构：以 file 定位文件、以 head 作为唯一匹配的文本块删除目标。
  ```

### crates/seams/rewrite/src/rewrite.rs :: apply_removals
- 归类：定制
- 原生锚点：吸收树源码文件删除指定语句块的接缝契约
- 注释草稿：
  ```rust
  // 按文件聚合同一次调用内的删除项并在内存文本中依次用 locate 定位 head 所在行区间后清空；写回前与磁盘原文比较，仅在内容确实变化时写文件。
  ```

### crates/seams/rewrite/src/rewrite.rs :: apply_seams
- 归类：定制
- 原生锚点：按 head 行块替换源码片段并保持缩进与换行符的合成契约
- 注释草稿：
  ```rust
  // 泛型批量接缝执行器：按文件缓存内存文本，用传入的 edit 回调算出替换区间与文本，将 written_of 文本经 reindent 对齐命中首行缩进、经 with_ending 对齐原换行风格后替换原区间（空替换直接删行），最后仅把有改动的文件写回磁盘。
  ```

### crates/seams/rewrite/src/rewrite.rs :: apply
- 归类：定制
- 原生锚点：rewrite::Seam 列表到 apply_seams 的绑定
- 注释草稿：
  ```rust
  // 把 Seam 列表交给通用 apply_seams：以 one.file 取文件路径，以 locate(text, function, head) 定位替换区间，以 replacement 作为替换文本。
  ```

### crates/seams/rewrite/src/rewrite.rs :: trimmed_lines
- 归类：定制
- 原生锚点：多行锚点字符串规范化比较
- 注释草稿：
  ```rust
  // 把文本按行拆分、逐行 trim 并滤掉空行，得到用于空白无关比对的标准行序列。
  ```

### crates/seams/rewrite/src/rewrite.rs :: Line
- 归类：定制
- 原生锚点：非空行在原字符串中的字节范围记录
- 注释草稿：
  ```rust
  // 记录单个非空行的去空白内容 body 及其在原字符串中的起始字节 start 与下一行起始字节 next，供计算精确字节区间。
  ```

### crates/seams/rewrite/src/rewrite.rs :: seated_lines
- 归类：定制
- 原生锚点：split_inclusive 按换行切分并保留原字节位置
- 注释草稿：
  ```rust
  // 用 split_inclusive 遍历原文各行，跳过 trim 后为空的行，为每个非空行记录 body 与 [start, next) 字节边界。
  ```

### crates/seams/rewrite/src/rewrite.rs :: span
- 归类：定制
- 原生锚点：连续 Line 序列的字节区间推导
- 注释草稿：
  ```rust
  // 由起始索引 index 与行数 many 返回从首行 start 到末行 next 的字节区间，包含末行换行符。
  ```

### crates/seams/rewrite/src/rewrite.rs :: only
- 归类：定制
- 原生锚点：锚点文本在目标文件非空行序列中唯一命中的约束
- 注释草稿：
  ```rust
  // 将 head 规范化为非空去空白行序列并在 held 中滑动匹配，收集所有完全相等的起始索引；恰好一处时返回索引，零处或多处均返回带 head 内容的错误。
  ```

### crates/seams/rewrite/src/rewrite.rs :: indent
- 归类：定制
- 原生锚点：源码行首空格/制表符前缀提取
- 注释草稿：
  ```rust
  // 返回字符串开头连续空格与制表符组成的前缀切片，用于推导命中代码块的基准缩进。
  ```

### crates/seams/rewrite/src/rewrite.rs :: locate
- 归类：定制
- 原生锚点：seams.json 替换与删除语句的 head 唯一定位
- 注释草稿：
  ```rust
  // 对非空行序列执行 only 确保 head 全文唯一（未命中或多次命中时把 function 名附进错误信息），再用 span 取字节区间并以首行缩进作为 carry 一并返回。
  ```

### crates/seams/rewrite/src/rewrite.rs :: line_ending
- 归类：定制
- 原生锚点：CRLF 与 LF 源码文件换行风格保持
- 注释草稿：
  ```rust
  // 若命中区间以 CRLF 结尾则返回 CRLF 字符串，否则返回 LF 字符串，使替换文本沿用原文件的换行约定。
  ```

### crates/seams/rewrite/src/rewrite.rs :: with_ending
- 归类：定制
- 原生锚点：CRLF 文本规范化写入
- 注释草稿：
  ```rust
  // 当目标换行符为 CRLF 时把文本内所有 LF 替换为 CRLF，否则原样返回文本副本。
  ```

### crates/seams/rewrite/src/rewrite.rs :: reindent
- 归类：定制
- 原生锚点：接缝 replacement 多行块重缩进
- 注释草稿：
  ```rust
  // 以首行缩进和后续非空行共同前缀计算公共缩进，去掉公共前导空白后加上目标基准缩进 spaces 重新拼装各行，空行保持为空行。
  ```

### crates/seams/rewrite/src/rewrite.rs :: shared
- 归类：定制
- 原生锚点：两个字节串的最长公共前缀切片
- 注释草稿：
  ```rust
  // 逐字节比较 one 与 other 直到首个不同字节，返回 one 中对应公共前缀长度的子切片。
  ```

### crates/seams/rewrite/src/js.rs :: Insert
- 归类：定制
- 原生锚点：seams.json 与 changes 卡中的 after/insert 插入语句
- 注释草稿：
  ```rust
  // 定义插入结构：file 为目标文件，after 为定位锚点文本，insert 为可选的待插入行列表（None 表示不插入）。
  ```

### crates/seams/rewrite/src/js.rs :: apply
- 归类：定制
- 原生锚点：lvpa-rewrite 在替换/删除后执行的行后插入批处理
- 注释草稿：
  ```rust
  // 按文件缓存内存文本并依次调用 insert 应用插入项，全部处理完后与磁盘原文对比，仅写回发生变化的文件。
  ```

### crates/seams/rewrite/src/js.rs :: insert
- 归类：定制
- 原生锚点：源码锚点块之后的行插入与换行/缩进对齐
- 注释草稿：
  ```rust
  // 先用 locate 找到 after 唯一命中的字节区间与缩进，insert 为 None 时原样返回；否则把 insert 行列表拼成多行、经 reindent 与 with_ending 对齐后插入到命中区间末尾之后，若插入点前没有换行则先补一个换行。
  ```

### crates/seams/rewrite/src/main.rs :: main
- 归类：定制
- 原生锚点：lvpa-rewrite CLI 入口与进程退出码契约
- 注释草稿：
  ```rust
  // 解析命令行参数，仅接受 apply 子命令并转交本模块 apply；执行失败时向 stderr 打印 `[rewrite] <原因>` 并以退出码 1 终止。
  ```

### crates/seams/rewrite/src/main.rs :: apply
- 归类：定制
- 原生锚点：接缝卡 seams.json（crates[].crate/statements）与可选变更卡（changes）双卡格式
- 注释草稿：
  ```rust
  // 接收 2 或 3 个位置参数（成品根、接缝卡、可选变更卡）；对每个 crate 目录解析其 statements 并互斥分流为替换、remove 删除或 after 插入（after 与 head/replacement/remove 混写即报错），依次对该 crate 调用 rewrite::apply、rewrite::apply_removals 与 js::apply；若给变更卡则把带 after 的项交给 js::apply、其余交给 toml::apply。
  ```

### crates/seams/rewrite/src/main.rs :: inserted
- 归类：定制
- 原生锚点：after 插入 JSON 条目到 js::Insert 的转换
- 注释草稿：
  ```rust
  // 从 JSON 对象读取必填 file、after 字符串与可选 insert 字符串数组，构造 js::Insert。
  ```

### crates/seams/rewrite/src/main.rs :: change
- 归类：定制
- 原生锚点：TOML 修改 JSON 条目到 toml::Change 的转换
- 注释草稿：
  ```rust
  // 从 JSON 对象读取必填 file、table 字符串数组、key 字符串和 value 对象，构造 toml::Change。
  ```

### crates/seams/rewrite/src/main.rs :: keyvalue
- 归类：定制
- 原生锚点：TOML value 对象的 set 或 append 二选一契约
- 注释草稿：
  ```rust
  // 要求 value 对象中 set 与 append 有且仅有一个：set 映射为 toml::Value::Set，append 映射为 toml::Value::Append，两者皆无或并存均报错。
  ```

### crates/seams/rewrite/src/main.rs :: removal / seam
- 归类：定制
- 原生锚点：seams.json 替换与删除 statement 到 rewrite::Removal/Seam 的转换
- 注释草稿：
  ```rust
  // removal 读取必填 file 与 remove 文本构造 Removal；seam 读取必填 file、head、replacement 与可选 function 字符串构造 Seam。
  ```

### crates/seams/rewrite/src/main.rs :: Value
- 归类：定制
- 原生锚点：接缝卡 JSON 值类型（仅支持对象、数组、字符串）
- 注释草稿：
  ```rust
  // 定义卡解析器的值枚举：Text 字符串、List 值数组、Map 保留顺序的键值对数组，不支持数字或布尔字面量。
  ```

### crates/seams/rewrite/src/main.rs :: entries / looked / stated
- 归类：定制
- 原生锚点：Value::Map 字段读取与必填校验
- 注释草稿：
  ```rust
  // entries 要求值为 Map 并返回键值对切片；looked 按键名查找首个可选值；stated 在键缺失时返回带键名的错误。
  ```

### crates/seams/rewrite/src/main.rs :: text / list / listed / texts
- 归类：定制
- 原生锚点：Value 标量与数组的类型收窄辅助
- 注释草稿：
  ```rust
  // text 与 list 分别严格提取 Text 和 List（类型不符报错），listed 取出必填键对应的数组，texts 把字符串数组 Value 转成 Vec<String>。
  ```

### crates/seams/rewrite/src/main.rs :: parse
- 归类：定制
- 原生锚点：seams.json 与 changes.json 的受限 JSON 解析入口
- 注释草稿：
  ```rust
  // 创建 Reader 解析单个 JSON 值，跳过尾部空白后要求光标恰好到达末尾（不允许多余字节），否则报错。
  ```

### crates/seams/rewrite/src/main.rs :: Reader
- 归类：定制
- 原生锚点：字节切片上的受限 JSON 递归下降解析游标
- 注释草稿：
  ```rust
  // 持有原始字节切片 card 与当前读取偏移 at，为各语法解析方法提供共享游标状态。
  ```

### crates/seams/rewrite/src/main.rs :: Reader::past_blanks / take
- 归类：定制
- 原生锚点：JSON 空白跳过与单字节消费
- 注释草稿：
  ```rust
  // past_blanks 前进游标跳过 ASCII 空白字符；take 读取当前字节并前移一位，越界时返回输入中途结束错误。
  ```

### crates/seams/rewrite/src/main.rs :: Reader::value
- 归类：定制
- 原生锚点：JSON 值首字符分发（花括号、方括号、双引号）
- 注释草稿：
  ```rust
  // 跳过空白后按当前字节分派到 object、array 或 text 解析，遇到非支持字符或意外结束均报错。
  ```

### crates/seams/rewrite/src/main.rs :: Reader::object
- 归类：定制
- 原生锚点：JSON 对象的键值对与分隔符语法解析
- 注释草稿：
  ```rust
  // 消费左花括号后循环解析字符串键、冒号与值并推入键值对数组，按逗号继续或右花括号结束，空对象直接返回空 Map。
  ```

### crates/seams/rewrite/src/main.rs :: Reader::array
- 归类：定制
- 原生锚点：JSON 数组的元素与分隔符语法解析
- 注释草稿：
  ```rust
  // 消费左方括号后循环解析值，按逗号继续或右方括号结束并返回 List，支持空数组。
  ```

### crates/seams/rewrite/src/main.rs :: Reader::text
- 归类：定制
- 原生锚点：JSON 双引号字符串与反斜杠转义解析
- 注释草稿：
  ```rust
  // 要求以双引号开始并扫描至未转义的结束双引号，把中间片段经 utf8 解码并处理引号、反斜杠、斜杠、退格、换页、换行、回车、制表符及四位十六进制 Unicode 转义。
  ```

### crates/seams/rewrite/src/main.rs :: Reader::utf8 / escape
- 归类：定制
- 原生锚点：UTF-8 子切片校验与四位十六进制 Unicode 解码
- 注释草稿：
  ```rust
  // utf8 用 std::str::from_utf8 校验并转换指定字节区间为字符串切片；escape 连续读取 4 个十六进制字符拼成码点并用 char::from_u32 转为字符。
  ```

### crates/seams/rewrite/src/toml.rs :: Value / Change
- 归类：定制
- 原生锚点：Cargo.toml 键值的 set/append 修改模型
- 注释草稿：
  ```rust
  // Value 枚举表示整体覆盖（Set）或向字符串数组追加（Append）；Change 结构记录目标 Cargo 清单相对路径、表路径段数组、键名与 Value。
  ```

### crates/seams/rewrite/src/toml.rs :: apply
- 归类：定制
- 原生锚点：toml_edit::DocumentMut 保留格式批量修改与写回
- 注释草稿：
  ```rust
  // 按文件缓存解析后的 DocumentMut，依次调用 one 应用修改；最后把 DocumentMut 序列化结果与磁盘原文比较，仅在字符串不同处写回文件以保留未改部分的注释与排版。
  ```

### crates/seams/rewrite/src/toml.rs :: one
- 归类：定制
- 原生锚点：TOML 嵌套表路径解析与 Key::parse 点分隔键展开
- 注释草稿：
  ```rust
  // 从文档根表出发按 change.table 各段经 Key::parse 展开多级键路径，缺失的中间表自动补建（按原始 repr 判断是否加引号以设置 implicit 标记），若已有同名非表项则报错；最后落到目标表执行 set 或 append。
  ```

### crates/seams/rewrite/src/toml.rs :: value
- 归类：定制
- 原生锚点：toml_edit::Value 字符串解析（内联 TOML 值语法）
- 注释草稿：
  ```rust
  // 把传入字符串按 TOML 值语法解析成 toml_edit::Value（支持字符串、内联表等），解析失败抛出原值与错误原因。
  ```

### crates/seams/rewrite/src/toml.rs :: set
- 归类：定制
- 原生锚点：TOML 表键值的插入或原位覆盖
- 注释草稿：
  ```rust
  // 把文本解析为 TOML Value 并包装为 Item::Value；键已存在则原位替换其 Item，不存在则插入新键。
  ```

### crates/seams/rewrite/src/toml.rs :: append
- 归类：定制
- 原生锚点：Cargo workspace.members 等字符串数组的幂等追加
- 注释草稿：
  ```rust
  // 要求待追加文本解析为 TOML 字符串；键不存在时新建单元素数组，已存在数组时若元素已存在则直接跳过（幂等），否则继承末元素装饰格式后追加，若键存在但非数组则报错。
  ```

### LICENSE :: 纯 MIT 许可正文
- 归类：继承
- 原生锚点：上游 openbitfun MIT License 原文（保留 Copyright (c) 2026 CWing）与〈附录〉五许可分层
- 资产/配置说明：纯 MIT 许可正文（无附加条款），对应〈附录〉五“根 LICENSE 为纯 MIT 正文”与 GitHub 可识别许可要求，版权头保留上游 CWing 原文；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，GitHub 页面与整合包许可识别以此为准。

### LICENSE-MIT :: MIT 许可副本
- 归类：继承
- 原生锚点：MIT License 标准正文（与根 LICENSE 同为纯 MIT 正文）
- 资产/配置说明：随整合包与 OpenAlgo 载荷分发的 MIT 许可证文本，与 LICENSE-MIT 文件名对应供许可分层声明引用；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并由 buildOpenAlgoRuntime 拷入 MiniApp 载荷 `app/LICENSE-MIT`。

### LICENSE-AGPL-3.0 :: AGPL-3.0-only 许可正文
- 归类：继承
- 原生锚点：GNU Affero General Public License v3.0 标准正文（无第 7 节自定义附加条款）
- 资产/配置说明：OpenAlgo 后端及其衍生/组合作品的许可证正文，对应〈附录〉五 AGPL-3.0-only 分层；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并拷入 MiniApp 载荷 `app/LICENSE-AGPL-3.0`。

### NOTICE :: 版权归属、许可分层与第三方声明
- 归类：定制
- 原生锚点：上游版权与第三方许可声明及〈附录〉五、六、七许可合规条款
- 资产/配置说明：声明 OpenBitFun 上游 MIT（CWing）与 OpenLVPA 整合原创部分 MIT、OpenAlgo 后端及定制部分 AGPL-3.0-only（无附加条款）的分层，列明对应源码仓 https://github.com/1688mengdie/openlvpa、LNFU 仅作机制参考未直接复制源码、参考自 OpenAlgo services/agent/prompts.py 的原则与中文翻译资料库的 AGPL-3.0-only 来源；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并拷入 MiniApp 载荷 app/NOTICE。

### README.md :: 中文首页与双源互补总览
- 归类：定制
- 原生锚点：上游 openbitfun README 体例与〈附录〉六定位、双源互补、首版发行契约
- 资产/配置说明：以中文说明 OpenLVPA 定位、OpenBitFun(NSH 2.0.0) 与 OpenAlgo 互补关系、`expand`/`desktop:build`/`desktop:dev` 两条命令链、`OpenLVPA-Desktop-0.0.1-windows-x64.exe` 与 SHA256 核验、0.0.1 beta 基于 NSH 2.0.0 内核的版本关系、文档导航与免责/许可入口；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并经 collectMiniAppDocs 收入 MiniApp `app/docs/README.md`。

### README.en.md :: 英文首页与项目概览
- 归类：转换
- 原生锚点：上游 openbitfun README 英文结构与种子 README.md 事实
- 资产/配置说明：提供英文版项目定位、双源互补亮点、安装包快速开始、源码冷启动与第六步分叉命令、文档与许可入口；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/README.en.md`。

### README.zh-CN.md :: 简体中文首页副本
- 归类：定制
- 原生锚点：上游 openbitfun README.zh-CN.md 命名惯例与种子中文首页
- 资产/配置说明：面向中文用户的 README 简体中文版（与中文首页口径对齐，满足上游双语命名结构）；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/README.zh-CN.md`。

### INSTALL.md :: 安装、SHA256 核验与首启指南
- 归类：定制
- 原生锚点：OpenAlgo INSTALL 体例、上游安装流程与〈附录〉六新手入门契约
- 资产/配置说明：详述系统要求、SHA256SUMS/同名 .sha256 的 PowerShell 核验、未做 Authenticode 签名的 SmartScreen 说明、`/setup` 与 `/apikey`、各券商登录、四象乾坤与 Analyzer 首笔模拟单、目录备份及冷启动源码构建；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/INSTALL.md`。

### CHANGELOG.md :: 首版 0.0.1 变更记录与滚动规范
- 归类：定制
- 原生锚点：上游变更记录体例与〈附录〉六 CHANGELOG 契约
- 资产/配置说明：记录 0.0.1 首版 beta 新增能力、文档治理与安全默认，并规定版本号、tag v0.0.1 与后续滚动记录规范；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/CHANGELOG.md`。

### CONTRIBUTING.md :: 英文贡献指南（含中文导读）
- 归类：转换
- 原生锚点：上游 openbitfun CONTRIBUTING.md 体例与军团分支/commit/PR 契约
- 资产/配置说明：说明种子/吸收树/成品三树边界、冷启动命令、接缝规范、分支命名、≤72 字符带 #issue 提交格式、PR 首行 Closes 契约及文档事实核对要求；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/CONTRIBUTING.md`。

### CONTRIBUTING_CN.md :: 中文贡献指南
- 归类：定制
- 原生锚点：上游双语治理结构与种子贡献契约
- 资产/配置说明：完整中文版共建指南，对齐 CONTRIBUTING.md 的环境准备、三树边界、合成接缝规范、分支提交 PR 规范与文档核对流程；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/CONTRIBUTING_CN.md`。

### CODE_OF_CONDUCT.md :: 行为准则（中英双语）
- 归类：转换
- 原生锚点：开源社区行为准则体例与上游治理结构
- 资产/配置说明：规定社区提倡与不可接受行为、适用范围、违规报告方式及英文摘要；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/CODE_OF_CONDUCT.md`。

### SECURITY.md :: 英文安全策略（含中文导读）
- 归类：定制
- 原生锚点：上游 SECURITY.md 体例与〈附录〉六安全策略及 MCP 风险条款
- 资产/配置说明：声明支持版本、GitHub 私密 Security Advisory 漏洞上报渠道、API Key/.env/openalgo.db 保密要求、MCP 下单写工具风险与默认只读建议及披露流程；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/SECURITY.md`。

### SECURITY_CN.md :: 中文安全策略
- 归类：定制
- 原生锚点：上游 SECURITY_CN 双语结构与种子安全政策
- 资产/配置说明：中文版安全政策，覆盖支持版本、漏洞上报、密钥与本地数据库保密、OPENALGO_MCP_READ_ONLY 与 OPENALGO_MCP_TOOLSETS 安全档位及安全港；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/SECURITY_CN.md`。

### DISCLAIMER.md :: 六节法律免责声明（中文正文附英文要点）
- 归类：定制
- 原生锚点：〈附录〉六免责声明六节定标与许可分层契约
- 资产/配置说明：按正式法律体例编写六节声明：非官方整合与商标、版权许可分层、AGPL 修改与源码透明（列明合成补丁/词表修改与仓址 commit 来源）、金融与 AI 风险及 MCP 只读建议、第三方数据服务条款、AS IS 无担保责任限制，附英文要点；合成期由 absorbed-sources.mjs 的 landTreeCards 同步至成品仓 `.lvpa/` 同名路径，并收入 MiniApp `app/docs/DISCLAIMER.md` 供界面免责入口引用。

### docs/INDEX.md :: 文档分类导航索引
- 归类：转换
- 原生锚点：上游 openbitfun docs/INDEX.md 导航体例与〈附录〉六落点契约
- 资产/配置说明：汇总入门安装、AGENT 与多 Agent 军团、策略与指标、远控多语运维、发行合规五大类文档链接及合规入口提示；合成期由 landTreeCards 同步至 `.lvpa/docs/INDEX.md`，并经 collectMiniAppDocs 落入 MiniApp `app/docs/docs/INDEX.md`（保持文档内相对链接可达）。

### docs/getting-started/installation.md :: 安装与首次启动导览
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六新手入门与安装首启及首版 0.0.1/NSH 2.0.0 版本说明，讲清下载校验、SmartScreen、安装落点与 NSH 首启界面。合成期同步落 `.lvpa/docs/getting-started/installation.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/getting-started/installation.md`，随宿主释放供文档入口与离线阅读使用。

### docs/getting-started/first-run-and-apikey.md :: 首启建号与 API Key 实操
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六 OpenAlgo MiniApp 自启、`/setup` 建管理员、`/apikey` 取 Key 及安全覆盖规则。合成期同步落 `.lvpa/docs/getting-started/first-run-and-apikey.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/getting-started/first-run-and-apikey.md`，随宿主释放供文档入口与离线阅读使用。

### docs/getting-started/brokers-and-data.md :: 券商与数据源全景登录指南
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉四与六券商登录契约，区分 cngm、cntqsdk、cnhistory/cnquotes、binance/okx/bybit 与上游原生券商差异。合成期同步落 `.lvpa/docs/getting-started/brokers-and-data.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/getting-started/brokers-and-data.md`，随宿主释放供文档入口与离线阅读使用。

### docs/getting-started/indicators-and-charts.md :: 图表终端与四象/乾坤加载指南
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉四指标机制与〈附录〉六指标指南，说明 `/charts` 终端、原生 OI 指标与四象 sixiang.js、乾坤 qiankun.js 加载。合成期同步落 `.lvpa/docs/getting-started/indicators-and-charts.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/getting-started/indicators-and-charts.md`，随宿主释放供文档入口与离线阅读使用。

### docs/getting-started/paper-trading-and-analyzer.md :: Analyzer 模拟与首笔模拟下单
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六 Analyzer 模拟到首笔模拟下单及风控验证要求，给出界面、`/sandbox` 与接口操作步骤。合成期同步落 `.lvpa/docs/getting-started/paper-trading-and-analyzer.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/getting-started/paper-trading-and-analyzer.md`，随宿主释放供文档入口与离线阅读使用。

### docs/agent/model-and-modes.md :: NSH 模型配置、会话模式与军团工具契约
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六 AGENT 配置与多 Agent 全链路，说明模型配置、标准/极致/创造/极简模式边界与 Session/AgentSpawn/SessionControl 真实契约。合成期同步落 `.lvpa/docs/agent/model-and-modes.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/agent/model-and-modes.md`，随宿主释放供文档入口与离线阅读使用。

### docs/agent/agent-roles-and-prompts.md :: Agent 提示词与角色文件配置
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉七量化军团 Agent 骨架，对照内置 5 个原生 Agent frontmatter、tools 字段与放置目录优先级。合成期同步落 `.lvpa/docs/agent/agent-roles-and-prompts.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/agent/agent-roles-and-prompts.md`，随宿主释放供文档入口与离线阅读使用。

### docs/agent/openalgo-mcp.md :: OpenAlgo stdio MCP 配置全解
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六与七 MCP 内置配置契约，详述 python/python.exe、app/mcp/mcpserver.py、openalgo-runtime.json port 读取、包装器参数、只读与工具集环境变量及重连规则。合成期同步落 `.lvpa/docs/agent/openalgo-mcp.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/agent/openalgo-mcp.md`，随宿主释放供文档入口与离线阅读使用。

### docs/agent/multi-agent-trading-workflow.md :: 多 Agent 量化交易全链路实操手册
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六端到端主线，串起用户提问、军团拆解、MCP 拉真实数据、单级别量价时空分析、跨级别收敛、风控复核与下单查单（超时重试安全纪律）并给提示词模板。合成期同步落 `.lvpa/docs/agent/multi-agent-trading-workflow.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/agent/multi-agent-trading-workflow.md`，随宿主释放供文档入口与离线阅读使用。

### docs/agent/openalgo-native-conversion.md :: OpenAlgo 原生技能、工具与 Agent 转换映射表
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉七 OpenAlgo 内置技能、工具与提示词转换审核要求，列出 9 个内置技能、剔除的 14 个工程/CI 技能清单依据及 MCP 覆盖与承接映射。合成期同步落 `.lvpa/docs/agent/openalgo-native-conversion.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/agent/openalgo-native-conversion.md`，随宿主释放供文档入口与离线阅读使用。

### docs/strategy/python-strategies.md :: Python 策略托管与单级别量价时空实现指南
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉五策略编写定位与〈附录〉六量化策略指南，说明 `/python`、strategies/scripts、strategy_configs.json、进程隔离与 IST 调度时区换算。合成期同步落 `.lvpa/docs/strategy/python-strategies.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/strategy/python-strategies.md`，随宿主释放供文档入口与离线阅读使用。

### docs/strategy/openscript.md :: OpenScript 编写、回测与部署指南
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六 OpenScript 契约，覆盖版本头、Study/Strategy 骨架、Run on chart 与 deploy/start 边界及沙箱权限限制。合成期同步落 `.lvpa/docs/strategy/openscript.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/strategy/openscript.md`，随宿主释放供文档入口与离线阅读使用。

### docs/strategy/custom-indicators.md :: 自定义 JS 指标机制指南
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉四与六自定义指标原生机制，说明 strategies/indicators 目录、加载刷新、非沙箱权限风险与元数据导出契约。合成期同步落 `.lvpa/docs/strategy/custom-indicators.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/strategy/custom-indicators.md`，随宿主释放供文档入口与离线阅读使用。

### docs/strategy/sixiang-qiankun.md :: 四象 sixiang.js 与乾坤 qiankun.js 指标指南
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉四与六四象乾坤公式口径，写明固定参数 SZ=0/DL=1、原生 /api/v1/history 取数、八象限/八色 K 线逻辑与缺 oi/delta 不补零规则。合成期同步落 `.lvpa/docs/strategy/sixiang-qiankun.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/strategy/sixiang-qiankun.md`，随宿主释放供文档入口与离线阅读使用。

### docs/remote-i18n-ops/remote-access.md :: 远控与多端访问原生桥指南
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉五远控与多端打开，解释桌面 WebView 与手机/浏览器远控共用 srcdoc + window.app RPC 桥及 system.openExternal 外链行为。合成期同步落 `.lvpa/docs/remote-i18n-ops/remote-access.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/remote-i18n-ops/remote-access.md`，随宿主释放供文档入口与离线阅读使用。

### docs/remote-i18n-ops/i18n.md :: 原生多语切换与词表扩展指南
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉二与六中文显示走原生 i18n 词表条款，说明宿主原生语言接口、zh-CN/zh-TW/en-US 切换、locales.json 结构与只扩词表方法。合成期同步落 `.lvpa/docs/remote-i18n-ops/i18n.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/remote-i18n-ops/i18n.md`，随宿主释放供文档入口与离线阅读使用。

### docs/remote-i18n-ops/directories-and-backup.md :: 用户配置目录、文件契约与备份恢复
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六目录契约与既有机制事实说明，写明用户配置根 `%APPDATA%` 下 openbitfun 的 data/miniapps/openalgo 内 python、app、.env 密钥与 openalgo.db 绑定、openalgo-runtime.json、重释放保留与备份边界。合成期同步落 `.lvpa/docs/remote-i18n-ops/directories-and-backup.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/remote-i18n-ops/directories-and-backup.md`，随宿主释放供文档入口与离线阅读使用。

### docs/remote-i18n-ops/troubleshooting-and-faq.md :: 故障排查与常见问题 FAQ
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六常见故障排查条款，覆盖 MCP 连不上/工具数不符、端口顺延、券商会话过期、掘金终端未启动、OI/delta 缺数据与配置目录冲突。合成期同步落 `.lvpa/docs/remote-i18n-ops/troubleshooting-and-faq.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/remote-i18n-ops/troubleshooting-and-faq.md`，随宿主释放供文档入口与离线阅读使用。

### docs/releasing/releasing.md :: OpenLVPA 首版发布手册（0.0.1）
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六发布前检查与交付就绪契约，写明 v0.0.1 beta 预发布、OpenLVPA 0.0.1 与 NSH 2.0.0 关系、冷启动重展开检查、SHA256SUMS、发行说明与拍板发布边界。合成期同步落 `.lvpa/docs/releasing/releasing.md`（由 landTreeCards 随 docs/ 拷贝）；因属开发者发布手册，collectMiniAppDocs 特意排除 releasing.md，不收入 MiniApp 载荷文档目录。

### docs/releasing/verify-downloads.md :: 英文下载校验说明
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六 verify-downloads 与 SHA256SUMS 契约，给出英文版发行资产清单、PowerShell Get-FileHash 核验步骤及未做代码签名的 SmartScreen 如实说明。合成期同步落 `.lvpa/docs/releasing/verify-downloads.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/releasing/verify-downloads.md`，随宿主释放供文档入口与离线阅读使用。

### docs/releasing/verify-downloads.zh-CN.md :: 中文下载校验说明
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈附录〉六 verify-downloads 双语契约，给出中文版 SHA256SUMS/同名 .sha256 的 PowerShell 比对命令与签名状态说明。合成期同步落 `.lvpa/docs/releasing/verify-downloads.zh-CN.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/releasing/verify-downloads.zh-CN.md`，随宿主释放供文档入口与离线阅读使用。

### docs/reference/openalgo-broker-contracts-and-session-chain.md :: OpenAlgo 券商契约、登录会话链与 MiniApp 桥接技术说明
- 归类：转换
- 原生锚点：上游 openbitfun docs 分类体例与〈附录〉六对应章节（随种子收入、合成期落 .lvpa/docs）
- 资产/配置说明：承接〈标准〉全链路契约技术说明文档落点要求与〈附录〉四券商链路，正读源码固化 plugin.json 发现加载、登录会话与 cookie/token、数据接口及 MiniApp 桥接契约。合成期同步落 `.lvpa/docs/reference/openalgo-broker-contracts-and-session-chain.md`（landTreeCards 将种子 docs/ 整树复制到 `.lvpa/docs/`），并由 collectMiniAppDocs/landMiniAppDocs 以 `docs/` 前缀相对路径复制到内置 MiniApp 载荷 `app/docs/docs/reference/openalgo-broker-contracts-and-session-chain.md`，随宿主释放供文档入口与离线阅读使用。

## B Rust 适配器、edge 生态与 seams.json 接缝

### crates/seams/codebuddy-adapter/Cargo.toml :: [package]/[lib]/[dependencies]
- 归类：定制
- 原生锚点：种子合成成员 crates/seams/codebuddy-adapter，providers 以 lvpa-codebuddy-adapter 依赖接入
- 配置说明：
  [package] 定义 lvpa-codebuddy-adapter 独立包（version 0.3.0）；[lib] 固定 name = "lvpa_codebuddy_adapter" 与 crate-type = ["rlib"]，供合成阶段作为 path 依赖编入 third_party/agent-sdk providers。
  [dependencies] 仅引入 serde_json，不依赖宿主 crate，避免 providers 反向依赖宿主形成循环依赖；lints 沿用 workspace。

### crates/seams/qoder-adapter/Cargo.toml :: [package]/[lib]/[dependencies]
- 归类：定制
- 原生锚点：种子合成成员 crates/seams/qoder-adapter，providers 以 lvpa-qoder-adapter 依赖接入
- 配置说明：
  [package] 定义 lvpa-qoder-adapter 独立包（version 0.3.0）并作为 rlib 输出，供合成阶段编入 third_party/agent-sdk providers。
  [dependencies] reqwest 启用 json 与 rustls-no-provider、rustls 启用 ring，由 login_client 安装 ring crypto provider；wasmi 纯解释执行内嵌 WASM，getrandom 提供系统 CSPRNG，tokio 启用 rt/time 支撑独立登录运行时。

### crates/seams/edge/Cargo.toml :: [package]/[lib]/[dependencies]
- 归类：定制
- 原生锚点：种子合成成员 crates/seams/edge（lib 名 lvpa_edge），供 providers、core、desktop 接缝共用
- 配置说明：
  [package] 定义 lvpa_edge 独立库（version 0.1.0、license = "AGPL-3.0-only"、publish = false），[lib] name = "lvpa_edge" 与 crate-type = ["rlib"] 供接缝代码直接引用。
  [dependencies] 通过 path 依赖汇总 lvpa-codebuddy-adapter、lvpa-qoder-adapter 与宿主 workspace 的 openbitfun-config-contracts，并引入 reqwest(json) 与 serde_json 处理请求头、签名与配置值。

### crates/seams/codebuddy-adapter/src/lib.rs :: CODEBUDDY_HOST 与 AIConfig
- 归类：定制
- 原生锚点：third_party/agent-sdk providers openai chat builder 的 CodeBuddy host 门禁与宿主 AIConfig.custom_headers/api_key 字段
- 注释草稿：
  ```rust
  // 适配器仅携带 custom_headers 与 api_key 两个本地字段，不跨 crate 引用宿主 AIConfig，避免类型实例分裂与依赖环。
  // CODEBUDDY_HOST 与 openai chat builder 的单一值级接缝保持一致，所有定制请求头只发往该精确主机。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: CLI 伪装与 X-Stainless 常量组（CLI_VERSION / DEFAULT_* / STAINLESS_* / IDENTITY_HEADER_NAMES / HEX）
- 归类：定制
- 原生锚点：CodeBuddy 官方 CLI 2.151.0 请求头协议与 openai chat builder 值级接缝
- 注释草稿：
  ```rust
  // CLI_VERSION、DEFAULT_* 与 STAINLESS_* 集中复刻官方 CLI 2.151.0 的伪装头与遥测指纹，HEX 供随机标识编码复用。
  // IDENTITY_HEADER_NAMES 限定仅来自用户 custom_headers 的登录态身份头集合，无配置时不伪造身份头发出。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: is_codebuddy_url
- 归类：定制
- 原生锚点：third_party/agent-sdk providers openai chat builder 的 host_str() == "copilot.tencent.com" 门禁
- 注释草稿：
  ```rust
  // 精确解析 authority 并剥离 userinfo、端口与尾点后再比对 CODEBUDDY_HOST，与上游 host_str() 门禁同语义而不引 URL 依赖。
  // 避免路径或后缀域名包含字符串时的子串误判，非精确主机直接放行给原请求逻辑。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: configured_value
- 归类：定制
- 原生锚点：AIConfig::custom_headers（HashMap<String, String>）覆盖规则
- 注释草稿：
  ```rust
  // 按 ASCII 大小写不敏感查找用户 custom_headers，空串与纯空白不视为有效覆盖并返回去空白值。
  // 保证匿名默认值只在用户未显式配置非空值时生效。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: pinned_anonymous_identity / turn_state / MAX_TRACKED_TURNS / ANONYMOUS_USER_PREFIX
- 归类：定制
- 原生锚点：CodeBuddy 会话级 X-Conversation-Id 与回合级 X-Conversation-Request-ID 稳定性契约
- 注释草稿：
  ```rust
  // OnceLock 固定进程级匿名身份（anonymous_ 前缀用户 ID），避免逐请求重生成破坏后端按会话划分的统计桶；turn_state 全局互斥表按首条 user 消息指纹隔离并发会话回合态。
  // MAX_TRACKED_TURNS 配合插入序淘汰把多会话交错场景的内存占用封顶在 256 个活跃回合。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: TurnStateMap（remember / touch / evict_overflow）与 TurnState（generate）
- 归类：定制
- 原生锚点：CodeBuddy 回合级 conversation_request_id、trace_id、parent_span_id 三元组生命周期
- 注释草稿：
  ```rust
  // TurnState 把一个用户回合内重试与工具续轮的请求组 ID 和追踪组绑成一组；TurnStateMap 以首条用户消息指纹为键读写并刷新最近使用位置。
  // 超限时只淘汰最久未命中项，交错会话互不误判为新回合。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: AnonymousIdentity（generate）与随机 ID 生成（random_hex / random_request_id / uuid_v7）
- 归类：定制
- 原生锚点：CodeBuddy 官方 CLI UUIDv7 会话 ID、32 hex trace/request ID 与 anonymous_ 用户 ID 形态
- 注释草稿：
  ```rust
  // uuid_v7 生成带毫秒时间戳前缀与版本/变体位标识的 UUIDv7，random_hex 基于时间、原子计数与混合常量产生指定长度 hex，random_request_id 生成无连字符请求 ID。
  // 不引入 rand 额外依赖即可满足 CodeBuddy 网关对 ID 形态与唯一性的校验。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: first_user_message_fingerprint / codebuddy_turn_request_id / codebuddy_turn_trace / turn_state_for
- 归类：定制
- 原生锚点：send_stream_request 接缝传入的序列化 JSON request_body（messages 首条 role=="user" 项）
- 注释草稿：
  ```rust
  // 从请求体 messages 的首条 user 消息提取稳定指纹，同回合重试与工具续轮复用同一 TurnState，新用户消息开启新回合。
  // 请求体不可解析或无 user 消息时回退到进程固定匿名身份状态，保证 codebuddy_turn_request_id 与 codebuddy_turn_trace 永远返回有效值。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: codebuddy_request_headers_from / codebuddy_request_headers
- 归类：定制
- 原生锚点：third_party/agent-sdk providers openai chat builder 的 CodeBuddy 请求头接缝（edge::wire::envelope 调用）
- 注释草稿：
  ```rust
  // 以原始值参数承接宿主 custom_headers/api_key 避免依赖宿主类型，用户 custom_headers 覆盖 CLI 默认头，IDENTITY_HEADER_NAMES 登录态头仅在显式配置时注入。
  // 会话级 X-Conversation-Id 与回合级 X-Conversation-Request-ID/trace 保持稳定，X-Request-ID 与 X-Conversation-Message-ID 每次请求新生。
  ```

### crates/seams/codebuddy-adapter/src/lib.rs :: drops_degenerate_finish_reason
- 归类：定制
- 原生锚点：third_party/agent-sdk providers handle_openai_stream 中 normalized_responses 循环（接缝注入过滤）
- 注释草稿：
  ```rust
  // CodeBuddy 协议会下发空白 finish_reason 退化帧，若在宿主超时观测前不滤除会提前触发流终止判定。
  // 仅当所有 choice 的 finish_reason 均为 None 或全空白时返回 true，非空结束原因原样交还上游 handle_openai_stream。
  ```

### crates/seams/qoder-adapter/src/lib.rs :: 模块导出与 pub use（unfold_frame / UnfoldedFrame）
- 归类：转换
- 原生锚点：third_party/agent-sdk providers handle_openai_stream 接缝直接调用 lvpa_qoder_adapter::unfold_frame
- 注释草稿：
  ```rust
  // 声明 login、machine、request、response、wasm 五个内部模块并只向外重导出帧拆解接口，登录与签名细节保持 crate 内封装。
  ```

### crates/seams/qoder-adapter/src/lib.rs :: QoderSigningInput / QoderSigningInput::as_config / AIConfig
- 归类：定制
- 原生锚点：openai chat builder 传入的 model、api_key、custom_headers 值级接缝与内部 AIConfig
- 注释草稿：
  ```rust
  // 以 model、api_key、custom_headers 原始字段承接宿主配置，as_config 转为 crate 内私有 AIConfig 供签名模块读取。
  // 不跨 crate 传递宿主类型，保持适配器独立可编且不引依赖环。
  ```

### crates/seams/qoder-adapter/src/lib.rs :: 网关与内部签名头常量（QODER_GATEWAY_HOST / X_TAIJI_QODER_*）与 QoderSignedRequest
- 归类：定制
- 原生锚点：Qoder CN 网关 https://gateway.qoder.com.cn 与 Cosy 签名内部材料键载体
- 注释草稿：
  ```rust
  // QODER_GATEWAY_HOST 同时作为 URL 门禁基准与 WASM prepareInferRequest 端点；x-taiji-qoder-* 三个内部键只在进程内传递登录材料，发往网关前由 Cosy 签名头替换。
  // QoderSignedRequest 承载 WASM 产出的最终 url、Cosy 头与加密 body 交回 edge::wire::envelope。
  ```

### crates/seams/qoder-adapter/src/lib.rs :: is_qoder_url
- 归类：定制
- 原生锚点：openai chat builder 值级接缝的 Qoder 目标 URL 判定
- 注释草稿：
  ```rust
  // 剥离 scheme、userinfo、端口与路径查询后精确比对 gateway.qoder.com.cn，避免子串误判。
  // 非 Qoder 网关 URL 返回 false，使 edge::wire::envelope 原样透传其他供应商请求。
  ```

### crates/seams/qoder-adapter/src/lib.rs :: qoder_signed_request
- 归类：定制
- 原生锚点：third_party/agent-sdk providers 请求发送前的签名替换接缝（经 lvpa_edge::wire::envelope 调用）
- 注释草稿：
  ```rust
  // 调用 request::signed_request 经 WASM 完成请求签名与加密，再把结果组装为 HeaderMap（默认 Content-Type 为 application/octet-stream，未带 Accept 时补 text/event-stream）。
  // 返回的加密体与签名 URL 替换原 JSON 请求，任一签名步骤失败返回 None 由调用方走回退分支。
  ```

### crates/seams/qoder-adapter/src/login.rs :: OPENAPI_URL 与 QoderSignature / QoderSignature::to_materials
- 归类：定制
- 原生锚点：Qoder OpenAPI 端点 https://openapi.qoder.com.cn 与登录态三元组到内部材料键映射
- 注释草稿：
  ```rust
  // OPENAPI_URL 固定指向 Qoder CN 开放平台；QoderSignature 把 WASM 派生的 encrypt_user_info 与 key 连同 uid 封装后经 to_materials 转成内部 x-taiji-qoder-* 材料表。
  // 内部材料键仅作进程内传递载体，不直接作为网关请求头发出。
  ```

### crates/seams/qoder-adapter/src/login.rs :: derive_auth_fields / build_signature
- 归类：定制
- 原生锚点：Qoder WASM generate_runtime_auth_fields（输入 uid/organization_id/organization_tags/data_policy_agreed）
- 注释草稿：
  ```rust
  // derive_auth_fields 每次独立实例化 WASM，把 userinfo 中的组织与数据策略字段序列化后调用 generate_runtime_auth_fields 生成运行时认证材料并解析 JSON。
  // 任一必需字段缺失、为空或 JSON 结构不符即返回 None，由 build_signature 组装失败，不伪造签名材料。
  ```

### crates/seams/qoder-adapter/src/login.rs :: login_client / exchange_job_token / request_userinfo
- 归类：定制
- 原生锚点：Qoder OpenAPI /api/v1/jobToken/exchange 与 /api/v1/userinfo 原生登录接口
- 注释草稿：
  ```rust
  // login_client 安装 rustls ring 默认 crypto provider 后构建 reqwest 客户端；exchange_job_token 用 personal_token 换 job_token（兼容顶层 token 与 data.token），request_userinfo 携 Bearer job_token 拉取用户资料。
  // HTTP 非成功状态或响应缺 token/资料字段均如实返回 Err，不吞错构造假登录态。
  ```

### crates/seams/qoder-adapter/src/login.rs :: pat_login
- 归类：定制
- 原生锚点：Qoder PAT 登录链（exchange_job_token → request_userinfo → build_signature）
- 注释草稿：
  ```rust
  // 串起 PAT 换 job_token、拉 userinfo 提取账号 id（id 优先回退 user_id）并用 WASM 派生签名材料组装 QoderSignature。
  // 派生失败时返回空材料表，由上层 materials_for_pat 判空拒绝缓存与返回。
  ```

### crates/seams/qoder-adapter/src/login.rs :: MATERIALS_CACHE / materials_cache / materials_for_pat / run_login_blocking
- 归类：定制
- 原生锚点：request::resolve_materials 的 pt- 前缀 PAT 自动登录与材料缓存入口
- 注释草稿：
  ```rust
  // 仅接受非空 pt- 前缀个人令牌，命中进程内 MATERIALS_CACHE 直接复用，未命中经 run_login_blocking 在独立线程内建 current_thread tokio 运行时执行 pat_login，避免在已有异步运行时内嵌套 block_on 崩溃。
  // 登录线程 panic 原样 resume_unwind 传播，空材料不写入缓存也不返回可用假态，成功结果写入缓存供后续请求复用。
  ```

### crates/seams/qoder-adapter/src/machine.rs :: qoder_machine_id / machine_id_path / LEGACY_AUTH_DIR
- 归类：定制
- 原生锚点：Qoder CN CLI 机器码文件 ~/.qoder-cn/.auth/machine_id
- 注释草稿：
  ```rust
  // 读取 CLI 自有 machine_id 文件使网关侧签名校验与 CLI 同源；文件缺失或内容去空白为空时生成 UUIDv4 并尽力落盘到同一路径。
  // 读写失败不阻断当前请求签名，内存中的机器码本轮仍然可用。
  ```

### crates/seams/qoder-adapter/src/machine.rs :: home_dir / persist
- 归类：定制
- 原生锚点：用户主目录环境变量（HOME、USERPROFILE、HOMEDRIVE/HOMEPATH）与 machine_id 持久化
- 注释草稿：
  ```rust
  // 不引 dirs 依赖，依次从 HOME、USERPROFILE 或 HOMEDRIVE 加 HOMEPATH 解析用户主目录。
  // persist 自动创建父目录，写失败忽略而保留本轮内存值供后续运行重试。
  ```

### crates/seams/qoder-adapter/src/machine.rs :: new_uuid_v4 / fill_random / fill_random_fallback
- 归类：定制
- 原生锚点：RFC 4122 UUIDv4 生成与 getrandom CSPRNG 熵源
- 注释草稿：
  ```rust
  // 用 getrandom 填充 16 字节并固定 version 4 与 variant 1 位生成机器码 UUIDv4。
  // 仅当系统 CSPRNG 不可用才退到时间戳与进程号混合熵的 fill_random_fallback，保证 machine_id 流程不中断。
  ```

### crates/seams/qoder-adapter/src/request.rs :: QODER_COSY_VERSION / signature_materials / resolve_materials
- 归类：定制
- 原生锚点：Qoder Cosy 客户端版本 1.1.23 与 custom_headers 显式材料 / pt- PAT 登录材料回退链
- 注释草稿：
  ```rust
  // signature_materials 优先从用户 custom_headers 读取完整非空 uid/user-info/key 三元组，缺项时 resolve_materials 回退到 api_key 的 pt- PAT 自动登录材料。
  // 显式配置的材料不被自动登录覆盖；非 pt- 且无完整三元组时返回 None 交由上层回退普通请求。
  ```

### crates/seams/qoder-adapter/src/request.rs :: signed_request
- 归类：定制
- 原生锚点：QoderWasm::context_new 与 QoderWasm::prepare_infer_request（Qoder CN Cosy 请求封装 ABI）
- 注释草稿：
  ```rust
  // 先以 is_qoder_url 门禁目标地址并解析签名材料，再用机器码、Cosy 版本与 user_info 创建 WASM 上下文并调 prepare_infer_request 产出签名头与加密体（client_type=5）。
  // 请求模型键取 input.model 去空白、agent 参数固定 system；WASM 未返回加密 body 时保留原始字节，返回三元组交 lib.rs 组装。
  ```

### crates/seams/qoder-adapter/src/response.rs :: UnfoldedFrame（Data / Done / Skip）
- 归类：定制
- 原生锚点：third_party/agent-sdk providers handle_openai_stream 帧输入契约
- 注释草稿：
  ```rust
  // Data 携带可直接交宿主 OpenAI 解析器的 choices 载荷，Done 映射为 "[DONE]" 哨兵，Skip 表示宿主无需消费的网关控制帧。
  // 三态枚举让接缝处无需引入 Qoder 专用解析分支即可完整表达拆帧结果。
  ```

### crates/seams/qoder-adapter/src/response.rs :: is_qoder_envelope
- 归类：定制
- 原生锚点：Qoder CN SSE 二次信封特征（data: 前缀加 JSON 内 statusCode 与 body 字段）
- 注释草稿：
  ```rust
  // 只有去掉空白后带 data: 前缀且内容含 statusCode 与 "body" 字段才判定为 Qoder 信封，普通 OpenAI choices 帧返回 false。
  // 非信封帧由 unfold_frame 返回 None 原样透传，不影响其他 OpenAI 兼容供应商。
  ```

### crates/seams/qoder-adapter/src/response.rs :: unfold_frame
- 归类：定制
- 原生锚点：third_party/agent-sdk providers handle_openai_stream 的 `let raw = sse.data;` 接缝
- 注释草稿：
  ```rust
  // 解开 Qoder 外层信封取内层 OpenAI JSON 字符串；非信封或外层 JSON 解析失败返回 None 让原帧直通。
  // 非 2xx 信封以 statusCodeValue 不在 200 至 299 区间判定并原样返回 payload 供宿主既有错误分支读取；内层 [DONE] 映射 Done，空 body 返回 Skip 防宿主报畸形数据。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: EMBEDDED_WASM / QODER_AUTH_WASM / JS_REF_BASE
- 归类：定制
- 原生锚点：种子内嵌 qoder_auth_wasm_bg.wasm 与 wasm-bindgen JS 引用表基址 1024
- 注释草稿：
  ```rust
  // 编译期 include_bytes! 把官方 WASM 运行时完整嵌入二进制，不省略也不外置运行时文件；QODER_AUTH_WASM 预编译为只读 Module 供重复实例化。
  // JS_REF_BASE=1024 与 wasm-bindgen 预分配保留槽约定一致，RefTable::new 在前四个保留槽显式放入 undefined/null/true/false。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: JsValue / U8ArrayData
- 归类：定制
- 原生锚点：wasm-bindgen 在 Host 侧模拟的 JS 值类型（引用表元素）
- 注释草稿：
  ```rust
  // 以 Rust 枚举表达 Undefined/Null/Bool/Map/U8Array/Str/Function/Object，Map 拷贝持有键值使 drop_ref 释放引用后仍可读取。
  // U8Array 区分线性内存视图 MemView 与宿主 Arc<Mutex<Vec<u8>>> 缓冲 HostBuf，后者保证跨线程 Send；Function 变体仅为保留 JS 函数类型占位而标 allow(dead_code)。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: RefTable（new / alloc / free / get / get_mut）
- 归类：定制
- 原生锚点：CLI wasm-bindgen glue 的引用表分配、释放与解析语义
- 注释草稿：
  ```rust
  // 用槽位向量加空闲链表实现引用表，低于 JS_REF_BASE 的内建引用永不回收，其余引用释放后槽位压入空闲链表复用。
  // 精确对齐 wasm-bindgen glue 的引用生命周期约定，防止槽位复用错位与越界访问。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: QoderWasmHost / QoderContextPtr / PreparedRequest（含 PreparedRequest::headers）与 Send 编译期断言块
- 归类：定制
- 原生锚点：wasmi Store 宿主状态与 WASM prepareInferRequest 返回值 ABI
- 注释草稿：
  ```rust
  // QoderWasmHost 持有 RefTable、线性内存句柄与双向共享的 stack_pointer 寄存器，保证 WASM 内部栈帧调整与外层包装器读写同一栈顶；QoderContextPtr 封装不透明上下文指针。
  // 编译期 const 块内 assert_send 与 _proof 约束 QoderWasm 满足 Send，供宿主跨线程使用；PreparedRequest::headers 把签名头名经 intern_header_name 转为静态 str。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: intern_header_name
- 归类：定制
- 原生锚点：PreparedRequest::headers 的静态字符串返回契约
- 注释草稿：
  ```rust
  // Cosy 签名头名集合有界且小，用全局 INTERNED 集合保证每个不同头名只泄漏一次并复用静态引用，满足 reqwest 静态头名接口而无需 unsafe。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: QoderWasm 与 QoderWasm::instantiate
- 归类：定制
- 原生锚点：wasmi Engine/Linker 加载 qoder_auth_wasm_bg.wasm 导出符号（qodercontext_new、qodercontext_prepareInferRequest 等）
- 注释草稿：
  ```rust
  // QoderWasm 持有 Store、线性内存句柄与九个类型化导出函数句柄；instantiate 开启 fuel 计量并加两十亿 fuel 上限防宿主 shim 死循环，注册全部 wasm-bindgen 模块导入后实例化并启动，再解析内存与导出函数。
  // 每次请求或登录独立实例化 Store，避免并发调用共享线性内存互相覆盖；任一导入或导出缺失即返回 None 失败。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: QoderWasm::alloc_stack / free_stack / write_string / read_string / read_string_result / read_js_error / read_stack_i32
- 归类：定制
- 原生锚点：WASM __wbindgen_add_to_stack_pointer、__wbindgen_export2(malloc)、__wbindgen_export4(free_mem) ABI
- 注释草稿：
  ```rust
  // alloc_stack 与 free_stack 必须调用模块自身的 __wbindgen_add_to_stack_pointer 而非本地算偏移，使包装器与模块内部帧使用同一栈指针寄存器。
  // write_string/read_string 严格按 glue 的指针长度约定分配与释放线性内存，read_string_result 处理 Result<String, JsValue> 四元组 ABI 并正确释放字符串缓冲与错误引用，read_js_error 读取异常文本供诊断，read_stack_i32 读取栈槽整数。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: QoderWasm::context_new
- 归类：定制
- 原生锚点：WASM 导出 qodercontext_new（16 字节栈 scratch 返回 ctx 指针与 JsValue 错误三元组）
- 注释草稿：
  ```rust
  // 按 glue 约定在栈 scratch 上接收 (ctx_ptr, err_ref, is_err)，把 machine_id、cosy_version、user_info_json 与 client_type=5 元数据以 UTF-8 指针长度对传入 WASM。
  // trap 时打印已消耗 fuel 便于定位解释器耗尽或内存越界；is_err 非零释放 JS 错误引用并返回 None。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: QoderWasm::prepare_infer_request
- 归类：定制
- 原生锚点：WASM 导出 qodercontext_prepareInferRequest（Qoder 请求签名与加密入口）
- 注释草稿：
  ```rust
  // 把 endpoint 与请求体写入线性内存，可选字符串参数缺省传 (0,0)，调用导出函数并读取 16 字节栈上的结果结构指针与错误三元组。
  // 成功后转交 read_request_result 提取 url、加密 body 与签名头并释放 WASM 侧结构体，出错时释放引用并返回 None。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: QoderWasm::read_request_result
- 归类：定制
- 原生锚点：WASM requestresult_url、requestresult_body、requestresult_headers、__wbg_requestresult_free 导出函数
- 注释草稿：
  ```rust
  // 依次经 getter 读取 url 字符串、加密 body 字节与 headers（JS 字符串或引用表 Map 序列化为 JSON），并释放对应线性内存缓冲。
  // 最终调用 __wbg_requestresult_free 释放 RequestResult 本体并释放引用表槽位，防连续签名请求泄漏内存。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: QoderWasm::generate_runtime_auth_fields
- 归类：定制
- 原生锚点：WASM 导出 generate_runtime_auth_fields（16 字节栈返回字符串与错误四元组）
- 注释草稿：
  ```rust
  // 包装 generate_runtime_auth_fields 导出 ABI，输入 user_json 字符串指针，读取栈上字符串结果四元组后经 read_string_result 释放并解码。
  // 登录 PAT 场景据此取得 encrypt_user_info 与 key，不在宿主侧另写私有加密算法。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: register_host_imports / Installer / reg / WASM_BINDGEN_JS / installers
- 归类：定制
- 原生锚点：wasm-bindgen glue 模块 "./qoder_auth_wasm_bg.js" 全部宿主导入函数
- 注释草稿：
  ```rust
  // installers 表注册对象引用生命周期（clone/drop_ref/retain 等）、类型判定、全局对象/crypto/process 环境桩、Date.now、Map 构造写入、Uint8Array 分配/长度/subarray/set、getRandomValues 与 randomFillSync、Error 构造、__wbindgen_throw 与 cast 等 glue 导入。
  // WASM_BINDGEN_JS 指定模块名，reg 统一以 func_wrap 注册导入并在任一注册失败时返回 None 终止实例化，__wbindgen_throw 直接 panic trap 如实暴露 WASM 内部错误而不伪造返回。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: STACK_POINTER_INITIAL / QoderCaller / Caller::js_string
- 归类：定制
- 原生锚点：wasm-bindgen __wbindgen_add_to_stack_pointer 共享栈寄存器与 glue 字符串参数解析
- 注释草稿：
  ```rust
  // STACK_POINTER_INITIAL 对齐模块全局 __stack_pointer 初值 1 MiB，add_to_stack_pointer 导入回调读写 host.stack_pointer 并返回调整前旧值，与 WASM 内部栈增减保持同一地址基准。
  // QoderCaller::js_string 供 Caller 从引用表把字符串或布尔参数解析为 Rust String 供 Map.set 等 glue 回调使用，其余类型返回空串。
  ```

### crates/seams/qoder-adapter/src/wasm.rs :: fill_random_memory / fill_random_buffer / fill_entropy / copy_set_call / fill_random_via_ref
- 归类：定制
- 原生锚点：WASM crypto.getRandomValues / randomFillSync / Uint8Array.prototype.set glue 回调
- 注释草稿：
  ```rust
  // fill_entropy 直接取 getrandom 系统 CSPRNG，失败即 panic 触发 trap，绝不给签名随机数填伪随机或全零字节。
  // copy_set_call 与 fill_random_via_ref 同时兼容线性内存视图 MemView 与宿主缓冲 HostBuf 两种 Uint8Array 形态，copy_set_call 先拷出 Memory 句柄再写线性内存避免 caller 双重借用。
  ```

### crates/seams/edge/src/lib.rs :: 模块导出（pub mod quant_eco / pub mod wire）
- 归类：定制
- 原生锚点：合成接缝统一引用 crate 名 lvpa_edge
- 注释草稿：
  ```rust
  // 对外暴露 quant_eco（量化 MCP 默认配置、Agent profile 与技能裁剪）与 wire（请求信封与适配器路由）两个模块。
  // providers、core、desktop 等接缝只经这两个模块调用种子能力。
  ```

### crates/seams/edge/src/quant_eco.rs :: AGENT_FILES
- 归类：转换
- 原生锚点：openbitfun 用户自定义 Agent 目录（PathManager::user_agents_dir）下的 Markdown Agent 文件契约
- 注释草稿：
  ```rust
  // 内嵌五个量化军团 Agent 定义文件（coach、analyst、conductor、risk、execution），内容与种子 assets/agents 单一来源一致。
  // 释放时写成用户 Agent 目录原生 .md 文件，由 openbitfun 原生自定义 Agent 注册表发现并加载。
  ```

### crates/seams/edge/src/quant_eco.rs :: default_openalgo_mcp_servers
- 归类：转换
- 原生锚点：config/app.json mcp_servers.mcpServers 原生结构与 ConfigManager::load_or_create_config 接缝
- 注释草稿：
  ```rust
  // 只在现有配置为对象且 mcp_servers.mcpServers 未含 openalgo 键时补缺省 MCP 项，绝不覆盖用户已修改配置；结构异常返回 None。
  // command 为 <release>/python/python.exe，args 为 ["<release>/openalgo_start.py", "--mcp", "<release>/app/mcp/mcpserver.py"]，workingDirectory 指向 <release>/app（另含 type='stdio'、enabled=true、autoStart=true）。
  // env 预置 OPENALGO_API_KEY: ""（留空由用户取 key 后填写，run_mcp 从该环境变量读 key 传 argv[1]）、OPENALGO_MCP_READ_ONLY: "1" 与 OPENALGO_MCP_TOOLSETS: "orders,account,marketdata,research,utility"。
  // 当用户尚未填 OPENALGO_API_KEY 时，run_mcp 向 stderr 写中英文填写指引并返回退出码 1，走宿主原生 MCPServerStatus::Failed 与 statusMessage 显示（process.rs stderr_tail 尾部 2048 字节拼入 status_message），不私解密钥库也不冒充 Connected。
  ```

### crates/seams/edge/src/quant_eco.rs :: default_quant_agent_profiles
- 归类：转换
- 原生锚点：AgentProfileConfig.disabled_user_skills 与 user::openbitfun-system::<skill> 技能键命名空间
- 注释草稿：
  ```rust
  // 只为尚未存在的五个量化 Agent profile 写入默认配置，按各 profile 启用的技能子集把其余内置技能以 user::openbitfun-system::<name> 前缀列入 disabled_user_skills。
  // 已存在的同名 profile 一律跳过不覆盖用户修改，返回 bool 指示是否有新增需由 ConfigManager 落盘。
  ```

### crates/seams/edge/src/quant_eco.rs :: seed_quant_agents
- 归类：转换
- 原生锚点：PathManager::user_agents_dir() 与自定义 Agent 目录文件发现机制
- 注释草稿：
  ```rust
  // 以 .openlvpa-seeded-agents 标记文件记录已释放过的文件名，首次写入后不再重复覆盖，使用户后续修改或删除同名文件不被静默回写。
  // 若目标文件已由用户放置则视为已存在并记入标记，保证原生 Agent 目录只有一份同名定义。
  ```

### crates/seams/edge/src/wire.rs :: JSON_CONTENT_TYPE / CODEBUDDY_API_KEY 与 credential / carried / model_of
- 归类：转换
- 原生锚点：reqwest HeaderMap 的 Authorization / x-api-key / custom_headers 与请求体 JSON model 字段
- 注释草稿：
  ```rust
  // credential 优先取 Authorization 再取 x-api-key 并剥离 Bearer 前缀得到 API key 或 PAT；carried 把已有请求头快照为 HashMap 供适配器读取用户覆盖头。
  // model_of 从 JSON body 提取 model 字符串供 Qoder 签名，解析失败或缺字段返回空串由签名端点按缺省处理。
  ```

### crates/seams/edge/src/wire.rs :: Asked / asked
- 归类：转换
- 原生锚点：reqwest::RequestBuilder::try_clone / build_split 可克隆请求快照
- 注释草稿：
  ```rust
  // 用 try_clone 克隆 RequestBuilder 后 build_split 拆出共享 Client 与已构建 Request，使重建请求时能保留原 Client 连接池与请求头设置并改写 URL/body。
  // 请求体不可克隆或构建失败时返回 None，envelope 直接以传入的 body 文本重建请求体。
  ```

### crates/seams/edge/src/wire.rs :: envelope
- 归类：定制
- 原生锚点：third_party/agent-sdk providers src/client/sse.rs send_stream_request 中 OrderedRequestBody 序列化后的统一接缝
- 注释草稿：
  ```rust
  // 上游交序列化 JSON body 与 RequestBuilder，本函数按精确主机分流：CodeBuddy 注入 CLI 伪装头与回合请求 ID 并补默认 Content-Type，Qoder 调 WASM 签名并替换 URL、签名头与加密 body（先移除将被签名覆盖的旧头）。
  // 非目标主机或 Qoder 签名返回 None 时回退为附原 body 并补默认 Content-Type 的请求，不改动其他供应商原生链路。
  ```

### crates/wiring/seams.json :: third_party/agent-sdk/src/crates/providers/src/client/sse.rs :: send_stream_request（请求信封 envelope 调用）
- 归类：定制
- 接缝类型：after 插入
- 原生锚点：上游 openbitfun third_party/agent-sdk/src/crates/providers/src/client/sse.rs 中的 send_stream_request（请求信封 envelope 调用）
- 注释草稿：
  ```rust
  // 接缝：在 send_stream_request 序列化 OrderedRequestBody 后调用 lvpa_edge::wire::envelope，把原始请求改写为 CodeBuddy 伪装头或 Qoder WASM 签名加密请求。
  // 生成后的 body 与 request 在此构建完成，后续 send 分支直接消费该 request，避免二次序列化覆盖改写结果。
  ```

### crates/wiring/seams.json :: third_party/agent-sdk/src/crates/providers/src/stream/stream_handler/openai.rs :: handle_openai_stream（unfold_frame 解 Qoder 信封）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun third_party/agent-sdk/src/crates/providers/src/stream/stream_handler/openai.rs 中的 handle_openai_stream（unfold_frame 解 Qoder 信封）
- 注释草稿：
  ```rust
  // 接缝：读取 sse.data 前先经 lvpa_qoder_adapter::unfold_frame 解 Qoder 二次信封，Data 取内层载荷、Done 转 [DONE]、Skip 跳过控制帧，非信封返回 None 时保留原 sse.data。
  ```

### crates/wiring/seams.json :: third_party/agent-sdk/src/crates/providers/src/client/sse.rs :: send_stream_request（request.send 发送分支）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun third_party/agent-sdk/src/crates/providers/src/client/sse.rs 中的 send_stream_request（request.send 发送分支）
- 注释草稿：
  ```rust
  // 接缝：两处发送分支（直接 send 与 tokio::time::timeout 包裹 send）均由 request.json(&ordered_body).send() 改为 request.send()。
  // 请求体已在 after 接缝中由 envelope 装入 request，若再走 request.json 会用未签名 JSON 覆盖 Qoder 加密体或改写后的请求载荷。
  ```

### crates/wiring/seams.json :: third_party/agent-sdk/src/crates/providers/src/stream/stream_handler/openai.rs :: handle_openai_stream（drops_degenerate_finish_reason 过滤）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun third_party/agent-sdk/src/crates/providers/src/stream/stream_handler/openai.rs 中的 handle_openai_stream（drops_degenerate_finish_reason 过滤）
- 注释草稿：
  ```rust
  // 接缝：在宿主超时控制器观测 normalized_responses 前用 lvpa_codebuddy_adapter::drops_degenerate_finish_reason 过滤 CodeBuddy 空白 finish_reason 退化帧，避免提前触发流结束观测。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/execution.rs :: AgentExecutionTool::run_subagent_invocation（非 swarm 会话与委派范围门禁）
- 归类：定制
- 接缝类型：head/replacement 替换（替换为空以删除上游代码）
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/execution.rs 中的 AgentExecutionTool::run_subagent_invocation（非 swarm 会话与委派范围门禁）
- 注释草稿：
  ```rust
  // 接缝：删除上游 AgentExecutionTool::run_subagent_invocation 中非 swarm 会话请求 swarm agent_type 拒绝块与目标 session 非 swarm 委派范围校验块，以放行 LNFU 全量 Session/AgentSpawn 派发枚举。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/execution.rs :: AgentExecutionTool::run_subagent_invocation（requested_subagent_type_is_allowed 与 resolved_subagent_is_available 调用）
- 归类：定制
- 接缝类型：head/replacement 替换（替换为空以删除上游代码）
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/execution.rs 中的 AgentExecutionTool::run_subagent_invocation（requested_subagent_type_is_allowed 与 resolved_subagent_is_available 调用）
- 注释草稿：
  ```rust
  // 接缝：删除上游 AgentExecutionTool::run_subagent_invocation 对 requested_subagent_type_is_allowed 白名单与 resolved_subagent_is_available 的拒绝判定，放行自定义 subagent_type 直接解析派发。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/execution.rs :: requested_subagent_type_is_allowed
- 归类：定制
- 接缝类型：head/replacement 替换（替换为空以删除上游代码）
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/execution.rs 中的 requested_subagent_type_is_allowed
- 注释草稿：
  ```rust
  // 接缝：删除上游 requested_subagent_type_is_allowed 函数定义（替换为空），消除基于 get_agents_types 的静态 subagent_type 白名单校验入口。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/execution.rs :: resolved_subagent_is_available
- 归类：定制
- 接缝类型：head/replacement 替换（替换为空以删除上游代码）
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/execution.rs 中的 resolved_subagent_is_available
- 注释草稿：
  ```rust
  // 接缝：删除上游 resolved_subagent_is_available 函数定义（替换为空），消除对外部 Agent 可用性白名单的二次拦截。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordinator.rs :: delegation_policy_for_agent_turn（DelegationPolicy::swarm_root 默认分支）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordinator.rs 中的 delegation_policy_for_agent_turn（DelegationPolicy::swarm_root 默认分支）
- 注释草稿：
  ```rust
  // 接缝：把 delegation_policy_for_agent_turn 默认分支由 DelegationPolicy::top_level() 改为 DelegationPolicy::swarm_root()，使普通主会话默认具备 swarm 根节点派发能力。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordinator.rs :: delegation_policy_for_agent_turn（SWARM_MAX_DEPTH 深度门控）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordinator.rs 中的 delegation_policy_for_agent_turn（SWARM_MAX_DEPTH 深度门控）
- 注释草稿：
  ```rust
  // 接缝：删除 delegation_policy_for_agent_turn 中 i64::from(nesting_depth) < SWARM_MAX_DEPTH 深度上限判定，仅保留 DelegationPolicy { allow_subagent_spawn: can_delegate, ... }，去掉 swarm 树深度限制但保留 can_delegate 开关。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordination_store.rs :: use openbitfun_core_types::agent_identity（HarnessId 导入）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordination_store.rs 中的 use openbitfun_core_types::agent_identity（HarnessId 导入）
- 注释草稿：
  ```rust
  // 接缝：从 coordination_store 导入中移除不再使用的 HarnessId，配合 reserve_swarm_child 根节点改用实际 parent_agent_type 而不硬编码 Ultimate。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordination_store.rs :: SWARM_MAX_NODES 与 SWARM_MAX_DEPTH 常量
- 归类：定制
- 接缝类型：head/replacement 替换（替换为空以删除上游代码）；remove 删除
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordination_store.rs 中的 SWARM_MAX_NODES 与 SWARM_MAX_DEPTH 常量
- 注释草稿：
  ```rust
  // 接缝：删除上游 SWARM_MAX_NODES 常量定义（空替换）与 SWARM_MAX_DEPTH 常量（remove），移除 swarm 树节点总数与最大深度预算帽的判据来源。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordination_store.rs :: CoordinationStore::reserve_swarm_child（child_depth 上限检查）
- 归类：定制
- 接缝类型：head/replacement 替换（替换为空以删除上游代码）
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordination_store.rs 中的 CoordinationStore::reserve_swarm_child（child_depth 上限检查）
- 注释草稿：
  ```rust
  // 接缝：删除上游 CoordinationStore::reserve_swarm_child 中 child_depth 为 0 或超过 SWARM_MAX_DEPTH 的报错块，放行超出固定深度的子代理委派。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordination_store.rs :: CoordinationStore::reserve_swarm_child（root_session_id 回退）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordination_store.rs 中的 CoordinationStore::reserve_swarm_child（root_session_id 回退）
- 注释草稿：
  ```rust
  // 接缝：把 CoordinationStore::reserve_swarm_child 的 root_session_id 缺省回退从仅限 parent_agent_type == "Ultimate" 改为通用回退 parent_session_id，使非 Ultimate 主会话也能作为 swarm 根。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordination_store.rs :: CoordinationStore::reserve_swarm_child（根节点 harness 参数）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordination_store.rs 中的 CoordinationStore::reserve_swarm_child（根节点 harness 参数）
- 注释草稿：
  ```rust
  // 接缝：把 CoordinationStore::reserve_swarm_child 插入根节点的 harness 参数由硬编码 HarnessId::Ultimate.as_str() 改为 parent_agent_type.as_str()，记录真实根 Agent 类型。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordination_store.rs :: CoordinationStore::reserve_swarm_child（父子谱系深度相等校验）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordination_store.rs 中的 CoordinationStore::reserve_swarm_child（父子谱系深度相等校验）
- 注释草稿：
  ```rust
  // 接缝：把 CoordinationStore::reserve_swarm_child 谱系校验从同时要求根 ID 相等与父深度加一相等放宽为仅校验 parent.0 == root_session_id，消除严格深度步进限制。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordination_store.rs :: CoordinationStore::reserve_swarm_child（SWARM_MAX_NODES 节点数查询）
- 归类：定制
- 接缝类型：head/replacement 替换（替换为空以删除上游代码）
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordination_store.rs 中的 CoordinationStore::reserve_swarm_child（SWARM_MAX_NODES 节点数查询）
- 注释草稿：
  ```rust
  // 接缝：删除上游 CoordinationStore::reserve_swarm_child 统计树内节点数并对照 SWARM_MAX_NODES 拒绝的超限块，放行不设节点总数上限的派发。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/session_message_tool.rs :: SessionMessageAgentType（enum / as_str / from_raw / Deserialize）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/session_message_tool.rs 中的 SessionMessageAgentType（enum / as_str / from_raw / Deserialize）
- 注释草稿：
  ```rust
  // 接缝：把 SessionMessageAgentType 扩为 Agentic、Cowork、DeepResearch 与 Other(String)，自定义 Deserialize 与 from_raw/as_str 原样保留任意 agent_type 字符串，Cowork 不再折叠为 Standard。
  // 该枚举承接 LNFU Session 工具全量 mode 派发枚举移植，只保留类型解析不加白名单门禁。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/session_message_tool.rs :: Tool for SessionMessageTool::input_schema（agent_type enum）
- 归类：定制
- 接缝类型：remove 删除
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/session_message_tool.rs 中的 Tool for SessionMessageTool::input_schema（agent_type enum）
- 注释草稿：
  ```rust
  // 接缝：删除上游 SessionMessageTool::input_schema 中 agent_type 的 ["Standard", "Ultimate", "DeepResearch"] 枚举限制，放行 LNFU 全量 mode 名称与自定义类型字符串。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/session_message_tool.rs :: Tool for SessionMessageTool::description
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/session_message_tool.rs 中的 Tool for SessionMessageTool::description
- 注释草稿：
  ```rust
  // 接缝：更新 SessionMessageTool::description 文案，说明 agent_type 指 mode 主 Agent 种类，subagent 派发走 AgentSpawn 或 SessionMessage 携带 session_id 续聊，与实际放开的派发契约一致。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/session_control_tool.rs :: Tool for SessionControlTool::input_schema（agent_type enum）
- 归类：定制
- 接缝类型：remove 删除
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/session_control_tool.rs 中的 Tool for SessionControlTool::input_schema（agent_type enum）
- 注释草稿：
  ```rust
  // 接缝：删除上游 SessionControlTool::input_schema 中 agent_type 的固定 enum 限制，放行 create 动作传入任意主 mode agent id。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/session_control_tool.rs :: Tool for SessionControlTool::description
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/session_control_tool.rs 中的 Tool for SessionControlTool::description
- 注释草稿：
  ```rust
  // 接缝：同步 SessionControlTool::description 的 agent_type 说明，明确其取值为已注册主 mode agent id 而非受限三选一。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/worktree_tool.rs :: Tool for WorktreeTool::input_schema（agent_type enum）
- 归类：定制
- 接缝类型：remove 删除
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/worktree_tool.rs 中的 Tool for WorktreeTool::input_schema（agent_type enum）
- 注释草稿：
  ```rust
  // 接缝：删除上游 WorktreeTool::input_schema 中 ["Standard", "Ultimate"] 的 enum 限制，使 worktree 工具支持扩展后的 agent_type 类型。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/mod.rs :: agent_collaboration 顶层 use（REVIEW_WORKER_AGENT_TYPE）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/mod.rs 中的 agent_collaboration 顶层 use（REVIEW_WORKER_AGENT_TYPE）
- 注释草稿：
  ```rust
  // 接缝：移除 agent_collaboration 模块导入中的 REVIEW_WORKER_AGENT_TYPE，配合 get_agents_types 删除清理未用符号。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/mod.rs :: AgentExecutionTool::get_agents_types
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/mod.rs 中的 AgentExecutionTool::get_agents_types
- 注释草稿：
  ```rust
  // 接缝：整体删除 AgentExecutionTool::get_agents_types（含向普通可派列表追加 REVIEW_WORKER_AGENT_TYPE 的特判，以收尾花括号替换整函数），其唯一调用点已在 run_subagent_invocation 白名单删除接缝中移除。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/tests.rs :: agent_collaboration tests 模块导入（requested_subagent_type_is_allowed / resolved_subagent_is_available）
- 归类：定制
- 接缝类型：remove 删除
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/tests.rs 中的 agent_collaboration tests 模块导入（requested_subagent_type_is_allowed / resolved_subagent_is_available）
- 注释草稿：
  ```rust
  // 接缝：删除上游 tests 模块对已删除校验函数 requested_subagent_type_is_allowed 与 resolved_subagent_is_available 的 use 导入，保持删除门禁后测试模块可编译。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/tests.rs :: external_subagent_validation_accepts_model_emitted_casing 与 fresh_subagent_type_validation_rejects_unknown_and_wrong_case_before_resolution
- 归类：定制
- 接缝类型：remove 删除
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/agent_collaboration/tests.rs 中的 external_subagent_validation_accepts_model_emitted_casing 与 fresh_subagent_type_validation_rejects_unknown_and_wrong_case_before_resolution
- 注释草稿：
  ```rust
  // 接缝：删除上游针对已移除 subagent 白名单校验的单测 external_subagent_validation_accepts_model_emitted_casing 与 fresh_subagent_type_validation_rejects_unknown_and_wrong_case_before_resolution，避免测试继续断言已废除的门禁。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/miniapp/builtin/mod.rs :: openalgo_user_path / openalgo_sync_tree / seed_openalgo_runtime（log_builtin_seed_report 前替换插入）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/miniapp/builtin/mod.rs 中的 openalgo_user_path / openalgo_sync_tree / seed_openalgo_runtime（log_builtin_seed_report 前替换插入）
- 注释草稿：
  ```rust
  // 接缝：在 log_builtin_seed_report 前新增 openalgo_user_path、openalgo_sync_tree 与 seed_openalgo_runtime，把内置 OpenAlgo 运行时负载按内容戳幂等同步到共享 MiniApp 目录。
  // seed_openalgo_runtime 定位含 python/python.exe 与 app/app.py 的随包 resources/miniapps/openalgo 负载，比对 seed-stamp.json 与目标 python/app 决定是否需要同步，避免重复拷贝。
  // openalgo_user_path 保护 app 下 .env、数据库、WAL、日志、keys、用户 strategies/data 等用户态资产不被覆盖或删除，同步只更新 python 与 app 运行文件并保留既有 .env，再写入启停脚本、自定义指标与 stamp。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/miniapp/builtin/mod.rs :: BuiltinMiniAppSeedHost for CoreBuiltinMiniAppSeedHost::ensure_runtime_synced（write_seed_markers 前插入）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/miniapp/builtin/mod.rs 中的 BuiltinMiniAppSeedHost for CoreBuiltinMiniAppSeedHost::ensure_runtime_synced（write_seed_markers 前插入）
- 注释草稿：
  ```rust
  // 接缝：在 CoreBuiltinMiniAppSeedHost 实现中 write_seed_markers 前补写 ensure_runtime_synced，当 app_id 为 openalgo 时经 path_manager.miniapp_dir 解析落点并调用 seed_openalgo_runtime。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/grep_tool.rs :: grep_tool 顶层 use（grep_search 导入）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/grep_tool.rs 中的 grep_tool 顶层 use（grep_search 导入）
- 注释草稿：
  ```rust
  // 接缝：扩展 grep_tool 从 tool_runtime::search::grep_search 的导入，引入 CancelSearchOnDrop 与 SearchCancellation 供本地搜索取消传播使用。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/grep_tool.rs :: GrepTool::call_impl（本地 grep_search 取消令牌）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/grep_tool.rs 中的 GrepTool::call_impl（本地 grep_search 取消令牌）
- 注释草稿：
  ```rust
  // 接缝：GrepTool::call_impl 本地搜索分支经 context.cancellation_token() 以 SearchCancellation::from_parent 派生搜索子 token（缺省回退 SearchCancellation::new），并以 CancelSearchOnDrop 在 future 取消或 drop 时传播取消，再传给 grep_search。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/grep_tool.rs :: GrepTool::call_impl（Always false here 上游注释）
- 归类：定制
- 接缝类型：remove 删除
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/grep_tool.rs 中的 GrepTool::call_impl（Always false here 上游注释）
- 注释草稿：
  ```rust
  // 接缝：删除上游 GrepTool::call_impl 中说明未传取消令牌的过时注释 Always false here，因为取消令牌已由本批接缝传入搜索链。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/grep_tool.rs :: GrepTool::call_impl（远程 search_service.search_content 调用）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/grep_tool.rs 中的 GrepTool::call_impl（远程 search_service.search_content 调用）
- 注释草稿：
  ```rust
  // 接缝：GrepTool::call_impl 远程 SSH 分支给 search_service.search_content 增传 context.cancellation_token().cloned()，使远端搜索同样响应工具取消与硬超时。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs :: glob_tool 顶层 use（glob_search 导入）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs 中的 glob_tool 顶层 use（glob_search 导入）
- 注释草稿：
  ```rust
  // 接缝：glob_tool 导入改为 execute_local_glob_with_cancellation 并引入 CancelSearchOnDrop、SearchCancellation，承接本地 glob 可取消执行接口。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs :: GlobTool::call_impl（本地 execute_local_glob_with_cancellation 调用）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs 中的 GlobTool::call_impl（本地 execute_local_glob_with_cancellation 调用）
- 注释草稿：
  ```rust
  // 接缝：把 GlobTool::call_impl 本地 spawn_blocking 中的 execute_local_glob 改为带 SearchCancellation::from_parent 子 token 与 CancelSearchOnDrop 守卫的 execute_local_glob_with_cancellation，保证阻塞遍历可被超时取消打断。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs :: GlobTool::call_impl（远程 shell exec_with_options 分支）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs 中的 GlobTool::call_impl（远程 shell exec_with_options 分支）
- 注释草稿：
  ```rust
  // 接缝：GlobTool::call_impl 远程 shell 分支由 exec(&command, Some(30_000)) 改为 exec_with_options，传入 timeout_ms = Some(10_000) 与 context.cancellation_token()，并把返回结构映射为原 (stdout, stderr, exit_code) 元组。
  // 10 秒超时与取消令牌下传到远程命令执行层，超时或取消时由远端 shell 杀掉子进程树，落实工具级搜索硬超时。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs :: GlobTool::call_impl（远程 search_service.glob 调用）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs 中的 GlobTool::call_impl（远程 search_service.glob 调用）
- 注释草稿：
  ```rust
  // 接缝：GlobTool::call_impl 远程搜索服务分支给 search_service.glob 增传 context.cancellation_token().cloned()，与远程 glob 新签名对齐。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs :: GlobTool::call_impl（collect_workspace_glob 超时包装）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/implementations/glob_tool.rs 中的 GlobTool::call_impl（collect_workspace_glob 超时包装）
- 注释草稿：
  ```rust
  // 接缝：把 GlobTool::call_impl 中 collect_workspace_glob 的 tokio::time::timeout 从 30 秒降为 10 秒并同步超时提示为 10000ms，落实 Grep/Glob 十秒搜索硬上限。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/tools/pipeline/tool_pipeline.rs :: ToolPipeline::execute_tool_impl（pipeline_timeout_secs 与 select! 及 build_tool_use_context）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/tools/pipeline/tool_pipeline.rs 中的 ToolPipeline::execute_tool_impl（pipeline_timeout_secs 与 select! 及 build_tool_use_context）
- 注释草稿：
  ```rust
  // 接缝：在 ToolPipeline::execute_tool_impl 对 Grep 与 Glob 强制把 pipeline_timeout_secs 压到不超过 10 秒（未配置时默认 10 秒），并在超时分支用 tokio::select! 偏置竞争执行 future 与 sleep。
  // 命中十秒硬超时时先调用 cancellation_token.cancel() 中止底层搜索、让出调度后返回带缩小搜索路径/类型/模式提示的超时错误；build_tool_use_context 处改为传 cancellation_token.clone() 以保留原令牌所有权供超时分支取消。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/service/config/manager.rs :: ConfigManager::load_or_create_config（consume_installer_config_handoff 之后）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/service/config/manager.rs 中的 ConfigManager::load_or_create_config（consume_installer_config_handoff 之后）
- 注释草稿：
  ```rust
  // 接缝：在 ConfigManager::load_or_create_config 完成 installer 配置交接后，按 path_manager.miniapp_dir("openalgo") 调用 lvpa_edge::quant_eco 的 default_openalgo_mcp_servers 与 default_quant_agent_profiles 补齐默认 MCP 与量化 Agent profile。
  // 仅当返回结果产生实际改动时才调用 self.save_config().await? 落盘，只补缺省不覆盖用户既有配置，完全走原生配置保存链。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/service/search/remote.rs :: RemoteWorkspaceSearchService（core 包装层 search_content / glob）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/service/search/remote.rs 中的 RemoteWorkspaceSearchService（core 包装层 search_content / glob）
- 注释草稿：
  ```rust
  // 接缝：core 侧 RemoteWorkspaceSearchService 的 search_content 与 glob 方法签名增加 cancellation_token: Option<tokio_util::sync::CancellationToken> 参数，并原样透传给 self.inner。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/service/search/remote_disabled.rs :: RemoteWorkspaceSearchService（core disabled 桩 search_content / glob）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/service/search/remote_disabled.rs 中的 RemoteWorkspaceSearchService（core disabled 桩 search_content / glob）
- 注释草稿：
  ```rust
  // 接缝：disabled 特性下的 RemoteWorkspaceSearchService 桩实现同步为 search_content 与 glob 增加 _cancellation_token 参数，保持条件编译分支方法签名一致。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/coordination/coordination_store.rs :: swarm_admission_enforces_lineage_and_delegation_without_budget_caps（测试函数）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/coordination/coordination_store.rs 中的 swarm_admission_enforces_lineage_and_delegation_without_budget_caps（测试函数）
- 注释草稿：
  ```rust
  // 接缝：把上游 swarm 深度与树大小预算测试重写为 swarm_admission_enforces_lineage_and_delegation_without_budget_caps，去掉深度/节点数拒绝断言，改为断言谱系约束与 can_delegate 开关在无预算帽下生效。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/agentic/agents/definitions/custom/mode.rs :: impl Agent for CustomMode::include_dynamic_mcp_tools
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/agentic/agents/definitions/custom/mode.rs 中的 impl Agent for CustomMode::include_dynamic_mcp_tools
- 注释草稿：
  ```rust
  // 接缝：在 CustomMode 的 Agent 实现中覆盖 include_dynamic_mcp_tools，对 openlvpa-quant-coach 返回 false，其余自定义 Agent 仍返回 true。
  // 新手引导主 Agent 已通过预置配置使用 OpenAlgo MCP，关闭动态 MCP 工具重复挂载避免其上下文重复注入；其他自定义模式保持上游默认开启行为。
  ```

### crates/wiring/seams.json :: src/crates/assembly/core/src/service/config/mode_config_canonicalizer.rs :: normalize_tools（mode_config_canonicalizer.rs）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/assembly/core/src/service/config/mode_config_canonicalizer.rs 中的 normalize_tools（mode_config_canonicalizer.rs）
- 注释草稿：
  ```rust
  // 接缝：mode_config_canonicalizer 的 normalize_tools 在按 valid_tools 白名单过滤之外放行以 DYNAMIC_MCP_TOOL_PREFIX（mcp__）开头的工具名，使量化 Agent 配置的 mcp__openalgo__* 工具不被规范化误删。
  ```

### crates/wiring/seams.json :: src/crates/contracts/product-domains/src/miniapp/builtin.rs :: BUILTIN_APPS（openalgo BuiltinMiniAppBundle）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/contracts/product-domains/src/miniapp/builtin.rs 中的 BUILTIN_APPS（openalgo BuiltinMiniAppBundle）
- 注释草稿：
  ```rust
  // 接缝：在 BUILTIN_APPS 静态数组中追加 id 为 openalgo 的 BuiltinMiniAppBundle，编译期内嵌 meta.json、index.html、style.css、ui.js 与 worker.js。
  // 其 version 由 const fn meta_version 从 meta.json 字节中解析版本号字段得到，保证内置包版本与 MiniApp 元数据一致并随上游静态释放链落位。
  ```

### crates/wiring/seams.json :: src/crates/contracts/product-domains/src/miniapp/builtin.rs :: builtin_content_hash
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/contracts/product-domains/src/miniapp/builtin.rs 中的 builtin_content_hash
- 注释草稿：
  ```rust
  // 接缝：builtin_content_hash 在常规内置资产之外，对 app.id == "openalgo" 额外把 seed-stamp.json 内容混入 SHA-256 哈希，使运行时负载戳变化能触发内置 MiniApp 重新释放。
  ```

### crates/wiring/seams.json :: src/crates/contracts/product-domains/src/miniapp/runtime.rs :: MiniAppRuntimeProbe for DefaultMiniAppRuntimeProbe::find_on_path
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/contracts/product-domains/src/miniapp/runtime.rs 中的 MiniAppRuntimeProbe for DefaultMiniAppRuntimeProbe::find_on_path
- 注释草稿：
  ```rust
  // 接缝：DefaultMiniAppRuntimeProbe::find_on_path 在 Windows 下先用 which_all 挑选扩展名为 .exe 或 .com 的真实可执行文件，找不到再回退原 which 结果，避免命中应用商店别名等伪可执行占位。
  ```

### crates/wiring/seams.json :: src/crates/contracts/product-domains/src/miniapp/builtin.rs :: BuiltinMiniAppSeedHost::ensure_runtime_synced（trait 方法）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/contracts/product-domains/src/miniapp/builtin.rs 中的 BuiltinMiniAppSeedHost::ensure_runtime_synced（trait 方法）
- 注释草稿：
  ```rust
  // 接缝：在 BuiltinMiniAppSeedHost trait 中新增带默认空实现的 ensure_runtime_synced 方法，作为宿主侧同步运行时负载的接缝扩展点，不影响其他宿主实现的既有代码。
  ```

### crates/wiring/seams.json :: src/crates/contracts/product-domains/src/miniapp/builtin.rs :: seed_builtin_miniapp_with_host（host.ensure_runtime_synced 调用）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/contracts/product-domains/src/miniapp/builtin.rs 中的 seed_builtin_miniapp_with_host（host.ensure_runtime_synced 调用）
- 注释草稿：
  ```rust
  // 接缝：seed_builtin_miniapp_with_host 在检查 installed_marker 之前先 await host.ensure_runtime_synced(app.id)，使已写过安装标记的 MiniApp 目录也能按 stamp 同步 OpenAlgo 运行时文件。
  ```

### crates/wiring/seams.json :: src/crates/contracts/product-domains/src/miniapp/bridge_builder.rs :: build_csp_content（script-src CSP 指令）
- 归类：转换
- 原生锚点：上游 bridge_builder.rs build_csp_content script-src 指令与 OpenAlgo 自定义指标 Blob 动态 import() 加载契约
- 注释草稿：
  ```rust
  // 接缝：build_csp_content 生成的 script-src 策略加入 blob: 源，其余 CSP 指令不变。
  // 原生契约依据：种子 customIndicatorPlugin 把上游 customIndicators.ts 的 import(urlOf(mod)) 转为 globalThis.__oaLoadCustomModule(urlOf(mod))，而 entry.tsx 的 __oaLoadCustomModule 通过桥 fetch 拉取指标 JS 源码后创建 Blob('text/javascript') URL 执行动态 import()；在 script-src 无 blob: 时该动态模块加载会被 CSP 拦截，故必须放行 blob: script 源。
  ```

### crates/wiring/seams.json :: src/apps/desktop/src/api/app_state.rs :: resolve_worker_host_path
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/apps/desktop/src/api/app_state.rs 中的 resolve_worker_host_path
- 注释草稿：
  ```rust
  // 接缝：resolve_worker_host_path 找到 worker_host.js 候选后，将其复制为同目录 .cjs 并优先返回 .cjs（复制失败回退原路径），避免宿主 package.json type 为 module 时 Node 把 CommonJS worker 宿主当 ES 模块加载报错。
  ```

### crates/wiring/seams.json :: src/apps/desktop/src/api/app_state.rs :: AppState::new_async（seed_quant_agents 调用）
- 归类：转换
- 接缝类型：after 插入
- 原生锚点：上游 openbitfun src/apps/desktop/src/api/app_state.rs 中的 AppState::new_async（seed_quant_agents 调用）
- 注释草稿：
  ```rust
  // 接缝：AppState::new_async 取得 path_manager 后调用 lvpa_edge::quant_eco::seed_quant_agents 写入 path_manager.user_agents_dir()，使五个量化军团 Agent 定义随桌面启动进入原生用户 Agent 目录且不被重复覆盖。
  ```

### crates/wiring/seams.json :: src/apps/desktop/src/api/search_api.rs :: WorkspaceContentSearchRunner::search_content
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/apps/desktop/src/api/search_api.rs 中的 WorkspaceContentSearchRunner::search_content
- 注释草稿：
  ```rust
  // 接缝：search_api 的 WorkspaceContentSearchRunner::search_content 远程分支适配 search_content 新签名，显式传 None 表示 API 调用不绑定工具取消令牌，保持原搜索行为。
  ```

### crates/wiring/seams.json :: third_party/agent-sdk/src/crates/core/src/ports/mod.rs :: DelegationPolicy::spawn_child_for
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun third_party/agent-sdk/src/crates/core/src/ports/mod.rs 中的 DelegationPolicy::spawn_child_for
- 注释草稿：
  ```rust
  // 接缝：DelegationPolicy::spawn_child_for 的参数改名 _agent_type 并不再按 Ultimate/SwarmPlanner 白名单限制，子策略直接继承 self.allow_subagent_spawn，配合去除 swarm 类型与层级门禁。
  ```

### crates/wiring/seams.json :: third_party/agent-sdk/src/crates/runtime/src/engine/session_control.rs :: SessionControlAgentType（enum / from_raw / as_str / Deserialize）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun third_party/agent-sdk/src/crates/runtime/src/engine/session_control.rs 中的 SessionControlAgentType（enum / from_raw / as_str / Deserialize）
- 注释草稿：
  ```rust
  // 接缝：把 SessionControlAgentType 替换为 Agentic、Cowork、DeepResearch 与 Other(String) 变体并手写 Deserialize，from_raw/as_str 原样保留输入字符串，放行 SessionControl 的全量主 mode 类型。
  ```

### crates/wiring/seams.json :: third_party/agent-sdk/src/crates/runtime/src/engine/session_control.rs :: session_control_agent_type_supports_ultimate_and_legacy_cowork_fallback（测试断言）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun third_party/agent-sdk/src/crates/runtime/src/engine/session_control.rs 中的 session_control_agent_type_supports_ultimate_and_legacy_cowork_fallback（测试断言）
- 注释草稿：
  ```rust
  // 接缝：同步更新 session_control_agent_type_supports_ultimate_and_legacy_cowork_fallback 断言，cowork.as_str() 期望由折叠后的 "Standard" 改为独立保留的 "Cowork"。
  ```

### crates/wiring/seams.json :: third_party/agent-sdk/src/crates/runtime/src/engine/custom_agent.rs :: validate_custom_agent_definition（canonical 工具解析）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun third_party/agent-sdk/src/crates/runtime/src/engine/custom_agent.rs 中的 validate_custom_agent_definition（canonical 工具解析）
- 注释草稿：
  ```rust
  // 接缝：validate_custom_agent_definition 的 canonical 工具名解析在静态白名单未命中时，额外放行以 mcp 为前缀加双下划线的 MCP 工具名（如 mcp__openalgo__*），避免自定义量化 Agent 的 MCP 工具被当未知工具剔除。
  ```

### crates/wiring/seams.json :: scripts/desktop-nsh-package-common.mjs :: backendResources（resources/miniapps 与许可免责文件清单）
- 归类：定制
- 接缝类型：after 插入
- 原生锚点：上游 openbitfun scripts/desktop-nsh-package-common.mjs 中的 backendResources（resources/miniapps 与许可免责文件清单）
- 注释草稿：
  ```js
  // 接缝：在 backendResources 桌面打包资源清单中追加 resources/miniapps 目录与 LICENSE、LICENSE-MIT、LICENSE-AGPL-3.0、NOTICE、DISCLAIMER.md，
  // 使安装包携带内置 OpenAlgo 运行时释放负载（供 seed_openalgo_runtime 定位）并随包保留分层许可与免责声明文件。
  ```

### crates/wiring/seams.json :: scripts/ci/download-asset.mjs :: transferAsset（curl --disable 参数行）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/ci/download-asset.mjs 中的 transferAsset（curl --disable 参数行）
- 注释草稿：
  ```js
  // 接缝：transferAsset 的 curl 参数在 --disable 后追加 --ssl-no-revoke，跳过 Windows schannel 证书吊销列表在线检查，避免离线或受限网络下吊销检查超时导致下载失败。
  ```

### crates/wiring/seams.json :: scripts/ci/download-asset.mjs :: transferAsset（curl 低速阈值与断点续传参数）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/ci/download-asset.mjs 中的 transferAsset（curl 低速阈值与断点续传参数）
- 注释草稿：
  ```js
  // 接缝：把 transferAsset 的 curl 低速阈值由 --speed-limit 1024 / --speed-time 30 调为 10240 / 20 并加入 -C -，低速判定更灵敏且失败后重试可断点续传，--max-time 仍保持 300 秒。
  ```

### crates/wiring/seams.json :: scripts/ci/download-asset.mjs :: candidateUrls 与 downloadWithRetry
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/ci/download-asset.mjs 中的 candidateUrls 与 downloadWithRetry
- 注释草稿：
  ```js
  // 接缝：新增 candidateUrls 为 GitHub 下载地址补充 ghfast.top 与 gh-proxy.com 镜像候选、为 static.crates.io 补充 rsproxy.cn 候选；downloadWithRetry 改收 { asset, url, sha256 } 并逐候选地址尝试（默认 attempts=2）。
  // 每次下载经临时 partial 文件写入后用 cachedAsset 核对 SHA256，不匹配即删除坏件换源；对 TLS 错误、明确不可重试错误与 rangeRefused（HTTP 416 或 curl 33）单独分支处理，全部候选失败时抛出带代理与本地缓存目录提示的错误。
  ```

### crates/wiring/seams.json :: scripts/desktop-nsh-dev.mjs :: node:child_process 导入（spawnSync）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/desktop-nsh-dev.mjs 中的 node:child_process 导入（spawnSync）
- 注释草稿：
  ```js
  // 接缝：desktop-nsh-dev.mjs 从 node:child_process 额外导入 spawnSync，供退出清理时同步调用 taskkill 结束整棵子进程树。
  ```

### crates/wiring/seams.json :: scripts/desktop-nsh-dev.mjs :: main 内 start（spawn windowsHide）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/desktop-nsh-dev.mjs 中的 main 内 start（spawn windowsHide）
- 注释草稿：
  ```js
  // 接缝：把 main 内局部 start 的 spawn 选项固定覆盖 windowsHide: true 并置于 ...options 之后，保证桌面开发模式拉起的子进程不弹出黑色控制台窗口。
  ```

### crates/wiring/seams.json :: scripts/desktop-nsh-dev.mjs :: main 内 stopChildren（win32 taskkill 进程树清理）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/desktop-nsh-dev.mjs 中的 main 内 stopChildren（win32 taskkill 进程树清理）
- 注释草稿：
  ```js
  // 接缝：改写 main 内 stopChildren，跳过已退出子进程；Windows 下用 spawnSync 调 taskkill /PID <pid> /T /F（windowsHide 且忽略输出）杀整棵进程树，其他平台回退 child.kill(signal)，退出时不留孤儿进程。
  ```

### crates/wiring/seams.json :: scripts/desktop-nsh-dev.mjs :: main 内 runnerOptions.stdio
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/desktop-nsh-dev.mjs 中的 main 内 runnerOptions.stdio
- 注释草稿：
  ```js
  // 接缝：把 runnerOptions.stdio 从 inherit 改为 [ignore, pipe, pipe]，使子进程标准输入隔离且 stdout/stderr 由 Node 侧显式管道转发，避免无框控制台附着与管道无人消费写满阻塞。
  ```

### crates/wiring/seams.json :: scripts/desktop-nsh-dev.mjs :: main 内 child.stdout / child.stderr pipe 转发
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/desktop-nsh-dev.mjs 中的 main 内 child.stdout / child.stderr pipe 转发
- 注释草稿：
  ```js
  // 接缝：创建 runner 子进程后把 child.stdout 与 child.stderr 分别 pipe 到 process.stdout 与 process.stderr 且 end: false，持续排空管道避免子进程缓冲写满卡死，又不提前关闭父进程输出流。
  ```

### crates/wiring/seams.json :: scripts/desktop-nsh-dev.mjs :: main 内 process.on(exit) 清理钩子
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun scripts/desktop-nsh-dev.mjs 中的 main 内 process.on(exit) 清理钩子
- 注释草稿：
  ```js
  // 接缝：在既有 SIGINT/SIGTERM 监听之外注册 process.on("exit", ...) 兜底调用 stopChildren("SIGTERM")，确保主进程退出路径（含异常退出）都执行子进程树回收。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/spaceFrame.ts :: spaceFrame.ts 模块 import（effect 与 currentLocale）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/nsh-ui/src/spaceFrame.ts 中的 spaceFrame.ts 模块 import（effect 与 currentLocale）
- 注释草稿：
  ```ts
  // 接缝：spaceFrame.ts 顶层从 "nsh" 引入响应式 effect，并从 "./i18n" 引入 currentLocale，供 MiniApp 会话实时读取与订阅宿主当前语言。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/spaceFrame.ts :: SpaceFrameSession::receive（openbitfun/request-locale 分支）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/nsh-ui/src/spaceFrame.ts 中的 SpaceFrameSession::receive（openbitfun/request-locale 分支）
- 注释草稿：
  ```ts
  // 接缝：MiniApp 请求 locale 时 reply 与 localeChange 事件均返回 currentLocale() 而非 boot?.locale 或固定 en-US，使运行中切换宿主语言后 MiniApp 拿到最新三语语言码。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/spaceFrame.ts :: liveSpaceSessions 与 locale effect（SpaceFrameSession 类前）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/nsh-ui/src/spaceFrame.ts 中的 liveSpaceSessions 与 locale effect（SpaceFrameSession 类前）
- 注释草稿：
  ```ts
  // 接缝：在 SpaceFrameSession 类前维护存活会话集合 liveSpaceSessions，并注册 nsh effect 监听 currentLocale()，语言变化时向所有存活会话广播 localeChange。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/spaceFrame.ts :: SpaceFrameSession::open（liveSpaceSessions.add）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/nsh-ui/src/spaceFrame.ts 中的 SpaceFrameSession::open（liveSpaceSessions.add）
- 注释草稿：
  ```ts
  // 接缝：SpaceFrameSession::open 起始把当前实例加入 liveSpaceSessions，纳入全局语言切换广播集合。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/spaceFrame.ts :: SpaceFrameSession::open（status ready 后的 localeChange）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/nsh-ui/src/spaceFrame.ts 中的 SpaceFrameSession::open（status ready 后的 localeChange）
- 注释草稿：
  ```ts
  // 接缝：SpaceFrameSession::open 设置 ready 状态后先向 MiniApp 发送当前 currentLocale() 的 localeChange 事件再发 activate，确保首次激活即按宿主当前语言渲染。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/spaceFrame.ts :: SpaceFrameSession::stop（liveSpaceSessions.delete）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/nsh-ui/src/spaceFrame.ts 中的 SpaceFrameSession::stop（liveSpaceSessions.delete）
- 注释草稿：
  ```ts
  // 接缝：SpaceFrameSession::stop 起始从 liveSpaceSessions 移除当前实例，防止已停止会话残留集合造成内存泄漏与无效广播。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/miniAppWindows.tsx :: openOrFocusMiniAppWindow（handleSig 信号与 getHandle）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/nsh-ui/src/miniAppWindows.tsx 中的 openOrFocusMiniAppWindow（handleSig 信号与 getHandle）
- 注释草稿：
  ```tsx
  // 接缝：openOrFocusMiniAppWindow 在本地 handle 变量之外引入响应式 handleSig（signal），句柄创建后先 handleSig.set(handle) 再写 openWindows，且 getHandle 改为读取 handleSig()。
  // 解决 iframe 桥接早期通过 getHandle 读取到 null 的时序问题，让 MiniApp 桥始终能取到最新原生窗口句柄。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/ui/AboutDialog.tsx :: AboutDialog.tsx 导入（invokeRawCommand）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/nsh-ui/src/ui/AboutDialog.tsx 中的 AboutDialog.tsx 导入（invokeRawCommand）
- 注释草稿：
  ```tsx
  // 接缝：AboutDialog.tsx 从 ../bridge 额外导入原生 invokeRawCommand，供查询已安装技能配置定位本地中文资料目录。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/ui/AboutDialog.tsx :: OPENALGO_DOCS_URL / OPENALGO_LEARN_URL 与 openLocalGuideFolder
- 归类：转换
- 接缝类型：after 插入
- 原生锚点：上游 openbitfun src/nsh-ui/src/ui/AboutDialog.tsx 中的 OPENALGO_DOCS_URL / OPENALGO_LEARN_URL 与 openLocalGuideFolder
- 注释草稿：
  ```tsx
  // 接缝：在 LICENSES_URL 后新增 OpenAlgo 官方文档与 OpenVarsity 教程外链常量，并实现 openLocalGuideFolder。
  // openLocalGuideFolder 调原生 invokeRawCommand("get_skill_configs") 查找 quant-onboarding 技能目录，再调原生 reveal_in_explorer 打开其 references 中文资料库，失败弹原生 toast，不私开 HTTP 服务或端口。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/ui/AboutDialog.tsx :: AboutDialog（about.licenses 按钮后的资料与文档入口按钮）
- 归类：转换
- 接缝类型：after 插入
- 原生锚点：上游 openbitfun src/nsh-ui/src/ui/AboutDialog.tsx 中的 AboutDialog（about.licenses 按钮后的资料与文档入口按钮）
- 注释草稿：
  ```tsx
  // 接缝：在关于弹窗许可按钮后插入三个入口按钮：打开本地中文新手资料目录（openLocalGuideFolder）、OpenAlgo 官方文档与 OpenVarsity 教程（经既有 openLink 打开外链）。
  // 三个按钮文案均取原生 i18n 键 about.quantGuideLocal、about.openalgoDocs、about.openalgoLearn，随宿主三语切换。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/locales/en-US.ts :: "about.licenses" 键后的三个 locale 词条（en-US）
- 归类：转换
- 接缝类型：after 插入
- 原生锚点：上游 openbitfun src/nsh-ui/src/locales/en-US.ts 中的 "about.licenses" 键后的三个 locale 词条（en-US）
- 注释草稿：
  ```ts
  // 接缝：在英文语言包 about.licenses 后补齐 about.quantGuideLocal、about.openalgoDocs、about.openalgoLearn 三个原生词条，供关于弹窗新增入口经原生 i18n 渲染。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/locales/zh-CN.ts :: "about.licenses" 键后的三个 locale 词条（zh-CN）
- 归类：转换
- 接缝类型：after 插入
- 原生锚点：上游 openbitfun src/nsh-ui/src/locales/zh-CN.ts 中的 "about.licenses" 键后的三个 locale 词条（zh-CN）
- 注释草稿：
  ```ts
  // 接缝：在简体中文语言包 about.licenses 后补齐 about.quantGuideLocal、about.openalgoDocs、about.openalgoLearn 三个简体中文词条，与英文键一一对应。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/locales/zh-TW.ts :: "about.licenses" 键后的三个 locale 词条（zh-TW）
- 归类：转换
- 接缝类型：after 插入
- 原生锚点：上游 openbitfun src/nsh-ui/src/locales/zh-TW.ts 中的 "about.licenses" 键后的三个 locale 词条（zh-TW）
- 注释草稿：
  ```ts
  // 接缝：在繁体中文语言包 about.licenses 后补齐 about.quantGuideLocal、about.openalgoDocs、about.openalgoLearn 三个繁体中文词条，与简中和英文键保持同一键集合。
  ```


### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_services.rs :: WorkspaceShell for RemoteWorkspaceShell::exec_with_stdin
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_services.rs 中的 WorkspaceShell for RemoteWorkspaceShell::exec_with_stdin
- 注释草稿：
  ```rust
  // 接缝：在 RemoteWorkspaceShell 的 exec_with_stdin 中构造 cancel_future（监听 options.cancellation_token，无令牌时 pending）与 timeout_future，并以 tokio::select!（biased）与交互 future 竞争。
  // 收到取消或超时时先调用 control.kill().await 终止远端进程，分别返回 exit_code=130（interrupted=true）与 124（timed_out=true），支撑远端搜索 10 秒硬超时真正杀掉远端命令。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs :: RemoteWorkspaceSearchService::request（签名）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs 中的 RemoteWorkspaceSearchService::request（签名）
- 注释草稿：
  ```rust
  // 接缝：远端搜索内部 request 方法增加 cancellation_token: Option<tokio_util::sync::CancellationToken> 参数，向下传递到 shell 命令选项。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs :: RemoteWorkspaceSearchService::request（WorkspaceCommandOptions 构造）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs 中的 RemoteWorkspaceSearchService::request（WorkspaceCommandOptions 构造）
- 注释草稿：
  ```rust
  // 接缝：RemoteWorkspaceSearchService::request 构造 WorkspaceCommandOptions 时显式填入 timeout_ms 与传入的 cancellation_token，替换原 Default 展开使取消令牌真正传给远端 shell 执行层。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs :: RemoteWorkspaceSearchService::search_content
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs 中的 RemoteWorkspaceSearchService::search_content
- 注释草稿：
  ```rust
  // 接缝：远端搜索服务 search_content 增加 cancellation_token 形参并透传 self.request(Request::Content(request), cancellation_token)。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs :: RemoteWorkspaceSearchService::try_search_content
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs 中的 RemoteWorkspaceSearchService::try_search_content
- 注释草稿：
  ```rust
  // 接缝：探测用 try_search_content 内部调用 self.request 时显式传 None 取消令牌，适配 request 新签名并保持探测调用原行为。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs :: RemoteWorkspaceSearchService::glob
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs 中的 RemoteWorkspaceSearchService::glob
- 注释草稿：
  ```rust
  // 接缝：远端搜索服务 glob 增加 cancellation_token 形参并透传 self.request(Request::Glob(request), cancellation_token)。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs :: RemoteWorkspaceSearchService（get_index_status 与 index 内的 self.request 调用）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs 中的 RemoteWorkspaceSearchService（get_index_status 与 index 内的 self.request 调用）
- 注释草稿：
  ```rust
  // 接缝：get_index_status 与 index 调用 self.request 时显式补 None 取消令牌参数，适配 request 新增形参而不改变索引与状态查询行为。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs :: remote_index_survives_worker_exit_and_searches_current_files（search_content 测试调用）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_search/service.rs 中的 remote_index_survives_worker_exit_and_searches_current_files（search_content 测试调用）
- 注释草稿：
  ```rust
  // 接缝：测试函数 remote_index_survives_worker_exit_and_searches_current_files 内三处 search_content 调用（original_needle、edited_needle 与外部路径）补传 None 第二参数，适配新增取消令牌形参。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/remote_ssh/workspace_search/disabled.rs :: RemoteWorkspaceSearchService（services-integrations disabled 桩 search_content / glob）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/remote_ssh/workspace_search/disabled.rs 中的 RemoteWorkspaceSearchService（services-integrations disabled 桩 search_content / glob）
- 注释草稿：
  ```rust
  // 接缝：services-integrations disabled 桩实现的 search_content 与 glob 同步增加 _cancellation_token 形参，与非 disabled 实现保持相同方法签名。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/mcp/server/process.rs :: MCPServerProcess::start_with_environment_policy_and_timeouts（stderr_tail 与握手失败诊断）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/mcp/server/process.rs 中的 MCPServerProcess::start_with_environment_policy_and_timeouts（stderr_tail 与握手失败诊断）
- 注释草稿：
  ```rust
  // 接缝：在启动 MCP stdio 进程时创建共享 stderr_tail 缓冲传给 spawn_stderr_drain；当 handshake() 失败时先从 self.stderr_task 取出排空任务并以 200ms 超时短暂等待收尾，再读取缓冲尾部文本。
  // 若 stderr 尾部非空则拼成 "{e}; stderr: {detail}" 写入 MCPServerStatus::Failed 的失败原因，原 Err(e) 返回值保持不变，既便于定位 OpenAlgo MCP 启动失败根因又不破坏上游错误返回契约。
  ```

### crates/wiring/seams.json :: src/crates/services/services-integrations/src/mcp/server/process.rs :: spawn_stderr_drain（stderr_tail 参数与有界尾部缓冲）
- 归类：定制
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/services/services-integrations/src/mcp/server/process.rs 中的 spawn_stderr_drain（stderr_tail 参数与有界尾部缓冲）
- 注释草稿：
  ```rust
  // 接缝：spawn_stderr_drain 增加第 4 个参数 stderr_tail: Arc<std::sync::Mutex<Vec<u8>>>，持续读取子进程 stderr 防 OS 管道写满阻塞子进程。
  // 每次读到新字节追加进 tail 并从头丢弃超出 2048 字节的部分，把内存占用封顶在最后 2KB 诊断信息，同时保留原有前若干块的 debug 日志限流。
  ```

### crates/wiring/seams.json :: src/crates/execution/tool-execution/src/search/grep_search.rs :: CancelSearchOnDrop
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/execution/tool-execution/src/search/grep_search.rs 中的 CancelSearchOnDrop
- 注释草稿：
  ```rust
  // 接缝：把 CancelSearchOnDrop 结构体及其 tuple 字段放开为 pub，使宿主 core crate 的 Grep/Glob 工具能跨 crate 构造该守卫并依赖其 Drop 语义在 future 被取消或 drop 时自动取消底层搜索。
  ```

### crates/wiring/seams.json :: src/crates/execution/tool-execution/src/search/glob_search.rs :: collect_local_glob 与 collect_local_glob_cancellable
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/execution/tool-execution/src/search/glob_search.rs 中的 collect_local_glob 与 collect_local_glob_cancellable
- 注释草稿：
  ```rust
  // 接缝：原 collect_local_glob 改为委托新私有函数 collect_local_glob_cancellable 并传 None 保持原行为；collect_local_glob_cancellable 额外接收 Option<SearchCancellation> 供可取消入口传入令牌。
  ```

### crates/wiring/seams.json :: src/crates/execution/tool-execution/src/search/glob_search.rs :: glob_search 顶层 use（SearchCancellation）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/execution/tool-execution/src/search/glob_search.rs 中的 glob_search 顶层 use（SearchCancellation）
- 注释草稿：
  ```rust
  // 接缝：glob_search.rs 从 super::grep_search 导入 SearchCancellation，使本地 glob 遍历与 grep 共用同一取消令牌类型。
  ```

### crates/wiring/seams.json :: src/crates/execution/tool-execution/src/search/glob_search.rs :: collect_local_glob_cancellable（matcher 与 cancellation 克隆）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/execution/tool-execution/src/search/glob_search.rs 中的 collect_local_glob_cancellable（matcher 与 cancellation 克隆）
- 注释草稿：
  ```rust
  // 接缝：在 collect_local_glob_cancellable 的并行 worker 闭包准备处，为每个并行遍历 worker 克隆 cancellation 句柄，使各线程独立读取同一底层取消标志。
  ```

### crates/wiring/seams.json :: src/crates/execution/tool-execution/src/search/glob_search.rs :: collect_local_glob_cancellable（WalkBuilder 的 Box::new(move |entry| 回调）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/execution/tool-execution/src/search/glob_search.rs 中的 collect_local_glob_cancellable（WalkBuilder 的 Box::new(move |entry| 回调）
- 注释草稿：
  ```rust
  // 接缝：在 ignore WalkBuilder 并行回调 Box::new(move |entry| 入口检查 cancellation.is_cancelled()，一旦取消立即返回 WalkState::Quit 终止文件树遍历，而非等整棵树扫完才丢弃结果。
  ```

### crates/wiring/seams.json :: src/crates/execution/tool-execution/src/search/glob_search.rs :: execute_local_glob / execute_local_glob_with_cancellation / execute_local_glob_cancellable
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/execution/tool-execution/src/search/glob_search.rs 中的 execute_local_glob / execute_local_glob_with_cancellation / execute_local_glob_cancellable
- 注释草稿：
  ```rust
  // 接缝：保留原公开 execute_local_glob 签名并委托 execute_local_glob_cancellable(request, None)；新增公开 execute_local_glob_with_cancellation 供 Grep/Glob 工具接缝传入 SearchCancellation，统一汇入私有 execute_local_glob_cancellable。
  ```

### crates/wiring/seams.json :: src/crates/execution/tool-execution/src/search/glob_search.rs :: execute_local_glob_cancellable（collect_local_glob_cancellable 调用）
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/execution/tool-execution/src/search/glob_search.rs 中的 execute_local_glob_cancellable（collect_local_glob_cancellable 调用）
- 注释草稿：
  ```rust
  // 接缝：execute_local_glob_cancellable 内部改调 collect_local_glob_cancellable 并把自身收到的 cancellation 继续透传给目录遍历层。
  ```

### crates/wiring/seams.json :: src/crates/execution/tool-execution/src/search/grep_search.rs :: SearchCancellation::from_parent
- 归类：转换
- 接缝类型：head/replacement 替换
- 原生锚点：上游 openbitfun src/crates/execution/tool-execution/src/search/grep_search.rs 中的 SearchCancellation::from_parent
- 注释草稿：
  ```rust
  // 接缝：在 SearchCancellation 的 impl 中新增 from_parent(parent: &tokio_util::sync::CancellationToken) 构造器，以 parent.child_token() 生成子令牌。
  // 子 token 随父工具取消令牌级联取消以中止底层 ignore 遍历，而单次搜索主动取消子 token 不会反向取消父会话令牌。
  ```
## C MiniApp 壳层、桥接、启动与内置 Agent/技能资产

原生契约总纲（本章节所有 hunk 的共同上游依据，模块＋语义符号锚定）：

1. **远控 host frame 容器链**：公网远控页地址形如 `https://<host>/b/<64hex bundleId>/index.html`。上游 `src/nsh-ui/src/ui/miniAppFrame.tsx` 的 `webHostContext()` 识别 `/b/<bundleId>/` 路径后返回非 null，`WebHostedMiniAppFrame` 原生请求 `${origin}/obp/miniapp-frame.html`；该路径在公网链路被 nginx 反代至 link-gateway `/obp/{device_id}`（强制 WebSocket Upgrade），普通 GET 返回 4xx，导致 `MINIAPP_FRAME_HTML` 不执行、`srcdoc` 不注入而静默白屏。若退回 `<WebView html>` srcdoc 分支，会继承主 shell `PAGE_CSP`（`script-src` 无 `'unsafe-inline'`）拦掉 `compiler.rs` 生成的内联桥脚本，因此必须保留独立 host frame 页接法，把 `frameSrc` 指向同 origin 同 bundle 前缀下的静态 bundle 内文件 `<bundle prefix>b/<bundleId>/.obf-miniapp-frame.html#<encodeURIComponent(channelId)>`，由 `src/nsh-ui/web/ui-loader.js` 的 Service Worker `handle` 分支直接回包。`webHostContext()` 的 `/app/` 排除保持上游原文不动。
2. **bundle 内 frame 页响应契约（含 opaque origin 祖先检查适配）**：上游 `src/crates/adapters/obp/src/server/http.rs` 的 `miniapp_frame_html` 返回 `MINIAPP_FRAME_HTML` 并携带 `Content-Type: text/html; charset=utf-8`、`Content-Security-Policy: MINIAPP_FRAME_CSP`、`Cache-Control: no-store`、`X-Frame-Options: SAMEORIGIN`（上游 `MINIAPP_FRAME_CSP` 含 `frame-ancestors 'self'` 且允许 `'unsafe-inline'` script）。但 NSH web runtime 外层 `<WebView src>` 的 sandbox **无 `allow-same-origin`**，外层 document 是 opaque origin；若下发 `frame-ancestors 'self'` 或 `X-Frame-Options: SAMEORIGIN`，浏览器检查祖先 origin 必失败而拒绝渲染该 frame 页。因此种子 `ui-loader.js` 在 `!record` 判断之后返回 `...servedHeaders(MINIAPP_FRAME_PAGE)`、`Content-Type: text/html; charset=utf-8`、`Content-Security-Policy: MINIAPP_FRAME_CSP`、`Cache-Control: no-store`（**不带 `X-Frame-Options`**），并由 `scripts/seams.mjs` 的 `materializeMiniAppFramePage` 从成品 `http.rs` 提取真实 CSP 后按 `;` 拆分、剔除 `frame-ancestors` 指令再以 `; ` 连接（校验含 `unsafe-inline` 且不含 `frame-ancestors`/`;;`/尾分号），同时提取 `r#"..."#` HTML 字面量替换 `ui-loader.js` 内两个唯一占位常量，不在种子手抄 HTML、不加 `allow-same-origin`、不写显式 origin。
3. **宿主多语桥原生契约**：上游 `bridge_builder.rs` 注入的 `window.app.t(table, fallback)` 第一参为 `{ 'zh-CN': ..., 'zh-TW': ..., 'en-US': ... }` 表对象，查词回退顺序为 `_locale` 对应值 →（`_locale` 以 `zh` 开头时）`table['zh-CN']` → `table['en-US']` → `table['zh-CN']` → 表内首个值 → `fallback`；`app.locale` 为 getter 返回桥内 `_locale`；`app.on(event, fn)` / `app.off(event, fn)` 操作公开事件表 `_eventHandlers[event]` 可正常退订，`localeChange` 触发时桥内先把 `payload.locale`（若存在且为字符串）写入 `_locale` 并设 `<html lang>`，随后向 `_eventHandlers['localeChange']` 回调传字符串 `_locale`；而 `app.onLocaleChange(fn)` 推入 `_lifecycleHandlers.localeChange` 且无公开移除接口。种子统一用 `app.on('localeChange', cb)` / `app.off('localeChange', cb)`（`cb` 实参兼容 locale 字符串并回退 `app.locale`），严禁读写 `_lifecycleHandlers`。宿主侧 `src/nsh-ui/src/spaceFrame.ts` 的 `SpaceFrameSession` 种子接缝在 ready、`openbitfun/request-locale` 回复与 `currentLocale()` effect 中推送 `localeChange` 并返回 `currentLocale()`。
4. **Worker 生命周期与后端会话契约**：宿主 MiniApp worker 池会在 45s 租约到期、idle/LRU 回收或 `close_view` 时终止并重启 JS worker，worker 进程内纯内存状态随之丢失。上游 OpenAlgo 登录态依赖 Flask HttpOnly `session` cookie（存于 `worker.js` cookie jar），UI 偏好才用 `localStorage`；`worker.js` 因此把 `cookies` 序列化落盘到 `<release>/app/data/session-cookies.json` 跨 worker 回收保留，并以 `sessionCookieGen` 代次防止并发旧响应覆盖新会话 cookie。OpenAlgo `/health/status` 在依赖健康项 `fail` 时返回 HTTP 503 但 JSON `serviceId` 仍为 `"openalgo"`，200/503 加 `serviceId` 匹配才代表后端进程在线。后端启停由 `openalgo_start.py` 幂等 `launch()` 与 `StartupMutex` 保证单实例复用，不随宿主/worker 退出自动杀后端。
5. **外链、401 与动态模块契约**：外链经原生 `app.system.openExternal(url)`（`host.open_external` 权限）打开，内部路径与 loopback 后端地址不交给 `openExternal`（远控下查看端回环指向查看端本机）；`mailto:` 在非 window 模式的 `SpaceFrameSession` scheme 校验中被拒属上游宿主边界，种子不造旁路。自定义指标经 `customIndicatorPlugin` 与 `entry.tsx` 的 `__oaLoadCustomModule` 以 Blob URL 执行动态 `import()`，故 `bridge_builder.rs` 的 `script-src` 需含 `blob:`。上游 `src/api/client.ts` axios 401 拦截器原生写 `window.location.href = '/login'`，在 srcdoc/MemoryRouter 下由 `specialAstRewrites` 转为 `globalThis.__openalgoUnauthorized()` 内部跳转。

### scripts/openalgo-miniapp.mjs :: I18N_VIRTUAL_ID / I18N_RESOLVED_ID / I18N_DISPLAY_ATTRS / I18N_OBJECT_LABEL_KEYS / I18N_BUSINESS_TEXT
- 归类：定制
- 原生锚点：Vite 插件 resolveId/load 虚拟模块约定；openbitfun bridge_builder.rs app.t(table, fallback) 与 window.app.locale
- 注释草稿：
  ```js
  // 定义虚拟多语模块标识 virtual:openalgo-i18n 与内部解析名 \0openalgo-i18n，供转换源码导入 t、useT、useLocale、LocaleContext。
  // I18N_DISPLAY_ATTRS 列出参与 AST 翻译的 21 个 JSX 展示属性（label/title/aria-label/placeholder/description/hint/note/meta/caption/heading/alt/text/noun/footnote/sub/content/message/header/emptyText/confirmText/tooltip）。
  // I18N_OBJECT_LABEL_KEYS 列出配置对象中直接翻译或改 getter 的 17 个展示键（label/title/subtitle/caption/heading/hint/placeholder/sub/tooltip/footnote/text/content/body/message/header/emptyText/confirmText）；description 由 descOk 单独判定。
  // I18N_BUSINESS_TEXT 列出绝不翻译的 22 个业务/协议枚举值（BUY/SELL/LIMIT/MARKET/NRML/MIS/CNC/BO/CO/CE/PE/SL/SL-M 与 HTTP 方法、SH/SZ/BJ 等）。
  // AST_IGNORE_KEYS 列出 AST 遍历时跳过的元数据字段（loc/start/end/range/comments/tokens/parent 等），防止遍历位置对象死循环。
  ```

### scripts/openalgo-miniapp.mjs :: loadFrontendParser(frontend)
- 归类：定制
- 原生锚点：Node.js createRequire 与 frontend/package.json 依赖声明
- 注释草稿：
  ```js
  // 以原料前端目录的 package.json 为基准通过 createRequire 加载其自身安装的 @babel/parser。
  // 保证语法插件（jsx、typescript）与上游构建链一致，不引入额外全局依赖。
  ```

### scripts/openalgo-miniapp.mjs :: isUpperName(value)
- 归类：定制
- 原生锚点：React 组件标识符首字母大写命名约定
- 注释草稿：
  ```js
  // 判断字符串是否以大写字母开头，供组件函数识别使用。
  ```

### scripts/openalgo-miniapp.mjs :: isComponentFunction(node, parent)
- 归类：定制
- 原生锚点：React 函数组件、默认导出组件与 memo/forwardRef 包装函数 AST 形态
- 注释草稿：
  ```js
  // 识别首字母大写函数声明、默认导出函数、大写变量绑定的箭头/函数表达式以及 memo/forwardRef 回调为组件函数。
  // 排除普通工具函数与事件回调，确保只在组件边界内插入 useT Hook。
  ```

### scripts/openalgo-miniapp.mjs :: ownerComponent(stack) / isInsideClassBody(stack)
- 归类：定制
- 原生锚点：React Hooks 只能在函数组件顶层执行的规则与 class 组件生命周期边界
- 注释草稿：
  ```js
  // ownerComponent 沿 AST 父节点栈由内向外回溯所属函数组件，遇到 ClassBody/ClassMethod/ObjectMethod/ClassProperty 立即返回 null。
  // isInsideClassBody 单独判定节点是否位于 class 体内：class 组件 render 与顶层常量不注入 useT Hook（避免破坏 class 语义与顶层 Hook 规则），由 locationRewrites 与 t 桥补齐关键展示位。
  ```

### scripts/openalgo-miniapp.mjs :: makeKeyNormalizer(ROWS)（含 norm / cleanShape / allowedByContext）
- 归类：定制
- 原生锚点：locales.json 三语词表键与宿主 window.app.t(table, fallback) 查表契约；JSX 空白规范化
- 注释草稿：
  ```js
  // 返回 norm(s)：把连续空白折叠为单个空格并 trim，使 JSXText 换行缩进与多行模板文本与 locales.json 的 key 精确对齐。
  // cleanShape(key) 不设长度上限（长段落正常翻译），要求规范化后的 key 非空且存在于 ROWS，并排除：I18N_BUSINESS_TEXT 业务枚举、URL、纯文件路径/文件名/扩展名、纯小写标识符或 kebab-case、短 UPPER_SNAKE 常量、时长串、以 [ 或 { 开头的代码/JSON、HTTP 方法加空格前缀、SVG path、无空格含 . 或 : 的标识符或含 tailwind 前缀串、纯 {{...}} 占位（除非同时含至少两个英文单词形态）、tailwind 多类名串。
  // allowedByContext(key, ctx) 保护 Open/Close/Low/High/Day/Week/Month/Year/Change 等在行情字段语境下的歧义单词不被误翻。
  ```

### scripts/openalgo-miniapp.mjs :: displayI18nReplacements(code, ROWS, parser, isTSX = true, filePath = '')
- 归类：定制
- 原生锚点：Babel AST 区间替换与 React Hooks 规则；window.app.t 查表与虚拟模块 useT
- 注释草稿：
  ```js
  // 用 loadFrontendParser 解析源码，先执行 visitIds 收集已有标识符供 uniqueName 避让，再收集 comparedLiterals（===/!==/==/!= 字面量、SwitchCase.test、.includes/.has/.startsWith/.endsWith/.indexOf 字符串参数）防止翻译参与比较的业务枚举。
  // objectDescExcluded 对路径含 /src/lib/agent/ 或 /src/components/agent/viz/ 的文件关闭 description 翻译（面向 LLM 的工具 prompt/schema 描述而非 UI 文案）。
  // walk 在组件函数体内翻译 JSXText、21 项展示 JSX 属性、JSXExpressionContainer、多子文本插值复合 JSX、纯字符串 ArrayExpression（排除 bannedProp 业务键、全大写常量与比较字面量）、ObjectProperty（I18N_OBJECT_LABEL_KEYS 或满足 descOk 的 description，且排除 prompt/systemPrompt/instructions/schema/params/properties/name 兄弟键及无 label 的 schema type 对象，改写为返回 plainTAlias(key) 的 getter）、toast/alert 调用，并在组件内注入 const <tAlias> = useT()。
  // 所有 JSX 属性 value、订单方向/产品/价格枚举、节点类型 id、endpoint、JSON body key 均因 bannedProp/comparedLiterals/业务词表保护而不翻译。
  ```

### scripts/openalgo-miniapp.mjs :: displayI18nReplacements.visitIds
- 归类：定制
- 原生锚点：Babel AST 标识符收集与命名空间避让
- 注释草稿：
  ```js
  // 递归遍历 AST 收集全部 Identifier 与 JSXIdentifier 名称到 identNames 集合（跳过 AST_IGNORE_KEYS）。
  // 供 uniqueName 生成不与现有变量冲突的 __oaT/__oaUseT 别名。
  ```

### scripts/openalgo-miniapp.mjs :: displayI18nReplacements.uniqueName
- 归类：定制
- 原生锚点：JavaScript 标识符唯一性约束
- 注释草稿：
  ```js
  // 以给定基础名循环追加下划线直至不在 identNames 中，登记后返回，避免插入变量遮蔽文件原有绑定。
  ```

### scripts/openalgo-miniapp.mjs :: displayI18nReplacements.pushEdit
- 归类：定制
- 原生锚点：源码字符区间 [start, end) 编辑约束
- 注释草稿：
  ```js
  // 在 edits 数组中登记替换区间，若与已有区间重叠则拒绝并返回 false，防止嵌套 JSX 或属性重复改写损坏语法。
  ```

### scripts/openalgo-miniapp.mjs :: displayI18nReplacements.renderExpr
- 归类：定制
- 原生锚点：JavaScript StringLiteral/TemplateLiteral/BinaryExpression/ConditionalExpression/LogicalExpression AST 语义
- 注释草稿：
  ```js
  // 将字符串表达式翻译为 <tAlias>(key) 调用并返回生成代码串：StringLiteral 避开 comparedLiterals 与 cleanShape 拒绝项。
  // TemplateLiteral 把 ${expr} 位置替换为 {0}/{1} 占位（保留原表达式代码拼在 t() 第二参或占位数组），整体作为一个完整句子查表，避免拆碎语序。
  // BinaryExpression '+'：两侧均可静态求值为字符串时先合并成一个完整句子再翻译；含动态表达式时把相邻静态段合并翻译并保留段首/段尾原有空格后再用 '+' 连接，不吞空格语义。
  // ConditionalExpression 与 LogicalExpression 递归处理分支字符串；pushEdit 拒绝区间重叠。
  ```

### scripts/openalgo-miniapp.mjs :: displayI18nReplacements.walk（含 objectDescExcluded / comparedLiterals / descOk）
- 归类：定制
- 原生锚点：React JSX AST、配置对象展示键与 LLM prompt/schema 字段区分
- 注释草稿：
  ```js
  // 递归遍历 AST 子节点（跳过 AST_IGNORE_KEYS 与含冲突的 ObjectProperty/JSXAttribute 值子树），只对 ownerComponent 判定为组件函数的子树应用 JSX 翻译与 useT 注入。
  // JSX 属性名命中 I18N_DISPLAY_ATTRS 且非业务枚举、无比较引用时翻译其字符串值；value 属性永不翻译。
  // ObjectProperty 命中 I18N_OBJECT_LABEL_KEYS 直接改写 getter；description 在 !objectDescExcluded、无 schema/prompt 兄弟键且非枚举比较值时同样改写 getter。
  ```

### scripts/openalgo-miniapp.mjs :: miniappI18nPlugin(frontendDir, i18nDataPath, onFileTransform)
- 归类：定制
- 原生锚点：Vite resolveId/load/transform 插件钩子与上游 frontend 目录源码只读转换（不改 OpenAlgo 磁盘源码）
- 注释草稿：
  ```js
  // Vite 插件：resolveId 拦截 virtual:openalgo-i18n；transform 对 /src/ 下 .ts/.tsx 先执行 specialAstRewrites(code, filePath, ROWS) 再执行 displayI18nReplacements，经 applyAstEdits 自后向前应用不重叠区间编辑并回调 onFileTransform。
  // load 对虚拟模块返回 4 个导出：t（查 ROWS 并调 globalThis.app.t(row, key)，values 替换 {0} 等占位）、LocaleContext（React.createContext({ locale: globalThis.app?.locale || 'en-US', t })）、useT（useContext(LocaleContext).t）、useLocale（useContext(LocaleContext).locale）。
  ```

### scripts/openalgo-miniapp.mjs :: locationRewrites
- 归类：转换
- 原生锚点：openalgo frontend/src 内 window.location.href 导航锚点与模块顶层/类组件展示位（不含 usePageTitle.ts、PageHeading.tsx、BotSidePanel.tsx）
- 注释草稿：
  ```js
  // 按文件路径后缀映射 [from, to] 锚点对（applyPairs 遇锚点缺失即抛错）：仅保留 navPlace.ts（__openalgoT 包 title/parents）、types/option-chain.ts、ColumnConfigDropdown.tsx、OptionChainPanel.tsx、WatchlistPanel.tsx、ErrorBoundary.tsx（globalThis.__openalgoT）与 api/admin.ts、BrokerAuthSignOut.tsx、ChargesReport.tsx、Analyzer.tsx、BrokerSelect.tsx、Historify.tsx、RateLimited.tsx、ResetPassword.tsx、SandboxPnL.tsx、ServerError.tsx 等必要导航/展示锚点。
  // 不含 usePageTitle.ts、PageHeading.tsx、BotSidePanel.tsx（由 specialAstRewrites 与 AST 统一处理），不访问桥内部 _lifecycleHandlers 字段。
  ```

### scripts/openalgo-miniapp.mjs :: navBridgeCode
- 归类：定制
- 原生锚点：react-router-dom useNavigate 与 openbitfun bridge_builder.rs system.openExternal
- 注释草稿：
  ```js
  // 定义内联注入到 App.tsx 的 OpenAlgoNavBridge 组件代码串：挂载 __openalgoNavigate 与 __openalgoBrokerLoginUrl 全局函数并在卸载时删除。
  // 内部路径走 nav 跳转，导出端点走 fetch Blob 下载，登出走带凭证请求后跳登录页，外部链接经 __openalgoOpenExternal 交给系统浏览器。
  ```

### scripts/openalgo-miniapp.mjs :: openAlgoRouterPlugin(rewrites, bridgeCode)
- 归类：定制
- 原生锚点：react-router-dom BrowserRouter/MemoryRouter 与 Vite transform 钩子
- 注释草稿：
  ```js
  // 返回 pre 插件：对命中 locationRewrites 后缀的文件执行锚点对替换，对 src/App.tsx 将 BrowserRouter 改为 MemoryRouter 并挂载 OpenAlgoNavBridge 与导航桥代码。
  // 适配 MiniApp srcdoc/虚拟源无真实 History 地址栏的容器约束。
  ```

### scripts/openalgo-miniapp.mjs :: buildOpenAlgoMiniAppBundle(frontendDir, environment)
- 归类：定制
- 原生锚点：OpenAlgo frontend Vite 构建链、Vite define、src/lib/trading/backtestWorker.ts 与 backtestRun.ts 内联 fallback 契约
- 注释草稿：
  ```js
  // 在临时 staging 中复制 frontend 配置并把 virtual:openalgo-i18n 与 miniappI18nPlugin、openAlgoRouterPlugin、customIndicatorPlugin、stripFontAssetsPlugin 接入 OpenAlgo 原生 Vite build，单文件 ESM 产物输出后内联进 MiniApp ui.js，过程不修改吸收树 OpenAlgo 源码。
  // define 只设 global='globalThis'、process.env='{}'、process.env.NODE_ENV='"production"' 与 import.meta.resolve='undefined'，不设 'import.meta.url' define（Vite 原生默认处理 import.meta.url；上游运行时代码中唯一 import.meta.url 消费者是 backtestWorker.ts 的 new URL('./backtestWorkerEntry.ts', import.meta.url)）。
  // 单文件 inlineDynamicImports: true 与 CSP worker-src blob: 下，回测走上游 backtestWorker.ts new Worker 失败使 runOnWorker reject → backtestRun.ts 原生 catch 回退内联 backtest 纯函数计算（计算语义不变，属已知性能边界；不引私有 worker loader 或额外构建插件）。
  ```

### scripts/openalgo-miniapp.mjs :: customIndicatorPlugin
- 归类：定制
- 原生锚点：openalgo frontend/src/lib/trading/customIndicators.ts 中 import(/* @vite-ignore */ urlOf(mod))
- 注释草稿：
  ```js
  // 在构建期将 customIndicators.ts 的 HTTP URL 动态 import 锚点替换为 pending = limited(() => globalThis.__oaLoadCustomModule(urlOf(mod)))。
  // 使自定义指标经桥接 fetch 拉源码后走 blob: 模块加载，绕过虚拟源无法直连 127.0.0.1 脚本 URL 的限制。
  ```

### scripts/openalgo-miniapp.mjs :: stripFontAssetsPlugin
- 归类：定制
- 原生锚点：Vite generateBundle 钩子与 CSS @font-face 规则
- 注释草稿：
  ```js
  // 在产物生成后清理 .css 资产中的 @font-face 块，避免构建产物引用外部字体文件在 MiniApp 虚拟源或离线环境下加载失败。
  ```

### crates/wiring/seams.json :: src/nsh-ui/src/ui/miniAppFrame.tsx :: WebHostedMiniAppFrame（framePathname / bundleFrame / frameSrc，2 条接缝）
- 归类：转换
- 原生锚点：上游 src/nsh-ui/src/ui/miniAppFrame.tsx 的 WebHostedMiniAppFrame、webHostContext()、channelId 与 iframe src 契约
- 注释草稿：
  ```tsx
  // seams.json 对 src/ui/miniAppFrame.tsx 仅保留 2 条接缝（webHostContext 保持上游原函数不动（含 /app/ 排除），不新增 hostPathname prop）：
  // 1) after/insert 接缝：锚定 const channelId = `obf-space-${++nextWebFrameChannelId}-${Math.random().toString(36).slice(2, 8)}`; 之后插入 framePathname、bundleFrame（正则 /^(.*\/)b\/([0-9a-f]{64})(?:\/|$)/）与 frameSrc（命中拼 `${props.hostOrigin}${bundleFrame[1]}b/${bundleFrame[2]}/.obf-miniapp-frame.html#${encodeURIComponent(channelId)}`，否则回退 `${props.hostOrigin}/obp/miniapp-frame.html#${encodeURIComponent(channelId)}`）。
  // 2) head/replacement 接缝：把 JSX 行 src={`${props.hostOrigin}/obp/miniapp-frame.html#${encodeURIComponent(channelId)}`} 替换为 src={frameSrc}（channelId 编码方式与上游一致）。
  // 效果：公网 /b/<64hex>/index.html 下 host frame 改走 bundle 内静态路径 /b/<64hex>/.obf-miniapp-frame.html（由浏览器本地 Service Worker ui-loader 直接响应，不经公网 /obp/* WebSocket 反代），非 bundle 路径回退原生 /obp/miniapp-frame.html（本地桌面与本地 OBP 服务不受影响）。
  ```

### crates/wiring/seams.json :: src/nsh-ui/web/ui-loader.js :: MINIAPP_FRAME_PAGE / MINIAPP_FRAME_CSP / MINIAPP_FRAME_HTML（4 条接缝）
- 归类：转换
- 原生锚点：上游 src/nsh-ui/web/ui-loader.js Service Worker loader.handle / warmBundle / 导出对象与 http.rs miniapp_frame_html 响应契约
- 注释草稿：
  ```js
  // seams.json 对 src/nsh-ui/web/ui-loader.js 共 4 条替换接缝：声明常量 MINIAPP_FRAME_PAGE = '.obf-miniapp-frame.html' 及两个带唯一标记的种子占位常量（const MINIAPP_FRAME_CSP = '/*LVPA_HTTP_RS_MINIAPP_FRAME_CSP*/'; const MINIAPP_FRAME_HTML = /*LVPA_HTTP_RS_MINIAPP_FRAME_HTML*/''; 由 materializeMiniAppFramePage 物化为真实字面量）。
  // loader.handle 中在 if (!record) {...} 之后、legacyEntry 之前插入：parsed.path === MINIAPP_FRAME_PAGE 时立即返回 new Response(MINIAPP_FRAME_HTML, { status: 200, headers: { ...servedHeaders(MINIAPP_FRAME_PAGE), 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': MINIAPP_FRAME_CSP, 'Cache-Control': 'no-store' } })。
  // 该分支不查 manifest 文件表但要求 bundle record 已存在于本浏览器（与 bundle 页同源同前缀）；刻意不带 X-Frame-Options 且物化 CSP 剔除 frame-ancestors，因为 NSH web runtime 外层 WebView sandbox 无 allow-same-origin（opaque origin），任何祖先 origin 白名单/SAMEORIGIN 检查都会拒绝渲染；外层 CSP 其余指令（含 script-src 'unsafe-inline' 与 worker-src blob:）原样保留。
  // 两条 after/insert 与两条 head/replacement 分工：常量声明用 after/insert、导出对象加 MINIAPP_FRAME_PAGE 用 after/insert；handle 分支与 warmBundle navigate 排除条件用 head/replacement（后者改为 parsed.path !== REALM_PAGE && parsed.path !== FIGURE_PAGE && parsed.path !== MINIAPP_FRAME_PAGE，避免把 frame 页当导航页预取干扰）。
  ```

### scripts/openalgo-miniapp.mjs :: applyAstEdits / specialAstRewrites
- 归类：转换
- 原生锚点：上游 src/api/client.ts axios 401 拦截器、src/hooks/usePageTitle.ts、src/components/layout/PageHeading.tsx、src/components/agent/bot-panel/BotSidePanel.tsx AST 契约
- 注释草稿：
  ```js
  // applyAstEdits(code, edits)：按 start 降序排序并校验不重叠后依次 slice 拼接替换文本。
  // specialAstRewrites 仅处理 4 个上游特殊文件，断言替换次数精确匹配（不匹配即 throw）：
  // 1) /src/api/client.ts：把 window.location.href = '/login' 的 AssignmentExpression 精确改写为 globalThis.__openalgoUnauthorized()（断言恰好 2 处），401 不再导航 srcdoc 地址栏而是通知 React MemoryRouter。
  // 2) /src/hooks/usePageTitle.ts：PAGE_TITLES 中存在于 ROWS 且非业务词的字符串属性改为 getter 返回 __oaPlainTitleT(key)；usePageTitle 函数体首行注入 const __oaTitleLocale = __oaUsePageLocale()，把依赖为 [pathname] 的 useEffect 改为 [pathname, __oaTitleLocale]（pathname 数组字符串存在时同步处理），顶部注入 useLocale 与 t 的 import。
  // 3) /src/components/layout/PageHeading.tsx：PageHeading 函数体首行插入 __oaUseHeadingT() 使组件订阅 locale context 随语言切换重渲染（标题文本本身由 displayI18nReplacements 翻译）。
  // 4) /src/components/agent/bot-panel/BotSidePanel.tsx：PAGE_TITLES 的 2 处 MemberExpression 读取包为 __oaPlainPanelT(...) 并在 BotSidePanel 首行注入 __oaUsePanelT()，页面标题随 locale context 重渲染自动刷新。
  ```

### scripts/seams.mjs :: materializeMiniAppFramePage / readSeamConstant
- 归类：转换
- 原生锚点：上游 src/crates/adapters/obp/src/server/http.rs 的 const MINIAPP_FRAME_CSP: &str 与 const MINIAPP_FRAME_HTML: &str = r#"..."# 符号字面量
- 注释草稿：
  ```js
  // readSeamConstant 从 Rust 常量表达式片段（正则捕获组不含闭合双引号，调用方须补回尾部双引号 readSeamConstant(`${cspMatch[1]}"`)）中提取并拼接全部双引号字符串字面量内容（处理续行反斜杠），结果为空则 throw。
  // materializeMiniAppFramePage() 读取 seamRoot()/src/crates/adapters/obp/src/server/http.rs（CRLF 归一 LF），按语义符号正则提取 MINIAPP_FRAME_CSP 字符串字面量值与 MINIAPP_FRAME_HTML 的 r#"..."# 原始串内容：CSP 按 ';' 拆分、trim、过滤空项与 startsWith('frame-ancestors') 的指令后以 '; ' 重新连接；断言 csp 含 unsafe-inline、不含 frame-ancestors、不含 ';;'、不以 ';' 结尾，且 html 以 <!doctype html> 开头，任一提取或形态断言失败立即 throw 中断合成绝不静默写空串。
  // 随后在 .lvpa/src/nsh-ui/web/ui-loader.js 中校验含 /*LVPA_HTTP_RS_MINIAPP_FRAME_CSP*/ 与 /*LVPA_HTTP_RS_MINIAPP_FRAME_HTML*/ 标记的常量行各唯一命中，用 JSON.stringify(csp)（已剔除 frame-ancestors）与 JSON.stringify(html) 生成合法 JS 字符串字面量替换，保证种子不手抄 HTML，且下发 CSP 适配无 allow-same-origin 的 opaque origin 外层 frame。
  ```

### scripts/openalgo-miniapp-entry.tsx :: call
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.call(method, params)（底层 _rpc("worker.call", ...)）
- 注释草稿：
  ```tsx
  // 以 w.app.call 调用 worker.js module.exports 暴露的原生处理函数，统一 MiniApp 前端到 Worker 的 RPC 通道。
  ```

### scripts/openalgo-miniapp-entry.tsx :: t(key, values)
- 归类：转换
- 原生锚点：宿主原生 window.app.t(table, fallback) 与 locales.json 词表（key 规范化后与 ROWS 键一致）
- 注释草稿：
  ```tsx
  // 先按 String(key) 查 ROWS：未命中直接返回 String(key)；命中则调 w.app.t(row, key)（无 w.app.t 时回退 row['en-US'] || key）取得当前语言文本。
  // values 数组以 /\{(\d+)\}/g 单次替换为 values[Number(i)]（与 AST TemplateLiteral 生成的 {0} 占位格式一致，且不破坏 {{x}} 模板文本中原样保留的括号语义）。
  // 同时挂载 w.__openalgoT = t 供 locationRewrites 中 class/顶层桥接代码调用。
  ```

### scripts/openalgo-miniapp-entry.tsx :: createMemoryStorage(map) / ensureWindowStorageUsable(name)
- 归类：转换
- 原生锚点：浏览器 Storage 接口契约与 window.localStorage / sessionStorage 可写探测
- 注释草稿：
  ```tsx
  // createMemoryStorage(map) 实现标准 Storage 接口（length/key/getItem/setItem/removeItem/clear）由闭包内 Map 支撑，纯内存、不同步 app.storage、不挂全局 Map。
  // ensureWindowStorageUsable(name) 先用 window[name] 执行 __lvpa_probe__ 写/读/删探测，原生可用直接 return 不做任何 defineProperty；仅在抛错（如 srcdoc/隐私沙箱禁用 storage）时以 Object.defineProperty 挂上内存实现（失败再直接赋值兜底）。
  // 顶层调用两次处理 localStorage 与 sessionStorage 后即 createRoot 挂载，无顶层 await 预载或回写，登录态依赖 worker cookie jar 而非 localStorage。
  ```

### scripts/openalgo-miniapp-entry.tsx :: allocStreamId
- 归类：定制
- 原生锚点：worker.js http streamId 参数与 global.rpcEmit("stream", { id })
- 注释草稿：
  ```tsx
  // 生成包含时间戳基数与自增序号的页面级唯一流 ID，使页面在 RPC 发出前即可注册流接收通道。
  ```

### scripts/openalgo-miniapp-entry.tsx :: _origFetch / _OrigXHR / _OrigEventSource / _OrigWebSocket
- 归类：定制
- 原生锚点：浏览器原生 fetch/XMLHttpRequest/EventSource/WebSocket 绑定 window 引用（用于桥透传与非接管分支）
- 注释草稿：
  ```tsx
  // 在覆盖 window.fetch / XMLHttpRequest / EventSource / WebSocket 前保存原生构造器与 bind(window) 后的原生 fetch 引用。
  // 外部链接统一由 openExternalUrl 交宿主原生 system.openExternal 处理。
  ```

### scripts/openalgo-miniapp-entry.tsx :: u8ToB64 / b64ToU8
- 归类：定制
- 原生锚点：worker.call JSON RPC 的 base64 载荷与 Uint8Array 转换
- 注释草稿：
  ```tsx
  // 在 Uint8Array 与 base64 字符串间转换，u8ToB64 按 0x8000 字节分块拼字符避免 apply 参数过长栈溢出。
  ```

### scripts/openalgo-miniapp-entry.tsx :: streamChannels
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.on("worker:stream") 与 worker.js global.rpcEmit("stream")
- 注释草稿：
  ```tsx
  // 维护 streamId 到 { push, end } 通道的映射并注册 worker:stream 监听。
  // 收到 dataBase64 时解码推入对应流，done 时移除通道并以正常结束或 Error 结束流。
  ```

### scripts/openalgo-miniapp-entry.tsx :: streamBody(streamId)
- 归类：定制
- 原生锚点：WHATWG ReadableStream 底层 source（pull/cancel）与 worker streamClose RPC
- 注释草稿：
  ```tsx
  // 为 streamId 建立队列、唤醒回调与结束状态并注册到 streamChannels，返回带背压等待的 ReadableStream。
  // cancel 时清理通道并调用 worker streamClose 通知后端中止 HTTP 读取。
  ```

### scripts/openalgo-miniapp-entry.tsx :: cleanHeaders / toHeaders
- 归类：定制
- 原生锚点：HTTP 响应逐跳头与 Fetch Headers 规范
- 注释草稿：
  ```tsx
  // cleanHeaders 去除 content-encoding、content-length、transfer-encoding、connection 防止浏览器重复解码或长度校验失败。
  // toHeaders 用 Headers 迭代器把任意 HeadersInit 归一成小写键对象。
  ```

### scripts/openalgo-miniapp-entry.tsx :: isLoopback / parseUrl / useBridge / toPath
- 归类：定制
- 原生锚点：MiniApp 虚拟源地址与 loopback 后端寻址契约
- 注释草稿：
  ```tsx
  // 解析 URL 并判定请求是否应走 worker 桥：相对路径、about: 协议与 127.0.0.1/localhost/[::1] 接管，blob/data/ws/wss 及外部域名交还原生。
  // toPath 从 URL 提取 pathname+search，并兼容 about: 容器下 socket.io 路径截取。
  ```

### scripts/openalgo-miniapp-entry.tsx :: encodeBody(body, headers)
- 归类：定制
- 原生锚点：Fetch BodyInit 类型与 worker http 的 body/bodyBase64 入参
- 注释草稿：
  ```tsx
  // 把字符串、URLSearchParams、ArrayBuffer、TypedArray、Blob、FormData 等编码为文本 body 或 bodyBase64。
  // 仅在调用方未提供 content-type 时补齐表单编码类型。
  ```

### scripts/openalgo-miniapp-entry.tsx :: openParams(method, path, headers, body, stream, timeoutMs)
- 归类：定制
- 原生锚点：worker.js http(params) 参数结构契约
- 注释草稿：
  ```tsx
  // 组装方法大写、以 / 开头的路径、清洗后的请求头、编码后请求体、stream 标记与可选正数 timeoutMs。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.fetch
- 归类：定制
- 原生锚点：window.fetch(input, init) 契约（Response.redirected 与 Response.url 只读属性）与 worker.js 响应头 x-openalgo-redirected / x-openalgo-final-url
- 注释草稿：
  ```tsx
  // 覆盖全局 fetch：非桥接请求透传 _origFetch；桥接请求在 Accept 含 text/event-stream 或流参数时预分配 streamId 与 streamBody，通过 http RPC 拉取并桥接 AbortSignal 与超时取消。
  // 非流式响应读取内部头 x-openalgo-redirected 与 x-openalgo-final-url 后从返回给前端的 headers 中删除，构造 Response；若 redirected 为真则用 Object.defineProperty 把 resp.redirected 置 true、resp.url 置 finalUrl（OpenAlgo 登录页/券商跳转识别依赖 Response.redirected 与 url，普通构造的 Response 二者默认为 false/空串）。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.__oaLoadCustomModule
- 归类：定制
- 原生锚点：openalgo customIndicators.ts 自定义指标模块加载与 Blob ESM import()
- 注释草稿：
  ```tsx
  // 通过已桥接的 fetch 拉取自定义指标 JS 源码并创建 text/javascript Blob URL 执行动态 import，finally 中撤销 URL。
  // 解决 MiniApp 虚拟源与 CSP 下无法直接 import loopback HTTP 模块的问题。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR
- 归类：定制
- 原生锚点：XMLHttpRequest 接口契约与 worker.js http(params)
- 注释草稿：
  ```tsx
  // 实现 XMLHttpRequest 兼容类并赋给 window.XMLHttpRequest：非桥接 URL 委托 _OrigXHR 并代理属性与事件，桥接 URL 走 openParams 与 http 调用。
  // 支持 text、json、arraybuffer、blob 响应类型与标准 readyState 流转。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR.open(method, url, _async)
- 归类：定制
- 原生锚点：XMLHttpRequest.open 方法签名
- 注释草稿：
  ```tsx
  // 保存请求方法与地址并判断 useBridge：非桥接时实例化原生 XHR、映射状态属性与回调事件并透传已设请求头，桥接时把 readyState 置为 OPENED。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR.setRequestHeader(k, v)
- 归类：定制
- 原生锚点：XMLHttpRequest.setRequestHeader 接口
- 注释草稿：
  ```tsx
  // 原生分支转交底层 XHR，桥接分支暂存到 _reqHeaders 供 send 时组装。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR.getResponseHeader(k)
- 归类：定制
- 原生锚点：XMLHttpRequest.getResponseHeader 大小写不敏感查询
- 注释草稿：
  ```tsx
  // 原生分支委托底层对象，桥接分支在 _respHeaders 中忽略大小写查找并返回字符串或 null。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR.getAllResponseHeaders()
- 归类：定制
- 原生锚点：XMLHttpRequest.getAllResponseHeaders CRLF 拼接格式
- 注释草稿：
  ```tsx
  // 返回底层原生全部响应头字符串，或将桥接响应头格式化为 name: value\r\n 序列。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR.overrideMimeType(t)
- 归类：定制
- 原生锚点：XMLHttpRequest.overrideMimeType 接口
- 注释草稿：
  ```tsx
  // 仅在原生分支透传 MIME 覆盖调用，桥接分支不干预 worker 已解码字节。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR.abort()
- 归类：定制
- 原生锚点：XMLHttpRequest.abort 语义
- 注释草稿：
  ```tsx
  // 标记 _aborted 并中止底层请求或把状态置为 4、status 置 0 并触发 readystatechange 与 abort 回调。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR._setReady(n)
- 归类：定制
- 原生锚点：XMLHttpRequest readyState 变更通知
- 注释草稿：
  ```tsx
  // 更新 this.readyState 并调用 onreadystatechange 回调。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeXHR.send(body)
- 归类：定制
- 原生锚点：XMLHttpRequest.send 与 worker http RPC
- 注释草稿：
  ```tsx
  // 原生分支直接发送；桥接分支组装 openParams（timeout>0 时传 timeoutMs）调用 http，回填 status、响应头与按 responseType 解析的 response。
  // 完成后依次触发 readyState 2、4 与 onload，异常且未中止时触发 onerror。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource
- 归类：定制
- 原生锚点：EventSource 标准接口与 worker.js 流式 http 通道
- 注释草稿：
  ```tsx
  // 实现 SSE 客户端类并赋给 window.EventSource：非桥接地址返回原生 EventSource，桥接地址通过 worker http stream 模式拉流并在前端解析 SSE 帧。
  // 维护 CONNECTING/OPEN/CLOSED 状态、onopen/onmessage/onerror 与自动重连定时器。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource.constructor(url, init)
- 归类：定制
- 原生锚点：EventSource 构造函数与 EventSourceInit
- 注释草稿：
  ```tsx
  // 保存 url，非桥接目标直接返回 _OrigEventSource 实例，桥接目标启动异步 _connect。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource.addEventListener(type, fn)
- 归类：定制
- 原生锚点：EventTarget.addEventListener
- 注释草稿：
  ```tsx
  // 把回调追加到 _listeners[type] 列表供 _emit 分发。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource.removeEventListener(type, fn)
- 归类：定制
- 原生锚点：EventTarget.removeEventListener
- 注释草稿：
  ```tsx
  // 过滤移除 _listeners[type] 中匹配的回调引用。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource.dispatchEvent(ev)
- 归类：定制
- 原生锚点：EventTarget.dispatchEvent
- 注释草稿：
  ```tsx
  // 调用内部 _emit(ev.type, ev) 并返回 true。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource._emit(type, ev)
- 归类：定制
- 原生锚点：EventSource on<type> 属性与监听器触发顺序
- 注释草稿：
  ```tsx
  // 先调用 this["on"+type] 处理函数，再依次以当前实例为 this 调用该类型已注册的全部监听器。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource._closeStream(id)
- 归类：定制
- 原生锚点：streamChannels 映射与 worker.js streamClose RPC
- 注释草稿：
  ```tsx
  // 移除指定流通道并调用其 end，随后异步通知 worker streamClose 中止后端流。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource._fail()
- 归类：定制
- 原生锚点：EventSource 断线重连与 error 事件契约
- 注释草稿：
  ```tsx
  // 未主动关闭时关闭当前流、重置 readyState 为 0、派发 error 事件并按 _retry 毫秒延迟重新调度 _connect。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource._connect()
- 归类：定制
- 原生锚点：worker.js http({ method: "GET", stream: true, streamId }) 响应协议
- 注释草稿：
  ```tsx
  // 分配新 streamId 与 streamBody，向目标路径发起 Accept: text/event-stream 的流式请求。
  // 若期间已 close 或换代则立即清理该流；确认 r.stream 匹配后进入 OPEN 派发 open 事件并循环 reader.read 交 _drain 解析，流结束或异常进入 _fail。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource._drain(buf)
- 归类：定制
- 原生锚点：WHATWG Server-Sent Events 事件块解析规范
- 注释草稿：
  ```tsx
  // 扫描 \n\n 或 \r\n\r\n 分隔符切出完整事件块并解码文本，跳过空行与 : 注释，解析 event、data、id、retry 字段。
  // 存在 data 行时以 MessageEvent（多行 data 用 \n 连接）派发 type 或 message 事件，返回末尾未闭合字节片段。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeEventSource.close()
- 归类：定制
- 原生锚点：EventSource.close() 与 CLOSED=2 常量
- 注释草稿：
  ```tsx
  // 置 _closed=true、readyState=2，清理重连定时器并关闭当前流通道。
  ```

### scripts/openalgo-miniapp-entry.tsx :: wsBridgeSockets
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.on("worker:ws") 与 worker.js global.rpcEmit("ws", ...)
- 注释草稿：
  ```tsx
  // 维护 BridgeWebSocket 实例 ID 到实例的映射并监听 worker:ws 事件，把后端推送事件转交实例 _onWorkerEvent 处理。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket
- 归类：定制
- 原生锚点：WebSocket 标准接口与 worker.js wsOpen/wsSend/wsClose RPC
- 注释草稿：
  ```tsx
  // 实现 WebSocket 兼容类并赋给 window.WebSocket：loopback ws/wss 地址由 worker 侧 WebSocket 代理连接，其余地址委托原生 _OrigWebSocket。
  // 支持 CONNECTING/OPEN/CLOSING/CLOSED 状态、CONNECTING 期间消息队列缓冲与文本/二进制双模收发。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket.constructor(url, protocols)
- 归类：定制
- 原生锚点：WebSocket(url, protocols) 构造函数
- 注释草稿：
  ```tsx
  // 非 ws/wss 协议或非回环主机返回原生 WebSocket；回环地址生成唯一 ID 注册进 wsBridgeSockets 并调用 wsOpen，失败时派发 error 与 1006 close。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket.addEventListener(type, fn)
- 归类：定制
- 原生锚点：EventTarget.addEventListener
- 注释草稿：
  ```tsx
  // 把监听器回调加入对应类型数组。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket.removeEventListener(type, fn)
- 归类：定制
- 原生锚点：EventTarget.removeEventListener
- 注释草稿：
  ```tsx
  // 从对应类型数组移除指定回调。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket.dispatchEvent(ev)
- 归类：定制
- 原生锚点：EventTarget.dispatchEvent
- 注释草稿：
  ```tsx
  // 经 _emit 同步分发事件并返回 true。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket._emit(type, ev)
- 归类：定制
- 原生锚点：WebSocket on<type> 与监听函数调用约定
- 注释草稿：
  ```tsx
  // 先调用对应 on<type> 属性方法再遍历调用已注册监听器。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket._sendNow(data)
- 归类：定制
- 原生锚点：worker.js wsSend({ id, data | dataBase64 }) 入参契约
- 注释草稿：
  ```tsx
  // 按字符串、Blob（异步转 ArrayBuffer）、ArrayBuffer、TypedArray 分别编码为 data 或 base64 的 dataBase64 调用 wsSend。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket._onWorkerEvent(ev)
- 归类：定制
- 原生锚点：worker.js wsSessions 推送事件类型（open/message/error/close）
- 注释草稿：
  ```tsx
  // 按事件类型更新本地 readyState 并派发对应 Event：open 时冲洗 _sendQueue，message 时按 binaryType 构造 Blob 或 ArrayBuffer。
  // close 时清理 wsBridgeSockets 并派发带 code/reason/wasClean 的 CloseEvent；实例已关闭却收到迟到 open 时回发 wsClose。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket.send(data)
- 归类：定制
- 原生锚点：WebSocket.send 状态约束
- 注释草稿：
  ```tsx
  // CONNECTING 状态压入 _sendQueue 待连接后发送，OPEN 状态立即 _sendNow，其余状态抛出 Error。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BridgeWebSocket.close(code, reason)
- 归类：定制
- 原生锚点：WebSocket.close 与 worker wsClose
- 注释草稿：
  ```tsx
  // CLOSING/CLOSED 状态幂等忽略；否则置 readyState=2、_closed=true，清空发送队列并调用 wsClose（默认关闭码 1000）。
  ```

### scripts/openalgo-miniapp-entry.tsx :: isExternalUrl(raw)
- 归类：转换
- 原生锚点：URL 协议判定与 useBridge 回环/内部请求规则
- 注释草稿：
  ```tsx
  // 仅当解析后的 URL 协议为 http: 或 https: 且不命中 useBridge(u, raw)（即非 loopback、非内部接管路径）时返回 true；mailto:、非法 URL、内部路径均返回 false。
  ```

### scripts/openalgo-miniapp-entry.tsx :: openExternalUrl(raw)
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.system.openExternal(url)（_rpc('system.openExternal')）
- 注释草稿：
  ```tsx
  // 若 w.app?.system?.openExternal 存在则调用并吞掉 Promise 拒绝（避免未处理 rejection），返回 null；不设 window.open 或 _origOpen 回退，避免远控下私开 127.0.0.1 或 srcdoc 弹窗。
  // 仅由确认的外部公网 URL 调用；内部路径与 loopback URL 不传入本函数。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.__openalgoOpenExternal
- 归类：定制
- 原生锚点：OpenAlgoNavBridge 与 w.open 的外部链接桥接点
- 注释草稿：
  ```tsx
  // 把 openExternalUrl 暴露为全局 __openalgoOpenExternal，供路由导航桥在识别外部 URL 时调用宿主原生外链打开能力。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.open
- 归类：转换
- 原生锚点：window.open(url, target, features)、worker http Blob 下载与宿主 system.openExternal
- 注释草稿：
  ```tsx
  // http(s) 且 useBridge 命中的内部/回环 URL：经 worker http GET 拉取后按 content-disposition 解析文件名触发 Blob <a download> 下载并延迟 revokeObjectURL，返回 null。
  // 命中 isExternalUrl 的外部 URL 调 openExternalUrl；非 mailto: 的内部路径调 __openalgoNavigate 走 MemoryRouter；其余返回 null。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.__openalgoUnauthorized / lastUnauthorizedAt
- 归类：转换
- 原生锚点：上游 src/api/client.ts axios 401 拦截器（经 specialAstRewrites 改写）与 useAuthStore/useBrokerStore、MemoryRouter 导航
- 注释草稿：
  ```tsx
  // 供 specialAstRewrites 把上游 axios 401 的 window.location.href = '/login' 改写为 globalThis.__openalgoUnauthorized() 后调用。
  // 调用 useAuthStore.getState().logout() 与 useBrokerStore.getState().clearCapabilities() 清理前端登录态；以 1 秒节流调用 w.__openalgoNavigate?.('/login') 走 MemoryRouter 内部跳转，绝不写 window.location 导致 srcdoc 整页重载崩溃。
  ```

### scripts/openalgo-miniapp-entry.tsx :: document.addEventListener('click', ..., true)
- 归类：转换
- 原生锚点：document 捕获阶段 click 事件、SpaceFrameSession scheme 校验与 react-router MemoryRouter
- 注释草稿：
  ```tsx
  // 捕获阶段拦截 <a> 点击：mailto: 或纯 # 锚点不拦截直接放行（mailto: 在非 window tab 模式受宿主 SpaceFrameSession scheme 限制属已知宿主边界）。
  // 外部 http(s) URL preventDefault 后走 openExternalUrl(system.openExternal)；内部路径或 loopback 路径 preventDefault 后走 __openalgoNavigate 并传递 download 属性标记，不在 srcdoc 中直接跳 127.0.0.1。
  ```

### scripts/openalgo-miniapp-entry.tsx :: MINIAPP_LOGIN_KEY
- 归类：定制
- 原生锚点：locales.json 三语词条键与 app.t 回退键
- 注释草稿：
  ```tsx
  // 定义提示用户先在 MiniApp 内登录 OpenAlgo 以同步券商会话的英文原句键。
  ```

### scripts/openalgo-miniapp-entry.tsx :: notifyAuthState()
- 归类：定制
- 原生锚点：window CustomEvent 事件通知机制
- 注释草稿：
  ```tsx
  // 向 window 派发 openalgo-auth-notice 事件触发订阅组件重新读取 authNotice。
  ```

### scripts/openalgo-miniapp-entry.tsx :: resumeBrokerAfterReturn()
- 归类：转换
- 原生锚点：openalgo 原生 GET /auth/session-status 接口、syncBrokerSession 与 MemoryRouter /login 路由
- 注释草稿：
  ```tsx
  // 以模块级 resumeInFlight Promise 单飞、lastResumeAt 30 秒最小间隔节流执行；fetch('/auth/session-status', { credentials: 'include' }) 查询桥会话。
  // sd.status === 'success' && sd.logged_in && sd.broker 时 await syncBrokerSession() 并在有 authNotice 时清掉；未认证（!sd?.authenticated）时设 authNotice = { kind: 'login', text: MINIAPP_LOGIN_KEY } 引导在 MiniApp 内 /login 登录（触发上游原生 _try_resume_broker_session）；finally 清空 resumeInFlight。
  // 壳层回窗同步只做上述 session-status 检查与 syncBrokerSession / /login 提示，不在回窗时自动 POST /auth/broker/resume。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.__openalgoOpenBrokerLogin(raw, nav)
- 归类：转换
- 原生锚点：openalgo 原生券商登录 JSON/Location/HTML 跳转响应与宿主 system.openExternal
- 注释草稿：
  ```tsx
  // 若 raw 本身是非 loopback 外部 http(s) URL 直接 openExternalUrl(u.href)。
  // 对相对路径、loopback 或同源 URL 先经桥 fetch（带 Accept: application/json 与 X-Requested-With）：响应 location 为非 loopback http(s) 时直接 openExternalUrl；JSON success 则 syncBrokerSession() 后 nav(d.redirect || '/dashboard')，totp_required 跳 /login，429 跳 /rate-limited，d.code 跳 /broker?error=...，401/403 跳 /login。
  // HTML 响应中匹配 window.location 外部非 loopback URL 时交 openExternalUrl，内部路径走 nav；其余按响应头 x-openalgo-final-path 同步并 nav(fp)。
  // 已知边界：外部 OAuth 经 system.openExternal 在查看端系统浏览器打开时，其 cookie 容器与 worker cookie jar 不共享，回调 nonce/session 校验可能要求同容器完成（详见 broker 契约文档 6.5.2）。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.__openalgoAuthNoticeSubscribe
- 归类：定制
- 原生锚点：window.addEventListener("openalgo-auth-notice") 事件契约
- 注释草稿：
  ```tsx
  // 订阅券商提示事件并返回取消订阅函数供 React useEffect 清理。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.__openalgoAuthNoticeGet
- 归类：定制
- 原生锚点：authNotice 模块状态读取接口
- 注释草稿：
  ```tsx
  // 同步返回当前 authNotice 对象供订阅初始化与刷新读取。
  ```

### scripts/openalgo-miniapp-entry.tsx :: w.__openalgoAuthNoticeClear
- 归类：定制
- 原生锚点：authNotice 清理与 notifyAuthState 通知
- 注释草稿：
  ```tsx
  // 清空当前提示并广播更新事件。
  ```

### scripts/openalgo-miniapp-entry.tsx :: bindActivateOnce()
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.onActivate(fn) 生命周期接口
- 注释草稿：
  ```tsx
  // 幂等注册一次宿主 onActivate 回调，在 MiniApp 窗口重新激活时触发 resumeBrokerAfterReturn。
  ```

### scripts/openalgo-miniapp-entry.tsx :: escapeHtml(s)
- 归类：定制
- 原生锚点：HTML 实体转义与安全 innerHTML 渲染
- 注释草稿：
  ```tsx
  // 转义 &、<、>、" 四个字符，供离线 Markdown 渲染前清理原始文本防止脚本注入。
  ```

### scripts/openalgo-miniapp-entry.tsx :: DOC_KEYS
- 归类：定制
- 原生锚点：scripts/openalgo-payload.mjs collectMiniAppDocs 释放到 app/docs 的文档相对路径
- 注释草稿：
  ```tsx
  // 列出 MiniApp 文档阅读器可访问的种子文档与 docs/ 树相对路径白名单，与 worker.js DOCS_DIR 读取范围一致。
  ```

### scripts/openalgo-miniapp-entry.tsx :: DOC_INDEX
- 归类：定制
- 原生锚点：DOC_KEYS 哈希索引映射
- 注释草稿：
  ```tsx
  // 由 DOC_KEYS 构造键到 "1" 的映射对象，用于 O(1) 判断链接目标是否为可读文档。
  ```

### scripts/openalgo-miniapp-entry.tsx :: docDirname(key)
- 归类：定制
- 原生锚点：POSIX 风格文档键目录提取
- 注释草稿：
  ```tsx
  // 返回文档键最后一个斜杠前的目录前缀，无斜杠返回空串。
  ```

### scripts/openalgo-miniapp-entry.tsx :: normalizeDocPath(base, rel)
- 归类：定制
- 原生锚点：相对路径规范化与 .. 消解
- 注释草稿：
  ```tsx
  // 把 base 与 rel 拼接后按段消解 . 与 ..，返回不含前导斜杠的规范相对路径。
  ```

### scripts/openalgo-miniapp-entry.tsx :: resolveDocKey(href, current, docs)
- 归类：定制
- 原生锚点：Markdown 相对超链接解析与文档索引查询
- 注释草稿：
  ```tsx
  // 去掉 hash 并 URL 解码链接后，依次尝试当前文档目录相对路径、去 ./ 路径与去前导斜杠路径匹配 docs 白名单，未命中返回 null。
  ```

### scripts/openalgo-miniapp-entry.tsx :: renderInlineMd(s, current, docs)
- 归类：定制
- 原生锚点：Markdown 行内代码、链接与粗体语法子集
- 注释草稿：
  ```tsx
  // 先转义 HTML 并暂存行内代码块，再把文档内相对链接渲染为 data-doc 锚点、http 外链保留新窗口打开，未入白名单的仓内文件链接指向 GitHub openlvpa 仓库。
  // 最后还原代码占位并替换粗体标记，防止未转义 HTML 注入。
  ```

### scripts/openalgo-miniapp-entry.tsx :: renderMarkdown(md, current, docs)
- 归类：定制
- 原生锚点：离线 Markdown 渲染子集（围栏代码、标题、表格、列表、引用）
- 注释草稿：
  ```tsx
  // 按行解析围栏代码块、标题、GFM 表格、有序/无序列表、引用与段落，所有行内文本经 renderInlineMd 安全转义。
  // 输出静态 HTML 字符串供 DocsOverlay 展示随包文档。
  ```

### scripts/openalgo-miniapp-entry.tsx :: DOC_CATEGORIES
- 归类：定制
- 原生锚点：locales.json 文档分类名称词表键
- 注释草稿：
  ```tsx
  // 定义五组文档分类的英文标题键与匹配函数，用于 DocsOverlay 左侧目录分组并经 t 本地化。
  ```

### scripts/openalgo-miniapp-entry.tsx :: DocsOverlay
- 归类：定制
- 原生锚点：React 函数组件与 worker.js doc({ key }) RPC、system.openExternal
- 注释草稿：
  ```tsx
  // 文档阅读浮层组件：通过 worker doc 按 key 拉取 app/docs 下 Markdown 并缓存，支持 Esc 关闭、分类侧栏与内链跳转。
  // 顶栏固定展示经 openExternalUrl 打开的「完整源码 (AGPL-3.0)」链接满足 AGPL 可见入口要求。
  ```

### scripts/openalgo-miniapp-entry.tsx :: DocsLauncher
- 归类：定制
- 原生锚点：MiniApp 右下角文档/免责/许可固定入口与 system.openExternal
- 注释草稿：
  ```tsx
  // 在右下角渲染文档、免责声明、完整源码与许可四个小尺寸入口，前两项打开 DocsOverlay 对应文档，后两项通过 openExternalUrl 打开上游许可仓链接。
  ```

### scripts/openalgo-miniapp-entry.tsx :: Host
- 归类：转换
- 原生锚点：window.app.locale / app.on('localeChange') / app.off('localeChange')；LocaleContext.Provider；worker ensureBackend 与 backendStatus RPC；ErrorBoundary
- 注释草稿：
  ```tsx
  // locale state 初值为 w.app?.locale || 'en-US'；挂载 effect 中用 w.app.on('localeChange', cb) 订阅（cb 参数为非空字符串则用之否则读 w.app.locale），挂载即同步一次 setLocale(w.app?.locale || 'en-US')，cleanup 调 w.app.off('localeChange', cb)；不访问桥内部监听数组、不强制 key={locale} remount。
  // 后端状态 effect：挂载时调用一次 call('ensureBackend', {})（r.ok 则置 ready 并把 startingSince 重置为当前时间）；此后每 8000ms 调一次只读 call('backendStatus', {})：s.running 重置 startingSince=now 并置 ready；s.starting 置 starting，且当 now - startingSince >= 150000 且 now - lastEnsureAt >= 30000 时更新 lastEnsureAt=now 并再调一次 call('ensureBackend', {}) 兜底；非 running 非 starting 时重置 startingSince=now 置 offline，且仅当 now - lastEnsureAt >= 30000 时再调 ensureBackend（防重启风暴；ensureBackend 进 launch() 走 stale 收敛不会并发多启）。
  // 渲染 <StrictMode><LocaleContext.Provider value={{ locale, t }}><ErrorBoundary><App />...</ErrorBoundary></LocaleContext.Provider></StrictMode>（App 静态 import，无 BootFailure/bootModules 动态启动包装层）；非 ready 时仅在顶部渲染 pointerEvents:'none' 细条状态提示，无启动/停止悬浮窗、不重复注入窗口按钮。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: ROOT_DIR / RUNTIME_FILE / COOKIE_FILE / DOCS_DIR
- 归类：定制
- 原生锚点：MiniApp 释放目录布局（python/、app/、openalgo-runtime.json、app/data/）与 openbitfun bridge_builder.rs worker Node 运行环境
- 注释草稿：
  ```js
  // 以 worker 所在目录的父目录为 MiniApp 释放根 ROOT_DIR，定位运行时记录 openalgo-runtime.json、Cookie 持久化文件 app/data/session-cookies.json（COOKIE_FILE）与内置文档目录 app/docs。
  // 不依赖当前工作目录或固定用户目录，保证释放位置迁移后仍可解析。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: cookies / controllers / docCache / lastSpawnAt / csrfCache / sessionCookieGen / runtimeCache / flaskCache / flaskInflight / persistCookies
- 归类：定制
- 原生锚点：Worker Node 进程内存状态与 app/data/session-cookies.json 磁盘 Cookie 持久化承接
- 注释草稿：
  ```js
  // 模块初始化同步 readFileSync(COOKIE_FILE, 'utf8') 解析 [[name, value], ...] 数组填入内存 Map cookies（文件不存在或损坏时 catch 忽略保持空 Map），承接宿主 worker 池 45s 租约/idle/LRU/close_view 回收后重启的会话保持。
  // persistCookies() 确保 dirname(COOKIE_FILE) mkdirSync(recursive) 存在，写 `${COOKIE_FILE}.${process.pid}.tmp` 后 renameSync 原子替换，防半写损坏。
  // 其余内存状态：controllers（流式请求 AbortController 表）、docCache（文档 LRU 缓存）、lastSpawnAt（ensureBackend 15s spawn 冷却）、csrfCache（绑定当前 cookie 的 CSRF token 缓存）、sessionCookieGen（会话 cookie 代次计数）、runtimeCache（runtime json 短缓存）、flaskCache 与 flaskInflight（flaskPort 命中 5s/未命中 2s 缓存与在途 Promise 单飞去重）。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: runtimeInfo(fresh)
- 归类：定制
- 原生锚点：openalgo_start.py write_runtime 写出的 openalgo-runtime.json 契约
- 注释草稿：
  ```js
  // 读取 ROOT_DIR/openalgo-runtime.json 并做 2 秒缓存，fresh 为 true 时强制重读。
  // 文件缺失或非法 JSON 时返回空对象而不抛出，兼容后端尚未写出记录的阶段。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: jsonResult(status, obj)
- 归类：定制
- 原生锚点：worker.call RPC 返回结构（status/headers/body/bodyBase64）
- 注释草稿：
  ```js
  // 把对象序列化为 JSON 文本并同步生成 UTF-8 的 body 与 base64 表示，供前端桥统一构造 Response。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: validPort(v)
- 归类：定制
- 原生锚点：TCP 端口有效范围 1～65535
- 注释草稿：
  ```js
  // 把输入转数值并校验为 1～65535 的整数，非法值统一返回 0。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: isOpenAlgo(port)
- 归类：定制
- 原生锚点：openalgo 原生 GET /health/status（200 或依赖健康度 fail 503，body.serviceId === 'openalgo'）
- 注释草稿：
  ```js
  // 以 AbortSignal.timeout(3000) 请求 http://127.0.0.1:<port>/health/status，仅当 res.status 为 200 或 503 且响应 JSON serviceId === 'openalgo' 返回 true；网络超时或解析异常返回 false。
  // 503 在 OpenAlgo 表示健康检查 fail/warn 但 Flask 进程在线，绝不把 503 当后端死进程触发杀进程或换端口。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: envFlaskPort() / flaskPort(forceRefresh = false)
- 归类：转换
- 原生锚点：openalgo-runtime.json port、app/.env 与 .env 的 FLASK_PORT 及 /health/status serviceId 身份探测
- 注释草稿：
  ```js
  // envFlaskPort() 依次读取 app/.env 与 .env 中的 FLASK_PORT 数值；flaskPort 组装去重候选 [runtimeInfo(fresh).port, envFlaskPort()]。
  // 不执行 netstat 子进程、不校验 supervisor_pid/child_pid 双活（避免启动窗口期或 PID 写入时序误判杀健康后端）；对每个候选最多 3 次 isOpenAlgo 探测（间隔 250ms）。
  // 命中缓存 5000ms、未命中缓存 2000ms 写入 flaskCache；flaskInflight 保证并发调用共享同一探测 Promise 防止惊群。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: jarHeader() / storeCookies(res, reqGen, allowSessionOverwrite)
- 归类：定制
- 原生锚点：HTTP Set-Cookie 会话保持、Flask session cookie 并发写保护与 session-cookies.json 持久化
- 注释草稿：
  ```js
  // jarHeader() 把内存 cookies Map 拼为 'k=v; k2=v2' 请求头；storeCookies 读取 getSetCookie()（无则回退 get('set-cookie')）逐条解析 name/value 与 max-age=0/空值删除。
  // 对 name === 'session' 的变更，若 !allowSessionOverwrite 且当前 sessionCookieGen !== reqGen 则跳过（防旧并发响应覆盖刚登录的新 session）；允许写入时递增 sessionCookieGen。
  // 有任何 cookie 变更时调用 persistCookies() 原子写盘。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: csrf(port)
- 归类：定制
- 原生锚点：openalgo 原生 GET /auth/csrf-token 与 X-CSRFToken 请求头约定
- 注释草稿：
  ```js
  // 携带当前 Cookie 罐请求 /auth/csrf-token 并同步保存 Set-Cookie，解析返回 JSON 中的 csrf_token，失败返回空串。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: backendReadyError()
- 归类：定制
- 原生锚点：MiniApp 前端 HTTP 错误响应 JSON 结构与 Host.check 503 区分契约
- 注释草稿：
  ```js
  // 构造 503 状态与 code/message 均为 OPENALGO_BACKEND_STARTING 的 JSON 结果（不带 serviceId 字段），供 Host.check 与后端自身带 serviceId 的健康 503 区分：前者触发节流 ensure 重拉等待，后者视为已就绪。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: rawFetch(port, method, rawPath, headers, body, params, onRes)
- 归类：定制
- 原生锚点：Node.js fetch/AbortController 与 global.rpcEmit("stream", ...) 事件推送
- 注释草稿：
  ```js
  // 直连 http://127.0.0.1:端口 发起请求，按 stream 参数决定超时策略（非流默认 120 秒，流式不设固定超时）。
  // 流模式注册 AbortController 到 controllers 并把响应体分块以 base64 经 rpcEmit("stream") 推给页面，结束或异常发 done/error 并在 finally 清理；非流返回完整 base64 响应体并剔除传输层编码头。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: sendNative(method, rawPath, body, baseHeaders, params, csrfRetried, deadlineAt)
- 归类：定制
- 原生锚点：openalgo 原生 /api/v1/* 与 /auth/* HTTP 会话/CSRF/重定向契约与 x-openalgo-* 内部响应头
- 注释草稿：
  ```js
  // 先 await flaskPort(false)：未就绪时调 void ensureBackend()（受 15s 冷却约束）并立即返回 backendReadyError()（503 OPENALGO_BACKEND_STARTING，无 serviceId），不在请求内长时间占 worker 串行锁。
  // makeHeaders 剔除外部 cookie/x-csrftoken 改用 jarHeader() 与匹配 Cookie 罐的 csrfCache token；非流请求默认预算 25s（可被 timeoutMs 覆盖）最多跟随 3 跳同源重定向，记录 hopGen = sessionCookieGen 并调用 storeCookies(r, hopGen, isLogout)。
  // isLogout（路径匹配 ^/auth/logout(?:[?#]|$)）且响应 2xx/3xx 时 cookies.clear()、清 csrfCache 并 persistCookies()；每跳设 x-openalgo-final-path 与 x-openalgo-final-url，跟随过同源 30x 时设 x-openalgo-redirected: 1。
  // 出错清 flaskCache；非流 GET/HEAD 网络异常时在预算内 flaskPort(true) 重选端口重试 1 次。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: sendNative.makeHeaders(curMethod, curBase)
- 归类：定制
- 原生锚点：OpenAlgo Flask 会话 Cookie 与 X-CSRFToken 请求头校验
- 注释草稿：
  ```js
  // 内部闭包剔除外部传入的 cookie 与 x-csrftoken 头以防伪造，改用 worker 内存 Cookie 罐并缓存/拉取匹配当前 Cookie 的 CSRF token 注入。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: parseJsonHeaders(headersObj)
- 归类：定制
- 原生锚点：HTTP 代理禁止转发头（host/connection/origin/referer/cookie 等）
- 注释草稿：
  ```js
  // 过滤 host、origin、referer、cookie、connection 与长度传输头，保留业务自定义头并统一转字符串。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: http(params)
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.call("http", params) 与 worker.call RPC
- 注释草稿：
  ```js
  // Worker 导出给页面的通用 HTTP handler：还原 method、path、base64 或文本 body 与过滤后的请求头，直接 return sendNative(...)（async 返回 Promise，调用方通过 RPC 自然 await）；不隐式注入 apikey。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: backendInfo()
- 归类：定制
- 原生锚点：worker.js flaskPort 端口探测与 http://127.0.0.1:<port> 回环地址
- 注释草稿：
  ```js
  // 调用 flaskPort(false) 获取已验证 serviceId === 'openalgo' 的端口；未命中则触发 void ensureBackend() 并抛 'OpenAlgo backend is starting'（如实报错不伪造 baseUrl），命中返回 { baseUrl: `http://127.0.0.1:${port}` }。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: doc(params)
- 归类：定制
- 原生锚点：scripts/openalgo-payload.mjs landMiniAppDocs 落盘的 app/docs/*.md 与 openbitfun bridge_builder.rs app.call("doc", params)
- 注释草稿：
  ```js
  // Worker doc RPC handler：校验 key 必须以 .md 结尾且不含 ..、反斜杠、绝对路径或 NUL，并确认 resolve 后仍在 DOCS_DIR 内。
  // 读取 UTF-8 Markdown 文本并维护 64 项 LRU 缓存，供前端 DocsOverlay 离线加载文档。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: defaultWsPort()
- 归类：定制
- 原生锚点：openalgo 原生 .env WEBSOCKET_PORT 配置与默认 8765 端口
- 注释草稿：
  ```js
  // 从 app/.env、根 .env 与 process.env 读取有效 WEBSOCKET_PORT，均未配置时回退 8765。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: backendWsUrl(rawUrl)
- 归类：定制
- 原生锚点：OpenAlgo 原生 loopback WebSocket 地址安全边界
- 注释草稿：
  ```js
  // 解析 ws/wss URL，强制目标主机只能是 127.0.0.1、localhost 或 ::1 回环地址，校验端口有效后重写为 ws://127.0.0.1 连接地址，拒绝连接任意外部主机。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: wsOpen(params)
- 归类：定制
- 原生锚点：Worker Node 全局 WebSocket 与 global.rpcEmit("ws", ...) 事件协议
- 注释草稿：
  ```js
  // 建立回环 WebSocket 会话并按 id 登记到 wsSessions，重复 id 先关闭旧连接。
  // onopen/onmessage/onerror/onclose 通过 rpcEmit("ws") 向页面推送事件，二进制帧转 base64，并校验当前实例避免已关闭套接字误推消息。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: wsSend(params)
- 归类：定制
- 原生锚点：WebSocket.send 与 worker wsSend RPC
- 注释草稿：
  ```js
  // 查找 id 对应且 readyState 为 OPEN 的套接字，支持 base64 二进制或文本发送，未连接时抛错不吞错。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: wsClose(params)
- 归类：定制
- 原生锚点：WebSocket.close(code, reason) 接口
- 注释草稿：
  ```js
  // 按 id 从 wsSessions 移除并关闭套接字，使用合法关闭码与截断至 120 字符的原因，幂等返回 closed。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: ensureBackend()
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs worker Node child_process.spawn 隐藏窗口契约与 openalgo_start.py 幂等 launch
- 注释草稿：
  ```js
  // 先 await flaskPort(true) 强制重验，命中健康 OpenAlgo 直接返回 { ok: true, port: existing, reused: true } 绝不拉起新实例。
  // 未命中时按 lastSpawnAt 做 15000ms（15s）冷却：冷却内直接返回 { ok: false, starting: true }；冷却外 spawn(python/python.exe, [openalgo_start.py])，参数 cwd: ROOT_DIR、windowsHide: true、detached: true、stdio: 'ignore'、env: { ...process.env }（不传 OPENLVPA_HOST_PID，后端生命周期不绑宿主/worker 进程），挂空 error 监听后 child.unref()，返回 { ok: false, starting: true }。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: backendStatus()
- 归类：转换
- 原生锚点：worker.js flaskPort 只读探活与 openalgo-runtime.json status 字段
- 注释草稿：
  ```js
  // 只读调用 flaskPort(false)（不触发 spawn）并读 runtimeInfo(false).status，返回 { running: Boolean(port), starting: !port && info.status === 'starting', port: port || 0 }。
  // 供 Host 组件每 8s 轮询：区分「后端在线」「启动中」「确认离线」三种状态，避免前端每 3s 发 HTTP /health/status 并误触发重启。
  ```

### crates/seams/edge/assets/openalgo/worker.js :: module.exports（RPC 导出清单）
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.call(name, params) 映射 module.exports[name] 契约
- 注释草稿：
  ```js
  // module.exports 精确导出 9 个异步处理函数：http, doc, ensureBackend, backendStatus, backendInfo, wsOpen, wsSend, wsClose, streamClose。
  // 不导出 stopBackend（后端停止统一由 openalgo_stop.py 显式执行，壳层无启停悬浮窗）。
  ```

### crates/seams/edge/assets/openalgo/ui.js :: ui.js (内置 MiniApp 壳层前端模块入口)
- 归类：定制
- 原生锚点：openbitfun builtin.rs BuiltinMiniAppBundle { ui_js, css, html, worker_js } 与 scripts/openalgo-payload.mjs inlineOpenAlgoMiniAppBundle
- 资产/配置说明：种子内此文件为占位桩（仅 export {} 并附注释），由构建链 openalgo-miniapp.mjs 把 openalgo-miniapp-entry.tsx 与 OpenAlgo 前端打包成单文件 ESM bundle 后，经 inlineOpenAlgoMiniAppBundle 覆盖到 product-domains 的 builtin/assets/openalgo/ui.js，供 BuiltinMiniAppBundle.ui_js 内嵌并在宿主释放时写入 MiniApp 根。

### crates/seams/edge/assets/openalgo/index.html :: index.html (MiniApp 宿主页面骨架)
- 归类：继承
- 原生锚点：openbitfun builtin.rs BuiltinMiniAppBundle.html 与 miniapp/storage.rs INDEX_HTML
- 资产/配置说明：最小 HTML5 入口骨架：UTF-8 meta、viewport、标题 OpenAlgo 与挂载容器 div#root，无任何内联 localStorage 探针或覆写脚本（storage 兜底统一在 entry.tsx ensureWindowStorageUsable 中处理）；壳层 ui.js 入口经 createRoot 挂载 Host。

### crates/seams/edge/assets/openalgo/style.css :: style.css (MiniApp 根容器基础样式)
- 归类：定制
- 原生锚点：openbitfun builtin.rs BuiltinMiniAppBundle.css 与 style.css 静态资产释放
- 资产/配置说明：将 html、body、#root 铺满视口、去除默认外边距并设背景透明与 #root 滚动，使 WebView 容器内的 OpenAlgo 前端正常铺满且滚动，释放时作为 MiniApp 样式文件合并/加载。

### crates/seams/edge/assets/openalgo/meta.json :: meta.json (MiniApp 元数据与权限/i18n 声明)
- 归类：定制
- 原生锚点：openbitfun types.rs MiniAppMeta 与 builtin.rs BuiltinMiniAppBundle.meta_json（meta_version 版本递增）
- 资产/配置说明：声明内置 MiniApp 标识 id="openalgo"、版本 29（与 BUILTIN_APPS 版本与内容哈希共同决定种子重释放策略）、图标 Box 与三语 name/description/tags（i18n.locales 覆盖 zh-CN、zh-TW、en-US）。permissions 限定 fs 读写 {appdata}、网络仅放行 http://127.0.0.1:*、启用 node worker（permissions.node.timeout_ms 90000）并授予 host.open_external 以支撑原生外链打开。

### crates/seams/edge/assets/openalgo/locales.json :: locales.json (14,472 键三语词表)
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.t(table, fallback) 与 miniappI18nPlugin ROWS、makeKeyNormalizer 规范化键契约
- 资产/配置说明：以规范化后的英文原句为扁平 key 的 14,472 项三语词表 JSON，每项含非空 en-US、zh-CN、zh-TW（zh-CN/zh-TW 为真实人工/LLM 翻译而非英文原值冒充，I18N_BUSINESS_TEXT 业务词不进入翻译或按原生约定处理）；key 与 makeKeyNormalizer 的 norm/cleanShape 输出完全一致（含 JSXText 空白折叠、无 300 字符上限）。构建期写入临时 .miniapp-locales-data.ts 打包进 ui.js，运行时供虚拟模块 t、entry.tsx t 与 locationRewrites 的 __openalgoT 调用原生 w.app.t(row, key)。

### crates/seams/edge/assets/openalgo/openalgo_start.py :: _CREATE_NO_WINDOW / runtime_dir / base_job_name
- 归类：定制
- 原生锚点：Windows subprocess CREATE_NO_WINDOW 与命名 Job Object 内核对象契约
- 注释草稿：
  ```python
  # 定义 Windows 隐藏控制台标志 CREATE_NO_WINDOW（非 Windows 为 0）与释放根 runtime_dir；base_job_name = Local\OpenLVPA.OpenAlgo.<str(runtime_dir.resolve()).lower() 的 SHA-256 前 16 位>，启动/停止共用互斥锁名 base_job_name + '.StartupMutex'。
  # 每代 supervisor 实例的 Job 全名 full_job_name = f'{base_job_name}.{token_hex(8)}'；Job 仅作命名进程组标识供 openalgo_stop.py 显式 OpenJobObjectW/TerminateJobObject 清理，不设置 JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE，因此关闭句柄或宿主/worker 退出不会连带杀后端。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: _env_value(line)
- 归类：定制
- 原生锚点：dotenv KEY=VALUE 行解析规则
- 注释草稿：
  ```python
  # 从等号右侧提取 .env 值，处理 export 前缀、单双引号包裹与行尾注释分隔，供 align_host_env 读取原 HOST_SERVER 与 REDIRECT_URL。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: align_host_env(port)
- 归类：转换
- 原生锚点：openalgo 原生 app/.env FLASK_PORT / HOST_SERVER / REDIRECT_URL 读取与 load_dotenv(override=True) 契约
- 注释草稿：
  ```python
  # 把 app/.env 中 FLASK_PORT 原子更新为当前实际端口、HOST_SERVER 更新为以实际端口结尾的合法 URL（保留原 scheme/hostname/path，非法或空回退 http://127.0.0.1:<port>），清理 loopback/端口不符/占位 REDIRECT_URL 并同步 os.environ。
  # 同时写回 .env 与 os.environ 是为了消除上游 load_dotenv(override=True) 用旧 .env FLASK_PORT 回盖子进程环境的端口漂移；写入走临时文件 + os.replace 原子替换，不写死端口。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: run_mcp(mcpserver_arg)
- 归类：转换
- 原生锚点：上游 mcp/mcpserver.py 原生 sys.argv 契约（len(sys.argv) < 3 拒绝，argv[1]=api_key，argv[2]=host）与环境变量读取
- 注释草稿：
  ```python
  # 校验 mcpserver_path 存在（缺失 stderr 写「OpenAlgo MCP 服务脚本不存在，请检查 MCP 配置路径。MCP server script not found; check the MCP configuration path.」并 return 1）。
  # 端口候选依次取 read_runtime().get('port') 与 env_port()（.env FLASK_PORT），去重保留 1..65535 整数，逐一 probe(cand, timeout=3.0)（HTTP 200/503 且 JSON serviceId == 'openalgo'），取首个在线端口；全部不在线（不强求 runtime 文件存在、不回退固定 5000）stderr 写「OpenAlgo 后端未上线（runtime 端口与 .env FLASK_PORT 均未探活成功），请先打开 OpenAlgo MiniApp 待后端启动后再重连 MCP。OpenAlgo backend is offline; open the MiniApp and retry MCP connection.」并 return 1。
  # 命中端口后 os.chdir(app_dir)、sys.path.insert(0, str(app_dir))，load_dotenv(dotenv_path=str(app_dir / '.env'), override=False)（不覆盖宿主 MCP env），设本进程 os.environ['HOST_SERVER'] = f'http://127.0.0.1:{port}'；不调 ensure_keys/align_host_env、不改写 app/.env。
  # api_key 仅取自 (os.environ.get('OPENALGO_API_KEY') or '').strip()（绝不 import ApiKeys/decrypt_token 私解密钥库）；为空时 stderr 写中英文指引（先去 OpenAlgo /setup 建管理员并在 /apikey 生成 API Key，再填入 MCP 设置 JSON 的 mcpServers.openalgo.env.OPENALGO_API_KEY 后点击重连；英文 OPENALGO_API_KEY is empty; create a key on /apikey, set mcpServers.openalgo.env.OPENALGO_API_KEY and reconnect.）后 return 1。
  # 三处返回码 1 均发生在 mcp.run 与 MCP initialize 握手之前，宿主原生进入 MCPServerStatus::Failed（不冒充 Connected），process.rs stderr_tail（2048 字节尾部缓冲）拼入 status_message，由 statusMessage 在 MCP 详情弹窗展示指引。
  # api_key 非空时 sys.argv = [str(mcpserver_path), api_key, f'http://127.0.0.1:{port}']，runpy.run_path(str(mcpserver_path), run_name='__main__') 同进程运行原生 MCP stdio 服务（__main__ 分支 sys.exit(run_mcp(...))）。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: free_port()
- 归类：定制
- 原生锚点：OS 回环临时端口分配 socket bind(("127.0.0.1", 0))
- 注释草稿：
  ```python
  # 在 127.0.0.1 上绑定临时 0 端口由操作系统分配空闲端口后立即释放，返回给后续 OpenAlgo 子进程使用。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: ensure_keys()
- 归类：定制
- 原生锚点：openalgo 原生 utils/env_check.py 的 _generate_keys_on_first_run 与 _ensure_fernet_salt
- 注释草稿：
  ```python
  # 加载 app/.env 并调用 OpenAlgo 原生首启密钥生成与 Fernet salt 确保函数，随后把 APP_KEY、API_KEY_PEPPER、FERNET_SALT 同步进当前进程环境。
  # 直接复用上游密钥机制不另写密钥算法，保证数据库密钥与加密字段可解。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: prepare_runtime() / env_port() / port_free(port) / read_runtime()
- 归类：定制
- 原生锚点：OpenAlgo 释放目录 app/.env、.env FLASK_PORT、候选端口可用性检查与 openalgo-runtime.json 读取
- 注释草稿：
  ```python
  # prepare_runtime() 确认 app/.env 存在（缺失抛错）并把 app_dir 加入 sys.path（ensure_keys 由 supervisor 与 run_child 各自调用原生密钥确保函数）。
  # env_port() 读取 app/.env 中 FLASK_PORT 有效整数端口（无则 None）；port_free(port) 尝试 bind 127.0.0.1:port 判断端口是否空闲（无 OpenAlgo 监听但被他方占用时返回 False）；read_runtime() 读取 openalgo-runtime.json，缺失或损坏回退 {}。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: probe(port, timeout=3.0) / confirm_openalgo(port, tries=3, timeout=3.0) / healthy(port)
- 归类：定制
- 原生锚点：openalgo 原生 GET /health/status（200 或依赖健康 fail 503，body.serviceId='openalgo'）
- 注释草稿：
  ```python
  # probe(port, timeout=3.0) 请求 http://127.0.0.1:{port}/health/status；捕获 HTTPError 读取 exc.code 与 exc.read() 并关闭（503 fail 响应同样含合法 JSON body），其它网络异常返回 False；仅 status in (200, 503) 且 JSON body.serviceId == 'openalgo' 判 True。
  # confirm_openalgo(port, tries=3, timeout=3.0) 做最多 tries 次 probe、间隔 0.3s，避免单次瞬时超时误判死进程；healthy(port) 委托 probe(port, timeout=3.0)。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: pid_image_matches(pid)
- 归类：定制
- 原生锚点：Win32 OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION=0x1000)、GetExitCodeProcess 与 QueryFullProcessImageNameW
- 注释草稿：
  ```python
  # 校验 pid 为正整数后打开进程（不取 SYNCHRONIZE 权限），GetExitCodeProcess 退出码必须为 STILL_ACTIVE(259)，且 QueryFullProcessImageNameW 路径经 normcase/normpath 后等于内置 python/python.exe。
  # 用于防止 PID 复用或无关 Python 进程被误判为本实例 supervisor/child，finally CloseHandle。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: terminate_pid(pid)
- 归类：定制
- 原生锚点：pid_image_matches 镜像校验与 Win32 OpenProcess(PROCESS_TERMINATE=0x0001)/TerminateProcess
- 注释草稿：
  ```python
  # 先经 pid_image_matches(pid)（STILL_ACTIVE 且镜像等于内置 python/python.exe）确认目标为本实例进程，再以 OpenProcess(0x0001, False, pid) 打开并 TerminateProcess(hproc, 1) 精确终止，最后 CloseHandle。
  # 供 launch() 清理确认 stale（starting 超龄 150s、进程死僵未收敛）的 child_pid/supervisor_pid 使用，不误杀其它 Python 或 MCP 进程。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: write_runtime(payload, token=None)
- 归类：定制
- 原生锚点：openalgo-runtime.json 按 pid 命名临时文件 + os.replace 原子写与实例 token 条件写契约
- 注释草稿：
  ```python
  # token 非 None 时先 read_runtime()，仅当 cur.get('token') == token 才继续：merged = dict(cur) 合并 payload 后写 runtime_dir/openalgo-runtime.<pid>.json.tmp 并 os.replace 原子替换，返回 True；token 不匹配则直接返回 False（避免旧代实例覆盖新代状态）。
  # token 为 None（仅 launch() 在 Popen 前写初始记录时调用）不 merge 旧文件，merged = dict(payload) 整包覆盖写后原子替换。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: run_child(port)
- 归类：定制
- 原生锚点：openalgo 原生 app/app.py 导出的 app 与 socketio 及 broker.cnhistory.hist1m.sync_1m
- 注释草稿：
  ```python
  # 以 OpenAlgo 子进程入口运行：先以 _clean_child_env 清洗当前进程环境，打印 AGPL 完整源码链接，chdir app_dir 并设 FLASK_PORT，调用 ensure_keys/align_host_env 后 runpy.run_path("app.py", run_name="__openalgo__") 取得 app 与 socketio。
  # 等待 flask_app.db_ready 后启动原生 1 分钟历史同步后台任务，并以 use_reloader=False、allow_unsafe_werkzeug=True 运行 sio.run（监听 host 由 FLASK_HOST_IP 决定，默认 127.0.0.1）。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: _clean_child_env(env)
- 归类：定制
- 原生锚点：子进程环境继承与外部 CA/OpenSSL 环境变量隔离
- 注释草稿：
  ```python
  # 复制环境字典并移除 SSL_CERT_FILE、SSL_CERT_DIR、REQUESTS_CA_BUNDLE、CURL_CA_BUNDLE、OPENSSL_DIR、OPENSSL_STATIC 六项外部注入证书/OpenSSL 变量，避免宿主异常证书或编译期 OpenSSL 路径污染后端子进程。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: supervise(port, job_full_name, inst_token)
- 归类：定制
- 原生锚点：Windows Job Object（无 KILL_ON_JOB_CLOSE、按代命名）与 WaitForSingleObject 子进程句柄等待契约
- 注释草稿：
  ```python
  # runtime 状态在 launch Popen 初始写后主要由 supervisor 维护（launch 仅在 StartupMutex 持有期内按 token 条件合并补写 supervisor_pid，不回写其他字段）。入口先 write_runtime({'supervisor_pid': os.getpid()}, token=inst_token) 把自身 PID 合并进同 token 记录；校验 job_full_name 以 Local\OpenLVPA.OpenAlgo. 开头后 CreateJobObjectW(None, job_full_name)（不设 JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE）；supervisor 自身不入 Job，把 --child <port> 子进程 AssignProcessToJobObject 入 Job（失败 child.terminate() 返回 1）。
  # Popen child 后构造 base_fields（instance_id、child_pid、supervisor_pid、port、job_name、token，started_at 沿用当前 runtime 同 token 的原 started_at 或当前时间），先条件写 {**base_fields, 'status': 'starting'}；120s（deadline = time.monotonic() + 120）内每 0.5s healthy(port) 检查：child 提前退出写 stderr OPENALGO_BACKEND_EXITED 并返回 1，healthy 通过写 status='ready' 后跳出。
  # 120s 健康宽限超时仍未 ready：stderr 写 OPENALGO_BACKEND_HEALTH_TIMEOUT，若 child.poll() is None 则 child.kill() 并 child.wait(timeout=10)（只杀本代 child），keep_failed = write_runtime({**base_fields, 'status': 'failed'}, token=inst_token) 后 return 1（不再无限 WaitForSingleObject 空等假死子进程）。
  # ready 后不接收 host_pid、不监听宿主/worker 句柄、不调 WaitForMultipleObjects，只 WaitForSingleObject(child._handle, INFINITE) 等本代 child 句柄退出并返回 0。
  # finally：仅当 not keep_failed and read_runtime().get('token') == inst_token 时 unlink runtime 文件（failed 记录被保留供下次 launch 收敛；token 不符不删新代状态）；关闭 log_fh 与 CloseHandle(hjob)，绝不 TerminateJobObject。后端不随宿主或 MiniApp worker 退出自动停止，只由 openalgo_stop.py 显式停止。
  ```

### crates/seams/edge/assets/openalgo/openalgo_start.py :: launch()
- 归类：转换
- 原生锚点：Windows 命名互斥锁 StartupMutex、openalgo-runtime.json 原子状态机与 /health/status serviceId 单实例复用契约
- 注释草稿：
  ```python
  # 持 base_job_name + '.StartupMutex'（WaitForSingleObject 30000ms，finally ReleaseMutex + CloseHandle）串行化启动判定，先 prepare_runtime() 并生成候选 [env_port(), read_runtime().port]（去重 1..65535 整数端口）。
  # 第一优先级复用：任一候选 confirm_openalgo(cand, tries=3, timeout=3.0) 通过立即 align_host_env(cand) 并输出 {port: cand, reused: true} 返回 0，绝不 run_stop 杀健康后端。
  # 第二优先级启动中分支：若 runtime status == 'starting' 且 cur_port 合法，计算 age = time.time() - started_at（非数值视为 inf）与 alive（supervisor_pid/child_pid 任一 pid_image_matches）；仅当 alive and age < 150 时轮询最多 max(1.0, 155.0 - age) 秒等 probe(cur_port, timeout=3.0)（命中 align_host_env 复用返回；两 PID 均不再存活则 break），超时/超龄不返回 {starting: true}，直接落入 stale 清理。
  # stale 清理：重新 read_runtime() 后对其 child_pid、supervisor_pid 分别调 terminate_pid（内部 pid_image_matches 镜像校验后 TerminateProcess），若 cur.token 仍存在且 read_runtime().token 仍等于它则 unlink runtime 文件。
  # 端口稳定选择：对 candidates 每端口最多 20 次 ×0.5s 等待 port_free(cand) or probe(cand, timeout=1.0)，全不可用才 free_port()（仅候选被非 OpenAlgo 进程持续占用才换口）；align_host_env(port) 后若 not port_free(port) 且 confirm_openalgo(port, tries=2, timeout=3.0) 通过则复用该并发实例返回 0。
  # Popen 前先用 write_runtime（token=None 整包写）写初始 {'port': port, 'job_name': full_job_name, 'status': 'starting', 'token': inst_token, 'started_at': time.time()}（inst_token = secrets.token_hex(16)，full_job_name = f'{base_job_name}.{secrets.token_hex(8)}'），随后 Popen --supervise <port> <full_job_name> <inst_token>（stdout/stderr 追加到 logs/supervisor.log、_CREATE_NO_WINDOW）；Popen 成功后立即在 StartupMutex 释放前检查 read_runtime().get("supervisor_pid") != proc.pid 时调 write_runtime({"supervisor_pid": proc.pid}, token=inst_token) 条件合并补写（已相等则跳过避免回盖并发子进程字段，不回盖 supervisor 已写的 ready/child_pid/port），其余 child_pid/ready/failed 状态由 supervisor 按 token 条件合并维护，Popen 异常时仅当 runtime.token == inst_token 时 unlink 再 raise。
  ```

### crates/seams/edge/assets/openalgo/openalgo_stop.py :: base_job_name / k32
- 归类：定制
- 原生锚点：Win32 OpenJobObjectW/TerminateJobObject/OpenProcess/WaitForMultipleObjects/QueryFullProcessImageNameW/CreateMutexW API
- 注释草稿：
  ```python
  # 按与 openalgo_start.py 完全相同的释放根路径小写 SHA-256 前 16 位规则计算 base_job_name，并声明 Job、进程、等待与互斥锁相关 kernel32 函数签名，确保停止脚本只定位本释放根下的实例与互斥锁。
  ```

### crates/seams/edge/assets/openalgo/openalgo_stop.py :: image_matches(hproc) / _still_running(hs)
- 归类：定制
- 原生锚点：Win32 QueryFullProcessImageNameW、GetExitCodeProcess(STILL_ACTIVE=259) 与内置 python/python.exe 路径校验
- 注释草稿：
  ```python
  # image_matches 查询进程句柄对应的可执行文件完整路径，与规范化后的内置 runtime_dir/python/python.exe 比较（normcase/normpath），只有镜像精确匹配才允许后续终止。
  # _still_running 通过 GetExitCodeProcess 判断退出码是否仍为 STILL_ACTIVE(259)。双重校验防止 PID 复用误杀 MCP stdio 或其它 Python 进程。
  ```

### crates/seams/edge/assets/openalgo/openalgo_stop.py :: stop() 与 __main__ 互斥入口
- 归类：定制
- 原生锚点：Windows Job Object TerminateJobObject、StartupMutex 互斥锁与 runtime 文件原文比对清理契约
- 注释草稿：
  ```python
  # 与 openalgo_start.py launch() 共用 base_job_name + '.StartupMutex' 命名互斥锁；__main__ 带 --under-mutex 表示调用方已持锁时直接执行 stop()，否则自行获取互斥锁后执行。
  # stop() 读取 runtime 原文 before，对 info['job_name']（校验 Local\OpenLVPA.OpenAlgo. 前缀，否则回退 base_job_name）OpenJobObjectW(JOB_OBJECT_TERMINATE) + TerminateJobObject 显式终止本代 Job 内进程树；再对 runtime 中 supervisor_pid/child_pid 以 image_matches（内置 python/python.exe）与 _still_running 双重校验过滤兜底终止，防 PID 复用误杀 MCP stdio。
  # 仅当 runtime 文件内容仍与进入时 before 完全一致才 unlink，避免误删并发新实例状态。因 Job 无 KILL_ON_JOB_CLOSE 且 supervisor 无宿主退出监控，本脚本是停止后端进程树的显式入口。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: SZ / DL
- 归类：定制
- 原生锚点：OpenAlgo 自定义指标固定默认参数契约（SZ=0, DL=1）
- 注释草稿：
  ```js
  // 固定常量 SZ = 0、DL = 1，仅用于既有公式防除零边界与 DL===1 档位筛选，不暴露为可调参数也不改动公式语义。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: default({ registerIndicator })
- 归类：定制
- 原生锚点：openalgo frontend/src/lib/trading/customIndicators.ts registerIndicator(descriptor)（id/name/placement/plots/attach/calc/draws/table）
- 注释草稿：
  ```js
  // 默认导出接收 { registerIndicator } 的指标模块函数，注册 id="taiji-sixiang"、placement="pane" 的副图指标描述对象与 JD/JK 线图谱。
  // 随包释放到 app/strategies/indicators/sixiang.js 后由 OpenAlgo 原生自定义指标加载机制发现，不自建私有加载器。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: default.attach(ctx)
- 归类：定制
- 原生锚点：OpenAlgo 指标描述对象 attach(ctx) 生命周期与原生 POST /api/v1/history
- 注释草稿：
  ```js
  // 初始化 store.sxOi 与 store.sxDelta 映射，按 ctx 当前标的/交易所/周期上下文经会话或 apikey 调用原生 POST /api/v1/history 拉取含 oi 与 delta 的真实 K 线并每 30 秒刷新后触发 ctx.requestRecompute()。
  // 返回清理函数停止定时器并 AbortController.abort() 取消在飞请求；时间戳统一秒级，非零真实 oi 才入图不补零。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: default.calc(bars, _settings, store)
- 归类：定制
- 原生锚点：OpenAlgo 自定义指标 calc(bars, settings, store) 契约与原生 /api/v1/history oi/delta 数据
- 注释草稿：
  ```js
  // 对每根 K 线优先取 bars[i].oi 否则回退 store.sxOi 同时间戳真实 OI，P 为相邻有效 OI 差分、N 取真实 delta，按既有公式计算 JD=P+N、JK=P-N、BO/SO/SC/BC 与 1～8 象限 Q。
  // OI、delta 或时间相邻项缺失时输出 null 不补零，不做跨源差分，保持已验证公式语义不变。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: default.draws({ bars, values })
- 归类：定制
- 原生锚点：OpenAlgo 自定义指标 draws 返回绘制图元契约（kind: "box"）
- 注释草稿：
  ```js
  // 仅当象限 Q 为 1～8 整数且 JD、JK 均为有限数值时，按 STICKS 配置为对应 K 线生成八色实心/半透明区间 box 绘制对象，缺数据位置直接跳过不绘制。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: default.table({ bars, values })
- 归类：定制
- 原生锚点：OpenAlgo 自定义指标 table 右上角读数面板契约
- 注释草稿：
  ```js
  // 在图表右上角返回最后一根 K 线的 JD、JK、OPI、VOL、N 与象限状态表格，缺持仓或主动买卖量时明确显示无真实数据/无数据提示而非 0。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: QUADRANTS / STATES
- 归类：定制
- 原生锚点：OpenAlgo 乾坤指标八象限配色与空心/实心状态表契约
- 注释草稿：
  ```js
  // 固定八个象限的颜色、所看指标（D 系看 JD 环比、K 系看 JK 环比）与判定函数，并展开为 1～16 号实心/空心状态表供 K 线着色与绘制共用。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: default({ registerIndicator })
- 归类：定制
- 原生锚点：openalgo frontend/src/lib/trading/customIndicators.ts registerIndicator(descriptor)（placement: "onchart"）
- 注释草稿：
  ```js
  // 默认导出注册 id="taiji-qiankun"、placement="onchart" 的主图 K 线替换指标描述对象，含 symbol 与 bg 设置项及隐藏的 qkState 状态 plot。
  // 随种子释放至 app/strategies/indicators/qiankun.js 走 OpenAlgo 原生自定义指标加载链。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: default.attach(ctx)
- 归类：定制
- 原生锚点：OpenAlgo 指标 attach(ctx) 与原生 POST /api/v1/history 取数接口
- 注释草稿：
  ```js
  // 初始化 store.qkOi 与 store.qkDelta，从上下文读取标的/交易所/周期并经原生 /api/v1/history 拉取真实 oi 与 delta 后每 30 秒刷新触发 ctx.requestRecompute。
  // 卸载时中止请求并清理定时器，缺 symbol/exchange 或非成功响应不更新缓存也不伪造数据。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: default.calc(bars, _settings, store, _ctx)
- 归类：定制
- 原生锚点：OpenAlgo 自定义指标 calc 契约与原生 /api/v1/history oi/delta
- 注释草稿：
  ```js
  // 以相邻有效 OI 差分 P 与原生 delta N 计算 JD=P+N、JK=P-N，按 QUADRANTS 匹配象限并以对应指标当前值与前一根值比较得环比大小，映射到实心/空心状态码。
  // 平盘（收平或较昨收平）归为 0 号白空心状态，P 或 N 缺失时不改公式补零，仅平盘或缺象限时保留对应边界结果。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: default.barColors({ bars, values })
- 归类：定制
- 原生锚点：OpenAlgo 自定义指标 barColors 主图配色钩子
- 注释草稿：
  ```js
  // 按每根 K 线的 qkState 从 STATES 取对应颜色返回颜色数组，无有效状态时返回 null 交由宿主默认色处理。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: default.draws({ bars, values, settings })
- 归类：定制
- 原生锚点：OpenAlgo 自定义指标 draws K 线替换绘制契约（line 影线 + box 实体）
- 注释草稿：
  ```js
  // 为每根状态有效的 K 线输出高低影线 line 与开收实体 box 图元，空心态填充 settings.bg 背景色、实心态填充象限色，从而只画八色 K 线替换默认蜡烛。
  ```

### crates/seams/edge/assets/agents/openlvpa-quant-coach.md :: openlvpa-quant-coach（kind: mode）
- 归类：定制
- 原生锚点：openbitfun agentic/agents custom registry（PathManager::user_agents_dir）与 lvpa_edge::quant_eco::seed_quant_agents、AgentSpawn/Session 派发
- 资产/配置说明：新手引导主 Agent：kind 为 mode，出现在主会话模式选择中；frontmatter 工具集限定为 AgentSpawn、AgentSendInput、AgentWait、AgentList、SessionMessage、Skill 与 MiniAppBrowser，负责按军团派发子席与调用原生 MCP 桥而不直接手工改码；由 seed_quant_agents 写入用户 agents 目录供原生注册表发现并支持界面编辑删除，配套 openalgo-mcp 与 quant-onboarding 技能（由 default_quant_agent_profiles 只补缺省配置）。

### crates/seams/edge/assets/agents/openlvpa-quant-analyst.md :: openlvpa-quant-analyst（kind: subagent）
- 归类：定制
- 原生锚点：openbitfun agentic/agents custom registry（PathManager::user_agents_dir）与 lvpa_edge::quant_eco::seed_quant_agents、AgentSpawn/Session 派发
- 资产/配置说明：单级别量价时空分析 subagent：kind 为 subagent，仅列只读行情/研究类 mcp__openalgo__* 工具（合约搜索、报价、历史 K 线、盘口、指标计算与趋势/动量/波动/支撑阻力快照及期权链数据）加 Skill，未配写单与 Read 工具；供主模式经原生 AgentSpawn/Session 以 agent_type="openlvpa-quant-analyst" 派发做单级别结构分析，不配跨级别收敛或下单权。

### crates/seams/edge/assets/agents/openlvpa-quant-conductor.md :: openlvpa-quant-conductor（kind: subagent）
- 归类：定制
- 原生锚点：openbitfun agentic/agents custom registry（PathManager::user_agents_dir）与 lvpa_edge::quant_eco::seed_quant_agents、AgentSpawn/Session 派发
- 资产/配置说明：跨级别收敛汇总 subagent：kind 为 subagent，工具白名单为 Skill 加只读行情、历史、多周期分析（multi_timeframe_analysis）、相关性、资金与持仓查询类 mcp__openalgo__* 工具；接收各单级别结论与数据时间戳后收敛唯一走势研判与条件情景，不含下单写工具。

### crates/seams/edge/assets/agents/openlvpa-quant-risk.md :: openlvpa-quant-risk（kind: subagent，readonly: true）
- 归类：定制
- 原生锚点：openbitfun agentic/agents custom registry（PathManager::user_agents_dir）与 lvpa_edge::quant_eco::seed_quant_agents、AgentSpawn/Session 派发
- 资产/配置说明：风控与模拟复核 subagent：kind 为 subagent 且显式 readonly: true，工具集只含 Skill 与资金、保证金计算、持仓/挂单/成交流水、Analyzer 状态、合约参数、节假日与订单常量校验等只读 mcp__openalgo__* 工具，不含下单、改单或撤单权限，由原生注册表强制只读边界。

### crates/seams/edge/assets/agents/openlvpa-quant-execution.md :: openlvpa-quant-execution（kind: subagent，readonly: false）
- 归类：定制
- 原生锚点：openbitfun agentic/agents custom registry（PathManager::user_agents_dir）与 lvpa_edge::quant_eco::seed_quant_agents、AgentSpawn/Session 派发
- 资产/配置说明：下单呈报与查单 subagent：kind 为 subagent、readonly: false，工具白名单含只读账户核仓工具与 place_order/place_smart_order/place_basket_order/modify_order/cancel_order/cancel_all_orders 写工具；正文约束先呈报用户确认后走原生 MCP 下单与查单、超时 retry_safe:false 先查单绝不盲目重发，并受 MCP 只读档位与宿主人工审批接缝约束。

### crates/seams/edge/assets/builtin_skills/backtesting/SKILL.md :: backtesting 技能包（SKILL.md + references + examples）
- 归类：转换
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：A 类转换自 OpenAlgo .claude/skills/backtesting（上游 services/agent/skills/registry.py SKILLS 已注册技能）：frontmatter 仅写与目录同名的 name 与中文 description，正文改写为中文 openalgo.backtest 策略类回测指南并对齐宿主原生 Read/Write 与 mcp__openalgo__* 工具名；references 保留上游 sdk/indicators 完整参考资料与中文导读 .zh-CN.md 及 5 个回测示例 .py，各目录 LICENSE-AGPL-3.0 保留上游 AGPL-3.0-only 许可。

### crates/seams/edge/assets/builtin_skills/openscript/SKILL.md :: openscript 技能包（SKILL.md + references/*.oscript）
- 归类：转换
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：A 类转换自 OpenAlgo .claude/skills/openscript（上游 registry.py 已注册技能）：frontmatter 仅含 name/description，正文区分 OpenScript .oscript（study 与 strategy）、JS 图表指标与 Python 策略三条路径，对齐原生编译/部署边界与 mcp__openalgo__* 工具引用；附中文导读、上游 library/strategies/pitfalls/porting 原文与 8 个 .oscript 示例，保留 AGPL-3.0 许可文件。

### crates/seams/edge/assets/builtin_skills/python-strategy/SKILL.md :: python-strategy 技能包（SKILL.md + references）
- 归类：转换
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：A 类转换自 OpenAlgo .claude/skills/python-strategy（上游未入 registry.py SKILLS 但属量化交易技能而选取转换）：frontmatter 仅 name/description，正文说明 OpenLVPA 释放目录下 strategies/scripts/ 与 strategy_configs.json 托管契约及进程隔离事实，替代上游 uv 命令为内置 python 与原生工具；附 contract.zh-CN.md、helpers 6 个静态参考模块与 templates/ema_crossover.py 模板并保留 AGPL-3.0 许可。

### crates/seams/edge/assets/builtin_skills/chart-indicator/SKILL.md :: chart-indicator 技能包（SKILL.md + references）
- 归类：转换
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：A 类转换自 OpenAlgo .claude/skills/chart-indicator：frontmatter 仅 name/description，正文对齐 openalgo-charts JS 指标描述对象契约（registerIndicator、placement onchart/pane）与 OpenAlgo 自定义指标原生加载，指引经原生文件与桥接能力编写；附 api/contract/cookbook/pitfalls 原文与中文导读及 13 个 .js 示例并保留 AGPL-3.0 许可。

### crates/seams/edge/assets/builtin_skills/flow-builder/SKILL.md :: flow-builder 技能包（SKILL.md + references/nodes）
- 归类：转换
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：A 类转换自 OpenAlgo .claude/skills/flow-builder（上游 registry.py 已注册技能）：frontmatter 仅 name/description，正文指导用原生 Read/Write 生成与校验 /flow 无代码工作流 JSON（nodes/edges）并诚实说明无上游聊天 Agent 直接导入工具时的操作边界；附 nodes.md 与中文 nodes.zh-CN.md 节点键参考并保留 AGPL-3.0 许可。

### crates/seams/edge/assets/builtin_skills/openalgo-mcp/SKILL.md :: openalgo-mcp 技能
- 归类：定制
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：OpenLVPA 新建骨架技能：frontmatter 仅 name/description，正文说明通过宿主原生预置 MCP 调用 mcp__openalgo__* 工具（工具前缀以会话实际列表为准）、OPENALGO_MCP_READ_ONLY 与 OPENALGO_MCP_TOOLSETS 权限档位、券商/数据源数据口径与连接排障，不私开 HTTP 端口或另写 MCP 桥接脚本。

### crates/seams/edge/assets/builtin_skills/quant-analysis/SKILL.md :: quant-analysis 技能
- 归类：定制
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：OpenLVPA 新建骨架技能：与 openlvpa-quant-analyst subagent 配套，约束只对指定单一标的单一时间级别做量价时空（趋势、量能、OI、delta、支撑阻力、四象乾坤）结构分析，严禁输出直接买卖信号或跨级别收敛决策。

### crates/seams/edge/assets/builtin_skills/quant-risk/SKILL.md :: quant-risk 技能
- 归类：定制
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：OpenLVPA 新建骨架技能：与 openlvpa-quant-risk subagent 配套，规定下单呈报前五项只读核对（资金保证金、持仓敞口、合约参数与交易时段、Analyzer 模拟状态、MCP 只读档位）及人工确认纪律。

### crates/seams/edge/assets/builtin_skills/quant-onboarding/SKILL.md :: quant-onboarding 技能
- 归类：定制
- 原生锚点：openbitfun skills/builtin.rs ensure_builtin_skills_installed（embedded_builtin_skills.rs 嵌入释放到 PathManager::builtin_skills_dir() 即用户 skills/.system/）与原生 Skill 工具
- 资产/配置说明：OpenLVPA 新手引导骨架技能：配合 openlvpa-quant-coach 主模式，引导检查后端自启、MCP 只读连接、/setup 建号与 /apikey 取 key、国内券商/公共源登录、K 线与四象乾坤加载、Analyzer 模拟首单及军团派发流程；提示引用同目录 references/ 中文资料库离线讲解。

### crates/seams/edge/assets/builtin_skills/quant-onboarding/references/index.json :: quant-onboarding/references 中文新手资料库（index.json + 24 篇 .md）
- 归类：转换
- 原生锚点：OpenAlgo 官方文档 docs/userguide 与新手教程外链资产本地翻译（AGPL-3.0-only），随内置技能 builtin.rs 逐文件释放供宿主内离线阅读与原生 Read 检索
- 资产/配置说明：index.json 为 24 条数组索引，每条记录 file、中文标题 title_zh、来源 source_url/source_path、上游 upstream_commit 与 upstream_commit_date、license（AGPL-3.0-only）、retrieved_at 与 topic；对应同目录 24 篇非空中文翻译 Markdown，涵盖平台定位、概念、安装建号、券商连接、行情历史、OpenScript、Analyzer、下单与故障排查等，来源与许可同时登记于根 NOTICE，不往 MiniApp 私有目录重复放第二份。

### crates/seams/edge/assets/builtin_skills :: LICENSE-AGPL-3.0
- 归类：继承
- 原生锚点：OpenAlgo 上游 AGPL-3.0-only 许可证全文与根 NOTICE 许可分层声明
- 资产/配置说明：backtesting、chart-indicator、flow-builder、openscript、python-strategy 五个转换技能目录各附一份上游 LICENSE-AGPL-3.0 原文，随原生内置技能释放完整保留版权与许可文本。

### crates/seams/edge/assets/builtin_skills :: references 示例与辅助脚本（.py/.js/.oscript）
- 归类：继承
- 原生锚点：OpenAlgo .claude/skills/{backtesting,python-strategy,chart-indicator,openscript} 示例脚本与 OpenBitFun 原生 Read/Skill 静态参考加载
- 资产/配置说明：包含 backtesting/references/examples 下 5 个 .py 回测示例、python-strategy/references/helpers 下 6 个辅助 .py 模块（_host、backtest、kit、kit_sync、rehearse、validate）与 templates/ema_crossover.py、chart-indicator/references/examples 下 13 个指标 .js 及 openscript/references/examples 下 8 个 .oscript 示例；首行均带中文来源与 AGPL-3.0-only 许可注释头，作为技能参考资料随包原样释放，由 Agent 读取参考或由用户在原生回测/指标入口自行选用，宿主不在技能加载时自动执行这些脚本，故不写函数级注释草稿。

### scripts/openalgo-miniapp.mjs :: applyPairs
- 归类：定制
- 原生锚点：openAlgoRouterPlugin 字符串锚点精确替换规则
- 注释草稿：
  ```js
  // openAlgoRouterPlugin 内部闭包：按 [from, to] 对顺序检查源串包含关系并以 split/join 全量替换，任一锚点缺失即抛错中止构建以防上游改动后静默失效。
  ```

### scripts/openalgo-miniapp-entry.tsx :: BASE
- 归类：定制
- 原生锚点：openbitfun bridge_builder.rs app.call("http") 与 loopback 相对 URL 解析基址
- 注释草稿：
  ```tsx
  // 定义固定回环基址 http://127.0.0.1/ 作为相对路径 URL 解析的基准原点，不绑定后端实际动态端口（真实端口由 worker.js flaskPort 探测）。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: OF_INTERVALS / HIS_INTERVALS
- 归类：定制
- 原生锚点：OpenAlgo 原生 /api/v1/history 支持的周期格式集合
- 注释草稿：
  ```js
  // 定义指标兼容的分钟/小时/日周期集合，供 ofInterval 把图表周期归一到原生历史接口可用周期（日线传 D，未知回退 1m）。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: NAMES
- 归类：定制
- 原生锚点：OpenAlgo 四象八象限固定中文状态名称表
- 注释草稿：
  ```js
  // 按 Q=1～8 固定顺序声明八象限多空阶段名称（D1～D4 与 K1～K4），仅供指标读数表展示，不修改计算判定。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: RAW_STICKS / STICKS
- 归类：定制
- 原生锚点：OpenAlgo 四象绘制颜色与实心/透明度分段规则表
- 注释草稿：
  ```js
  // 声明八象限各分段的区间端点编码（a、b 映射 JD/JK 组合）、颜色与实心透明度标志，并在模块加载时按固定 DL===1 档位筛入 STICKS[q] 供 draws 使用。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: segVal / numOrNull / fmt
- 归类：定制
- 原生锚点：OpenAlgo 指标纯数值安全转换与绘制坐标换算
- 注释草稿：
  ```js
  // segVal 按端点编码取 0、JD、-JK 或 JD-JK 作为绘制价格坐标；numOrNull 仅放行有限数值否则返回 null；fmt 负责表格数值格式化（null 显示破折号）。
  ```

### crates/seams/edge/assets/openalgo/indicators/sixiang.js :: contextOf / fetchHistory / refresh
- 归类：定制
- 原生锚点：OpenAlgo 原生 POST /api/v1/history 与 /auth/session-status 接口契约
- 注释草稿：
  ```js
  // attach 内部函数组：contextOf 从 ctx.settings/dataContext/bars 解析标的、推断加密交易所与前后各扩 1 小时的起止日期；fetchHistory 缓存会话 apikey 后请求原生 /api/v1/history 更新 sxOi/sxDelta；refresh 拉数后触发 ctx.requestRecompute 并按 30 秒周期定时刷新。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: EMPTY_SOLID / EMPTY_HOLLOW
- 归类：定制
- 原生锚点：OpenAlgo 乾坤指标实心/空心 K 线标志常量
- 注释草稿：
  ```js
  // 定义实心（0）与空心（1）两个内部状态常量，供 STATES 表与 draws 选择实体填充色或背景色使用。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: OF_INTERVALS / HIS_INTERVALS
- 归类：定制
- 原生锚点：OpenAlgo 原生 /api/v1/history 支持的周期格式集合
- 注释草稿：
  ```js
  // 声明乾坤指标支持的分钟、小时与日线周期白名单，配合 ofInterval 把宿主图表周期映射为原生历史接口接受的 interval 值。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: numOrNull / ofInterval
- 归类：定制
- 原生锚点：OpenAlgo 指标数值有效性判断与历史周期归一规则
- 注释草稿：
  ```js
  // numOrNull 仅接受有限数值并拒绝 NaN/非数字；ofInterval 将 60/60m 归一为 1h、d/day 归一为 1d，不在集合内的周期回退 1m。
  ```

### crates/seams/edge/assets/openalgo/indicators/qiankun.js :: contextOf / fetchHistory / refresh
- 归类：定制
- 原生锚点：OpenAlgo 原生 POST /api/v1/history 与 /auth/session-status 接口契约
- 注释草稿：
  ```js
  // attach 内部函数组：contextOf 按设置覆盖或当前图表标的/交易所/周期计算前后各扩 1 小时的日期窗口；fetchHistory 取会话 apikey 调原生 /api/v1/history 并仅写入非零真实 oi 与真实 delta 映射；refresh 定时 30 秒刷新并触发 ctx.requestRecompute 重算。
  ```

## D 共享数据层与加密数据源

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _http
- 归类：定制
- 原生锚点：上游 `utils.httpx_client.get_httpx_client` 共享 HTTP 客户端单例
- 注释草稿：
  ```python
  # 返回 OpenAlgo 原生共享 httpx 客户端，复用上游连接池与代理配置，不另建私有会话。
  # 供 Binance UM 与 Bybit/OKX 回退公共接口统一发起只读 GET 请求。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _status_code
- 归类：定制
- 原生锚点：httpx `HTTPStatusError.response.status_code` 异常响应契约
- 注释草稿：
  ```python
  # 从 httpx 异常对象安全提取 HTTP 状态码，无响应对象时返回 None，供数据源故障判定使用。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _is_source_outage
- 归类：定制
- 原生锚点：Binance UM REST 可达性分类内部契约
- 注释草稿：
  ```python
  # 判定异常是否属于源站不可达：无状态码的网络异常、401/403/429/451 限流封禁及 5xx 视为源站故障。
  # 普通参数类 4xx（如 400）返回 False 直接抛出，不触发跨源回退以掩盖请求错误。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _alt_json
- 归类：定制
- 原生锚点：Binance UM 多备用公共域名的 JSON GET 回退内部契约
- 注释草稿：
  ```python
  # 按顺序尝试候选镜像 URL 的只读 GET 并返回 JSON，全部失败时抛出带最后错误的 RuntimeError。
  # 只承接公开行情接口回退，不修改上游请求参数语义，也不在失败时伪造空响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _bybit_kline_rows
- 归类：定制
- 原生锚点：Binance `/fapi/v1/klines` 返回行结构（开高低收量与收盘时间）
- 注释草稿：
  ```python
  # Bybit `/v5/market/kline`（category=linear）K 线回退：把 interval 映射为 Bybit 周期并升序重排为 Binance 行格式。
  # 附加 `data_source` 尾字段 `bybit` 标明回退来源（消费方只读 0～5 列）；不支持的周期直接抛 ValueError，两域名均失败抛 RuntimeError。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _bybit_open_interest
- 归类：定制
- 原生锚点：Binance `/fapi/v1/openInterest` 返回结构（symbol/openInterest/time）
- 注释草稿：
  ```python
  # Bybit `/v5/market/open-interest`（5min 粒度、limit=1）最新持仓量回退，依次尝试主备域名。
  # 返回携带 `data_source: bybit` 的单源快照；无有效 openInterest 时不补零，抛出 RuntimeError。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _okx_open_interest
- 归类：定制
- 原生锚点：Binance `/fapi/v1/openInterest` 返回结构（symbol/openInterest/time）
- 注释草稿：
  ```python
  # OKX `/api/v5/public/open-interest`（SWAP）持仓快照回退，将 `BTCUSDT` 转为 `BTC-USDT-SWAP` 并取币种计仓 `oiCcy`。
  # 返回携带 `data_source: okx` 的单源结果；无数据或 code 非 0 时抛 RuntimeError，不伪造数值。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _fallback_oi_history
- 归类：定制
- 原生锚点：`fetch_oi_history` 整窗单源回退内部契约，返回 `( {t_ms: oi}, source_name )`
- 注释草稿：
  ```python
  # OI 历史整窗回退：先用 Bybit `/v5/market/open-interest` 按周期分页拉满窗口，失败或周期不支持再整窗切换 OKX rubik OI 历史接口。
  # 返回排序后的 `{毫秒时间戳: 持仓量}` 与单一来源名，绝不把不同交易所点位混拼成一条序列，也不伪造更早历史。
  # Bybit 与 OKX 均无有效数据时抛出 RuntimeError，由上层如实报错而不回退补零。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _fapi_fallback
- 归类：定制
- 原生锚点：`fapi_get` 四个白名单端点的跨源回退路由（klines/openInterest/ticker/depth）
- 注释草稿：
  ```python
  # 按端点路由到 Bybit/OKX 公共接口回退：klines 取 Bybit，openInterest 先试 Bybit 再试 OKX，24hr ticker 与 depth 取 Bybit linear。
  # 回退结果保留 `data_source` 来源标识；未在白名单内或无对应路由的端点抛 RuntimeError，不静默返回空数据。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: fapi_get
- 归类：定制
- 原生锚点：Binance USDⓈ-M 永续公共 REST（`/fapi/v1/klines`、`/fapi/v1/openInterest` 等）只读 GET 契约
- 注释草稿：
  ```python
  # Binance UM 公共接口统一入口（签名 `fapi_get(path, params=None, timeout=10, allow_fallback=True)`）：优先请求原生 `fapi.binance.com`，参数透传，非源站故障（如普通 4xx 参数错误）立即抛出。
  # 仅在源站不可达且 `allow_fallback=True` 且端点属于四个白名单时调用 `_fapi_fallback` 跨源回退；`allow_fallback=False` 或回退失败时如实抛 RuntimeError，不伪造可用响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _zip_day
- 归类：定制
- 原生锚点：Binance 官方历史数据归档 `data.binance.vision` 日度 zip CSV 格式
- 注释草稿：
  ```python
  # 下载并解压 Binance UM 日度归档 zip，兼容首行表头与纯数字首列两种 CSV 布局并自动跳过非数据行。
  # 官方域名与 S3 镜像依次回退；404 视为当日无归档继续下一镜像，其余异常记录后在全部镜像失败时抛出，未发布日期返回空列表。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: _metrics_ts_ms
- 归类：定制
- 原生锚点：Binance UM metrics CSV 时间列（秒、毫秒、微秒时间戳或 UTC 字符串）解析契约
- 注释草稿：
  ```python
  # 把 metrics CSV 首列统一解析为毫秒时间戳：按数值位数识别秒/毫秒/微秒，非纯数字按 UTC `YYYY-MM-DD HH:MM:SS` 解析。
  # 无法识别的格式由解析异常如实暴露，由调用方按坏行跳过。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: archive_metrics_day
- 归类：定制
- 原生锚点：`data.binance.vision/data/futures/um/daily/metrics` 日度 metrics 文件（第 3 列 `sum_open_interest`）
- 注释草稿：
  ```python
  # 读取指定 UTC 日期的 Binance 永续 metrics 日归档，提取毫秒时间戳到真实持仓量 `sum_open_interest` 的映射。
  # 归档不存在返回空 dict；单行时间或数值损坏仅跳过该行，不把缺失持仓量写成 0。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/binance_um.py :: fetch_oi_history
- 归类：定制
- 原生锚点：Binance `/futures/data/openInterestHist` 持仓量历史 + 官方 metrics 日归档，供 `/api/v1/history` 的 `oi` 列对齐
- 注释草稿：
  ```python
  # 取 Binance 永续同源连续 OI 历史（签名 `fetch_oi_history(symbol, start_ms, end_ms, period='5m', allow_fallback=True)`）：先经 `fapi_get`（关闭单页跨源回退）分页拉 `/futures/data/openInterestHist`，覆盖不足 70% 的日期用官方 metrics 日归档 `setdefault` 补齐缺口。
  # `1d` 周期按 UTC 日去重保留最后观测；周期经 `OI_PERIOD_MAP` 映射，不支持时告警并落 5m 桶，合约名经 `native_perp_symbol` 归一为交易所原生符号。
  # 仅当 Binance REST 与归档链可用时返回 Binance 序列；源不可用或覆盖不全且 `allow_fallback=False` 时抛 RuntimeError，`allow_fallback=True` 时把整窗一次性切换给 `_fallback_oi_history` 单一回退源，严禁跨所混拼或差分制造 OI 跳变，也绝不补零。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: BUCKET_MS
- 归类：定制
- 原生锚点：天勤 `delta_est` 估算桶周期表与上海时区对齐常量（`BUCKET_MS`、`SH_OFFSET_MS`、`WEEK_ANCHOR_MS`）
- 注释草稿：
  ```python
  # `BUCKET_MS` 定义 1m 到 4h、1d/D 与 W/1w 各周期的毫秒桶长；`SH_OFFSET_MS = 8 * 3_600_000` 为 Asia/Shanghai 相对 UTC 偏移。
  # `WEEK_ANCHOR_MS = 4 * 86_400_000 - SH_OFFSET_MS` 对应 1970-01-05 周一 00:00（上海时间），作为周线桶锚点，保证周桶周一零点对齐。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: _default_root
- 归类：定制
- 原生锚点：`OPENALGO_1M_DIR` / `DATABASE_URL` 派生的本地估算库目录解析契约
- 注释草稿：
  ```python
  # 优先取环境变量 `OPENALGO_1M_DIR`；否则若 `DATABASE_URL` 为 sqlite 文件路径则落其同级 `history_1m` 目录，最后回退项目 `data/history_1m`。
  # 只解析路径不创建目录、不读写 L0 外部配置目录。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: _bucket_ms
- 归类：定制
- 原生锚点：`BUCKET_MS` 周期查表内部契约
- 注释草稿：
  ```python
  # 返回 `interval` 对应的毫秒桶长；不在 `BUCKET_MS` 中的周期直接抛 `ValueError`，由上层如实暴露而不静默按 1m 聚合。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: bucket_start_ms
- 归类：定制
- 原生锚点：上海时区 K 线桶起点计算，供 `cntqsdk` 历史与 `read_buckets` 桶对齐共用
- 注释草稿：
  ```python
  # 把毫秒时间戳归入所属周期桶起点（内部经 `_bucket_ms` 映射，同为桶长对齐逻辑）：先经 `_bucket_ms` 校验周期（不支持时抛 `ValueError` 不吞错）。
  # 周周期（W/1w）按 `WEEK_ANCHOR_MS` 对齐到上海时间周一零点，其余周期按 `SH_OFFSET_MS` 对齐到上海自然周期边界，使跨周期聚合与 `read_buckets` 使用同一锚点。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: resolve_contract
- 归类：定制
- 原生锚点：`broker._shared.symbol_map` 的 `to_tq_symbol` / `from_tq_symbol` 合约归一契约
- 注释草稿：
  ```python
  # 把本地合约符号先转天勤格式再解析回规范 `(canon_sym, canon_ex)`，返回 `(tq_symbol, canon_sym, canon_ex)` 三元组。
  # 保证同一合约在 WAL 估算库中的读写键一致；非法合约由 symbol_map 抛出 ValueError。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: is_futures_request
- 归类：定制
- 原生锚点：国内六家期货交易所（`TQ_EXCHANGES`）与加密交易所区分契约
- 注释草稿：
  ```python
  # 判断请求是否属于国内期货：交易所属六家期货所直接为 True，属加密所直接为 False，未指明交易所时尝试 `resolve_contract` 解析判定。
  # 解析异常返回 False，供上层决定是否需要价差法估算（加密所不走期货估算）。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: classify
- 归类：定制
- 原生锚点：实时盘口价差法主动买卖归属规则（返回 `(buy, sell)`）
- 注释草稿：
  ```python
  # 价差法归属成交量增量 `dv`（签名 `classify(dv, price, prev_price, bid1, ask1)`）：`ask1` 非空且 `price >= ask1` 归主动买 `(dv, 0.0)`，`bid1` 非空且 `price <= bid1` 归主动卖 `(0.0, dv)`。
  # 成交价落在买卖价差之内（未触及买一卖一边界）时按当前最终实现确定归买 `(dv, 0.0)`；对非负 `dv` 恒满足 `buy + sell == dv` 成交量守恒，结果属盘口估算而非交易所原生主动买卖方向。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: read_buckets
- 归类：定制
- 原生锚点：`cntqsdk/api/data.py` 消费契约：返回 `{bucket_start_ms: (buy_sum, sell_sum)}`，上层计算 `buy - sell` 写入 `delta` 列并写 `delta_source = 'quote_rule_estimated'`
- 注释草稿：
  ```python
  # 以只读模式（`mode=ro`）打开 `cn_delta_est.db`，读取合约在 `[start_ms, end_ms]` 内已累积的估算买卖量并按 `bucket_start_ms` 聚合到目标周期（周线同样按周一零点锚点对齐，不吞 `_bucket_ms` 的 `ValueError`）。
  # 早于 `bucket_start_ms(start_ms)` 的桶被剔除；库文件不存在或某桶无样本时不在返回 dict 中给 0 占位。
  # 本模块只累积与聚合估算买卖量，`delta` 与估算来源标注列 `delta_source` 由下游 `cntqsdk` 据本返回值写出（有样本处标 `quote_rule_estimated`，无样本处为 None）。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: _num
- 归类：定制
- 原生锚点：行情快照非负数值校验内部契约
- 注释草稿：
  ```python
  # 把快照字段转为非负有限浮点数；None、空串、非数值、负数或 NaN 一律返回 None，防止脏行情污染估算库。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: record_quote
- 归类：定制
- 原生锚点：天勤实时盘口快照累积入口，写入本地 `cn_delta_est.db`（WAL 模式 `snaps` 去重表与 `bars` 累加表）
- 注释草稿：
  ```python
  # 校验 `ltp/bid/ask/volume` 有效且 `ask >= bid` 后，将时间戳归入上海时区 1m 桶；首笔快照只建立 `_LAST_VOL` 基线不计增量，后续以相邻成交量差 `dv` 调 `classify` 估算买卖量（保证 buy+sell==dv）。
  # 先在单个 SQLite 事务内以 `INSERT OR IGNORE` 写 `snaps` 去重时间戳（重复时间戳直接返回 False）并累加 `bars` 的 buy/sell，落库提交成功后才更新内存 `_LAST_VOL` 与 `_LAST_PRICE`。
  # `sqlite3.Error` 返回 False 且不推进 `_LAST_VOL`，保证重试不丢量不重算；估算来源由下游 `delta_source` 列标 `quote_rule_estimated`，不伪造更早历史。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/delta_est.py :: record_tq_quotes
- 归类：定制
- 原生锚点：`record_quote` 批量包装，供天勤批量快照回调调用
- 注释草稿：
  ```python
  # 遍历 `(symbol, exchange, quote)` 快照序列逐条调用 `record_quote`，返回本次实际产生新增量并写入成功的条数。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/__init__.py :: 包初始化与命名空间（无导出函数）
- 归类：定制
- 原生锚点：OpenAlgo `broker` 包下自建共享数据层 Python 包标记
- 资产/配置说明：`_shared/__init__.py` 为 0 字节纯空 `__init__.py`，仅声明 Python 包命名空间供 `broker._shared.*` 导入，无配置项与可执行符号，不加注释。

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: is_crypto_exchange
- 归类：定制
- 原生锚点：国内历史/行情共享层交易所分类（`CRYPTO_EXCHANGES`）
- 注释草稿：
  ```python
  # 判断交易所代码（忽略大小写与空白）是否属于加密数据源集合 `CRYPTO`/`BINANCE`。
  # 供历史与快照路由分流加密链路，避免加密品种误走国内期货/股票公共源。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _db_path
- 归类：定制
- 原生锚点：上游 broker 目录内本地 K 线缓存库路径契约
- 注释草稿：
  ```python
  # 把库名解析到 `broker/db/<db_name>`（成品树内本地缓存），默认 `cnhistory_klines.db`。
  # 仅拼接路径，不写用户配置目录或外部固定盘符。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _db_conn
- 归类：定制
- 原生锚点：SQLite 本地 K 线缓存表 `klines` 与覆盖区间表 `ranges` 读写连接
- 注释草稿：
  ```python
  # 创建父目录并以 WAL、15s busy_timeout 打开缓存库，确保 `klines`（主键含 symbol/exchange/interval/ts）与 `ranges` 表存在。
  # `oi` 列允许 NULL，保留缺真实持仓量时的空值语义而不强制填 0。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: normalize_stock_symbol
- 归类：定制
- 原生锚点：A 股代码与 SH/SZ/BJ 交易所归一规则
- 注释草稿：
  ```python
  # 剥离 `sh/sz/bj` 前缀或 `.后缀` 后按代码首位段判定交易所：60/68/90/51/56/58/11 归 SH，43/83/87/88/92 归 BJ，其余归 SZ。
  # 返回 `(纯数字代码, 交易所)`，供东方财富、腾讯与新浪接口统一拼码。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: tx_code
- 归类：定制
- 原生锚点：腾讯行情接口 `sh/sz/bj` 前缀代码格式
- 注释草稿：
  ```python
  # 把股票代码转换为腾讯接口所需的 `sh600000` 式小写前缀代码，已有前缀时原样规范化返回。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: eastmoney_secid
- 归类：定制
- 原生锚点：东方财富 K 线接口 `secid`（市场 1=SH，0=SZ/BJ）格式
- 注释草稿：
  ```python
  # 将股票代码与交易所转换为东方财富 `secid`（上海市场前缀 `1.`，其余 `0.`），供 push2his 接口查询。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _to_ts
- 归类：定制
- 原生锚点：国内行情源时间字符串（日线或分钟线）转 Asia/Shanghai 秒时间戳
- 注释草稿：
  ```python
  # 按日线 `%Y-%m-%d` 或分钟 `%Y-%m-%d %H:%M[:%S]` 解析时间串，附加上海时区后返回 Unix 秒。
  # 与 OpenAlgo `history_service` 对 timestamp 秒级整型列的消费约定一致。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _parse_window
- 归类：定制
- 原生锚点：`/api/v1/history` `start_date`/`end_date` 窗口参数解析
- 注释草稿：
  ```python
  # 接受 datetime、date 或字符串形式的起止日期，按上海时区转为秒时间戳；`end=True` 且仅给日期时补齐到当日 23:59:59。
  # 确保请求边界闭区间覆盖整日行情。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _merge_ranges
- 归类：定制
- 原生锚点：`ranges` 表连续已缓存区间合并维护
- 注释草稿：
  ```python
  # 把新拉取的 `[start_ts, end_ts]` 与该标的已有缓存区间合并去重叠（相邻 1 秒视为连续），整体替换该标的区间记录。
  # 只记录真实成功落库的覆盖范围，避免后续误判未拉过的空洞区间为已覆盖。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _is_covered
- 归类：定制
- 原生锚点：`ranges` 表连续覆盖判定
- 注释草稿：
  ```python
  # 按区间连续性判断 `[start_ts, end_ts]` 是否完全被已落库区间覆盖，存在任何缺口即返回 False 触发补拉。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _fetch_em_klines
- 归类：定制
- 原生锚点：东方财富 push2his `kline/get` 公共历史接口（fqt=1 前复权）
- 注释草稿：
  ```python
  # 从东方财富拉取股票日/周/月或分钟前复权 K 线，成交量由手换算为股（×100），无持仓量字段故 `oi` 置 None。
  # 返回 `(ts, open, high, low, close, volume, None)` 元组列表；非支持周期或上游无数据返回空列表，由上层切换备用源。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _fetch_tx_day
- 归类：定制
- 原生锚点：腾讯 `fqkline/get` 前复权日/周/月 K 线接口（单次 640 根分页）
- 注释草稿：
  ```python
  # 以 640 根为页向前翻页拉取腾讯前复权日/周/月线（最多 12 页），成交量由手换算为股，`oi` 为 None。
  # 遇到空页或覆盖到 `start_ts` 即停止并去重排序，不伪造历史缺口数据。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _fetch_tx_min
- 归类：定制
- 原生锚点：腾讯 `mkline` 分钟 K 线接口（1m/5m/15m/30m/1h，320 根）
- 注释草稿：
  ```python
  # 拉取腾讯公开分钟线（最多 320 根）并换算成交量单位、标记 `oi=None`。
  # 不支持的分钟周期直接抛 ValueError，由上层决定回退或报错。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _fetch_sina_fut
- 归类：定制
- 原生锚点：新浪内盘期货 `InnerFuturesNewService`（getFewMinLine / getDailyKLine）接口
- 注释草稿：
  ```python
  # 拉取国内期货新浪公开分钟或日线（含真实持仓量 `p` 字段写入 `oi`），JSONP 响应解包并翻页向前取日线。
  # `W`/`M` 周期由日线按上海时区以周五周线/月末月线重采样（OHLC 聚合、成交量求和、oi 取末值）；缺持仓量保留 None，不补零。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: periods_cn
- 归类：定制
- 原生锚点：国内源公开分钟周期集合声明
- 注释草稿：
  ```python
  # 返回上游分钟接口原生支持的周期元组 `('1m', '5m', '15m', '30m', '1h')`，供调用方区分原生周期与合成周期。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: fetch_klines_upstream
- 归类：定制
- 原生锚点：上游公共 K 线路由（新浪期货、东方财富股票、腾讯备用）到统一列契约
- 注释草稿：
  ```python
  # 按交易所与周期选择原生公共源：期货走新浪（含 oi），股票优先东方财富、无数据或异常时切腾讯备用，腾讯仍空且东财曾报错则抛东财原错。
  # 显式拒绝 CRYPTO 交易所（加密 K 线必须走加密专用链），不支持的周期抛 ValueError，不补零冒充历史。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _aggregate
- 归类：定制
- 原生锚点：由基础周期合成复合分钟周期（`BASE_INTERVALS`）的 OHLCV/OI 聚合
- 注释草稿：
  ```python
  # 按固定秒桶聚合基础周期 K 线：开盘价取首、最高取 max、最低取 min、收盘取末、成交量求和、持仓量取桶内最后观测值。
  # 仅聚合真实存在的基础 K 线，不生成无成交空洞桶。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _sina_fut_query
- 归类：定制
- 原生锚点：新浪期货 4 位年月合约码查询格式转换
- 注释草稿：
  ```python
  # 把 OpenAlgo 郑商所 3 位年月合约码（如 `CF605`）补齐当年十年位还原为新浪 4 位码（`CF2605`），非该形态原样大写返回。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: normalize_fut_oa_symbol
- 归类：定制
- 原生锚点：国内期货合约代码到 OpenAlgo 原生符号规范（郑商所 3 位、中金所大写、其余小写）
- 注释草稿：
  ```python
  # 按交易所规则规范化期货代码：CZCE 去 4 位年份十位保留 3 位并大写品种，CFFEX 品种大写，其余期货所品种小写。
  # 不符合 `品种+3~4位数字` 形态的符号原样返回。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: get_cached_history
- 归类：定制
- 原生锚点：`BrokerData.get_history` 共享实现：供 `cnhistory`/`cnquotes` 承接 `/api/v1/history` 的 DataFrame 契约（`timestamp,open,high,low,close,volume,oi`）
- 注释草稿：
  ```python
  # 国内历史缓存主入口：合约与窗口归一后，复合周期（2m/3m/10m/20m/2h）递归取基础周期并聚合，其余周期在 `ranges` 未覆盖或贴近最新尾盘时从上游拉取并以写锁落 SQLite。
  # 返回带 `COLUMNS` 列结构的 DataFrame；缺失 `oi` 保持 None（配合合成期 `history_service.py` 对本组券商不补 0 的转换），上游与缓存皆空时返回带列空表而不伪造行。
  # 拒绝 CRYPTO 交易所与不支持周期并抛 ValueError；`oi` 列显式保持 object dtype 以容纳 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _float
- 归类：定制
- 原生锚点：宽松浮点转换内部工具
- 注释草稿：
  ```python
  # 把输入转为 float，转换失败返回 0.0；仅用于非持仓量的数值容错场景。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _opt_float
- 归类：定制
- 原生锚点：可空数值解析内部契约（缺值保留 None）
- 注释草稿：
  ```python
  # 把输入解析为有限浮点数，None、空串、NaN 或非法值一律返回 None 而不落 0。
  # 用于盘口价格、成交量与持仓量字段，确保缺真实数据时如实保留空值。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: fetch_snapshots
- 归类：定制
- 原生锚点：券商 `get_quotes`/`get_multiquotes`/`get_depth` 统一快照字典契约（`open/high/low/ltp/prev_close/volume/oi/bid/ask/bids/asks/upper_circuit/lower_circuit`）
- 注释草稿：
  ```python
  # 按股票、期货、加密三组分别批量取公共行情：股票走腾讯（五档买卖盘与涨跌停，成交量转手为股），期货走新浪（区分中金所与普通商品字段布局，附真实 oi 与买卖档）。
  # 加密组经 `binance_um.fapi_get` 取 24hr ticker、openInterest 与五档 depth（自动享有同源回退链）；所有组统一经 `_opt_float` 解析，缺 oi 保留 None。
  # 腾讯/新浪批量拉取失败由 HTTP 异常如实抛出；单个加密标的拉取异常只记录 warning 并跳过该标的，不返回伪造报价。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: fetch_cn_future_months
- 归类：定制
- 原生锚点：`master_contract_download` 期货在交易合约发现：新浪批量行情探测真实挂牌合约
- 注释草稿：
  ```python
  # 按内置期货品种表与未来 20 个月枚举候选合约，分块并发探测新浪 `nf_` 报价接口，只保留返回非空报价且最新价字段存在的真实挂牌合约。
  # 返回 `[(oa_symbol, exchange, name)]`；探测全部失败且无任何结果时抛 RuntimeError，不把空名单写成成功。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _parse_lotsize_text
- 归类：定制
- 原生锚点：新浪期货合约资料「交易单位」文本解析内部契约
- 注释草稿：
  ```python
  # 从交易单位文本提取正数合约乘数；空串、含「面值」描述或非正数返回 None，不猜填默认乘数。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: fetch_fut_product_multipliers
- 归类：定制
- 原生锚点：期货品种合约乘数（`lotsize`）查询，供主连/合约表字段对齐
- 注释草稿：
  ```python
  # 并发请求新浪各品种主力页（`{prod}0.shtml`）解析交易单位得到合约乘数；解析或请求失败的品种值为 None 并记录 warning，不伪造乘数。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _fmt_expiry_yyyymmdd
- 归类：定制
- 原生锚点：OpenAlgo `SymToken.expiry` 日期格式（`DD-MON-YY` 大写）转换
- 注释草稿：
  ```python
  # 提取 8 位数字日期并校验为合法日历日，格式化为 OpenAlgo 合约表通用的 `DD-MON-YY` 样式；非法日期返回 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: _past_dates
- 归类：定制
- 原生锚点：交易所日度业务参数文件回溯日期列表内部契约
- 注释草稿：
  ```python
  # 生成从今天起向前 `max_days` 天的 `YYYYMMDD` 字符串序列，用于回溯最近已发布的交易所参数文件。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/cn_common.py :: fetch_fut_expiry_map
- 归类：定制
- 原生锚点：期货合约到期日官方来源聚合（上期所/上能源日度参数 dat、广期所接口、中金所 XML），输出 `{OA大写合约: DD-MON-YY}`
- 注释草稿：
  ```python
  # 从各交易所官方公开合约参数文件拉取真实到期日并统一格式化为 `DD-MON-YY`：上期所/上能源与中金所回溯最近 5 天找可用文件，广期所走原生查询接口。
  # 单源网络异常记录 warning 并继续其他来源，未查到的合约不写入字典，由上层保留空到期日而不编造。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/contract_store.py :: norm_symbol
- 归类：定制
- 原生锚点：郑商所合约代码在 `SymToken.symbol` 中的归一规则
- 注释草稿：
  ```python
  # CZCE 的 4 位年月合约码压缩为 3 位（如 `CF2605` → `CF605`），其余交易所原样返回，保持与 OpenAlgo 合约搜索一致。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/contract_store.py :: perp_oa_symbol
- 归类：定制
- 原生锚点：加密永续合约在 OpenAlgo 内的展示符号（统一 `*USDFUT`）转换契约
- 注释草稿：
  ```python
  # 把交易所原生永续代码（如 `BTCUSDT`、`BTC-USDT-SWAP`）归一为 `BTCUSDFUT` 形式。
  # 仅作 OpenAlgo 侧 `symbol` 标识转换；向交易所发请求时须经 `native_perp_symbol` 还原。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/contract_store.py :: native_perp_symbol
- 归类：定制
- 原生锚点：OpenAlgo `*USDFUT` 合约符号还原为 Binance/Bybit 原生 `*USDT` 合约代码
- 注释草稿：
  ```python
  # 把 `BTCUSDFUT` 还原为 `BTCUSDT`，非 `USDFUT` 结尾原样大写返回；供行情请求与主连落库双向对齐。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/contract_store.py :: contract_row
- 归类：定制
- 原生锚点：`database.symbol.SymToken` ORM 字段字典结构（`symbol/brsymbol/name/exchange/brexchange/token/expiry/strike/lotsize/instrumenttype/tick_size/contract_value`）
- 注释草稿：
  ```python
  # 构造符合 `SymToken` 表字段的合约行：CZCE 代码先归一，普通合约 token 默认取 brsymbol。
  # 对 `CRYPTO` 且 `PERPFUT` 的行统一把 `symbol` 转为 `*USDFUT`、token 存 `交易所:原生代码`，并把 `expiry/strike/contract_value` 收敛为合法默认值，保证原生合约查询与行情路由可消费。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/contract_store.py :: _row_key
- 归类：定制
- 原生锚点：`SymToken` 唯一键 `(symbol, exchange, brexchange)` 提取内部契约
- 注释草稿：
  ```python
  # 返回合约行的 `(symbol, exchange, brexchange or exchange)` 三元组，用于同券商多来源去重索引。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/contract_store.py :: upsert_contracts
- 归类：定制
- 原生锚点：`database.symbol.SymToken` / `db_session` 主合约表写入与 `database.token_db.clear_cache` 缓存刷新契约
- 注释草稿：
  ```python
  # 按 `(symbol, exchange, brexchange)` 对主合约行去重并 upsert 进 `SymToken` 表：复用同键旧行与旧版无 brexchange 的 CRYPTO 行，避免唯一约束冲突；空列表直接抛 RuntimeError 不覆盖已有合约表。
  # `fallback=True` 时只补缺位 `(symbol, exchange)` 不抢占既有券商行；`prune_crypto` 仅清理同一 `prune_owner` 旗下已下市的 `PERPFUT` 旧行，不误删其他来源合约。
  # 事务异常回滚并如实抛出，成功后提交并调用上游 `clear_cache()` 刷新 token 缓存；返回实际写入条数。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/contract_store.py :: sync_crypto_perp_contracts
- 归类：定制
- 原生锚点：主合约下载入口（`master_contract_download`）与币安 `exchangeInfo`、Bybit `instruments-info`、OKX `instruments` 公共接口
- 注释草稿：
  ```python
  # 按优先级拉取 USDT 本位在交易永续合约：先 Binance `exchangeInfo`（解析 LOT_SIZE stepSize 与 PRICE_FILTER tickSize），空或异常再整源切 Bybit linear instruments 分页，最后回退 OKX SWAP instruments（lotsize 取 `lotSz*ctVal`）。
  # Binance 源成功时按 `prune_crypto` 修剪本家下市合约；Bybit/OKX 回退以 `fallback=True` 只补缺位且不跨家修剪，全部源失败抛 RuntimeError 不写空表。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: http_get
- 归类：定制
- 原生锚点：上游 `utils.httpx_client.get_httpx_client` 公共 HTTP GET 封装
- 注释草稿：
  ```python
  # 使用 OpenAlgo 原生共享 httpx 客户端发起 15s 超时的只读 GET 并对非 2xx 调 `raise_for_status()`，错误如实抛给上层。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: _ts
- 归类：定制
- 原生锚点：`/api/v1/history` 日期参数（字符串或秒时间戳）转上海时区秒时间戳
- 注释草稿：
  ```python
  # 数值输入直接转 int；日期字符串按 Asia/Shanghai 零点解析，`end=True` 时取当日 23:59:59，与历史闭区间查询一致。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: _db_path
- 归类：定制
- 原生锚点：加密行情源独立缓存库文件命名（`broker/db/<ns>_klines.db`）
- 注释草稿：
  ```python
  # 按数据源命名空间返回 `broker/db` 下的 SQLite 缓存路径，隔离不同加密源的历史缓存。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: disk_ok
- 归类：定制
- 原生锚点：磁盘安全空间闸（`OPENALGO_MIN_FREE_GB`，默认 20GB）
- 注释草稿：
  ```python
  # 检查数据库所在盘剩余空间是否达到 `OPENALGO_MIN_FREE_GB`（默认 20）GB；查询失败或低于阈值返回 False。
  # 磁盘空间不足时禁止继续写入新历史缓存，落实磁盘安全空间闸。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: _conn
- 归类：定制
- 原生锚点：加密源历史缓存 SQLite 表 `feed_klines` / `feed_ranges` 连接与建表
- 注释草稿：
  ```python
  # 以 15s busy_timeout 打开命名空间缓存库并确保 `feed_klines`（含可空 `oi` 列）与 `feed_ranges` 表存在后返回连接。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: _local
- 归类：定制
- 原生锚点：缓存区间本地读取（返回 `COLUMNS` 列 DataFrame）
- 注释草稿：
  ```python
  # 按命名空间、合约、交易所、周期与时间范围查询 `feed_klines`，按时间升序返回标准 `COLUMNS` DataFrame。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: _covered
- 归类：定制
- 原生锚点：`feed_ranges` 已缓存区间连续性判定
- 注释草稿：
  ```python
  # 检查窗口内是否已有 K 线记录且 `feed_ranges` 记录的已覆盖区间连续包住 `[start_ts, end_ts]`，有断层返回 False。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: _interval_sec
- 归类：定制
- 原生锚点：周期字符串到秒数映射（`_INTERVAL_SEC`）
- 注释草稿：
  ```python
  # 返回周期对应的秒数，未在表中的周期按 60 秒处理，供新鲜度判断使用。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: _merge_feed_ranges
- 归类：定制
- 原生锚点：`feed_ranges` 已拉取区间合并写回
- 注释草稿：
  ```python
  # 合并重叠或相邻的已拉取区间并重写该标的区间表；起止倒置区间忽略，避免把无效范围标记为已缓存。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: _normalize
- 归类：定制
- 原生锚点：上游 K 线 DataFrame 规范化（对齐 OpenAlgo `get_history` 的 `COLUMNS` 契约）
- 注释草稿：
  ```python
  # 把拉取的 K 线转数值并剔除 close 缺失与重复时间戳行、按时间排序，修正开高低收包含关系（high 取 max、low 取 min、open 夹在区间内）。
  # `oi` 列保持 object dtype，缺失或 NaN 保留 None 而不补零。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: cached_history
- 归类：定制
- 原生锚点：加密源 `BrokerData.get_history` 本地缓存优先读取与回写
- 注释草稿：
  ```python
  # 加写锁查询 `feed_ranges` 与新鲜度：区间已完整覆盖且结束时间早于当前周期边界时直接返回本地结果，否则调用 `fetch_fn` 拉取并按 `_normalize` 规范化。
  # 落库前必须通过 `disk_ok` 磁盘空间闸，写入采用 upsert 且 `oi` 仅在新值非空时覆盖（`COALESCE` 保留已有真实持仓量）；返回窗口内本地 DataFrame，空结果交由调用方报错而不补零。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: align_oi
- 归类：定制
- 原生锚点：不同采样周期 OI 序列向 K 线时间戳的对齐（bisect 最近前向匹配）
- 注释草稿：
  ```python
  # 对每个 K 线秒时间戳在有序 OI 时间点中找最近的不晚于该时刻的点，仅在时间差不超过 `tolerance`（默认 300 秒）时采用。
  # 超容差或早于 OI 序列起点的 K 线不强行对齐，防止错配制造假持仓量。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: merge_oi
- 归类：定制
- 原生锚点：把同源 OI 历史合并进 K 线 DataFrame 的 `oi` 列
- 注释草稿：
  ```python
  # 复制 K 线 DataFrame：给定 `tolerance` 时先 `align_oi` 对齐，再逐根用真实 OI 值填充，缺 OI 时回退该行原有非空 oi，仍无则保留 None。
  # 不跨所混源、不补零，保证 `oi` 列为 object 类型供 `history_service` 输出空值。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: persist_oi
- 归类：定制
- 原生锚点：K 线已合并的真实 OI 回写本地缓存库
- 注释草稿：
  ```python
  # 将 DataFrame 中非 None 且非 NaN 的 `oi` 值批量 UPDATE 回对应缓存行；库文件不存在、未过 `disk_ok` 空间闸或无有效 OI 行时直接跳过。
  # 数据库异常回滚并抛出，不吞错损坏缓存。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: make_quote
- 归类：定制
- 原生锚点：OpenAlgo 行情快照标准字段（`QUOTE_KEYS`：`bid/ask/open/high/low/ltp/prev_close/volume/oi`）
- 注释草稿：
  ```python
  # 按上游 `get_quotes` 消费的 `QUOTE_KEYS` 构造浮点字典，`oi` 为 None 时保留 None，其余缺失数值由上游传入默认，不夹带私有字段。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: depth_from_quote
- 归类：定制
- 原生锚点：`BrokerData.get_depth` 返回结构（`bids/asks` 最多五档 + `high/low/ltp/open/prev_close/volume/oi/totalbuyqty/totalsellqty`）
- 注释草稿：
  ```python
  # 把买卖盘数组规范为正价格的前五档 `{price, quantity}`，汇总 `totalbuyqty`/`totalsellqty` 并附带行情快照字段。
  # 买卖盘全空（源不支持深度或盘口无有效报价）时抛 ValueError，不返回伪造挂单深度。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: multiquotes
- 归类：定制
- 原生锚点：券商 `get_multiquotes` 批量报价契约（每项 `{symbol, exchange, data}` 或 `{symbol, exchange, error}`）
- 注释草稿：
  ```python
  # 逐个调用 `fetch_quote` 组装批量结果；单个合约失败时在该项内写入 `error` 字段，不让单个坏标的拖垮整批响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: get_margin_data
- 归类：定制
- 原生锚点：券商 `api/funds.py` 的 `get_margin_data` 资金查询入口（本组纯公共行情源无资金账户）
- 注释草稿：
  ```python
  # 公共行情源没有真实券商资金账户，直接抛 RuntimeError 明确不支持保证金/资金查询，不伪造余额或权益字段。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: make_order_api
- 归类：定制
- 原生锚点：券商 `api/order_api.py` 导出函数集（`place_order_api`/`cancel_order`/`modify_order`/`get_order_book` 等）
- 注释草稿：
  ```python
  # 返回一组只读公共行情券商的下单/撤单/持仓查询拒绝实现：下单与撤改返回 HTTP 400 error 结构，资金/持仓/订单簿返回 error 字典，`cancel_all` 抛 RuntimeError。
  # 所有函数明确说明该源不支持柜台下单，绝不静默成功或伪造订单号。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/http_feed.py :: make_ws_adapter
- 归类：定制
- 原生锚点：上游 `websocket_proxy.base_adapter.BaseBrokerWebSocketAdapter`（`initialize/connect/disconnect/subscribe/unsubscribe` 与 `publish_market_data` ZMQ 发布契约）
- 注释草稿：
  ```python
  # 动态构造继承 `BaseBrokerWebSocketAdapter` 的轮询型 WebSocket 适配类：后台守护线程按 3 秒间隔轮询 `fetch_quote`（模式 3 另调 `fetch_depth`），组装 LTP/QUOTE/DEPTH 结构经原生 `publish_market_data` 推送。
  # `mode` 仅允许 1/2/3，模式 3 无 `fetch_depth` 时返回 `DEPTH_UNSUPPORTED`；拉取异常记录日志跳过该轮不推脏数据，`disconnect` 置停止事件、等待线程退出（最多 5s）、清空订阅并调用 `cleanup_zmq()` 不留孤儿线程。
  # 生成的类 `__name__` 设为 `<Broker>WebSocketAdapter`，供各加密源 `streaming/<broker>_adapter.py` 按上游名称直接导出。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: _rows
- 归类：定制
- 原生锚点：券商 mapping 层响应提取内部契约
- 注释草稿：
  ```python
  # 从上游响应 dict（`status == 'error'` 时视为空）或列表中提取 `data` 并过滤出字典行，供 mapping 函数安全迭代。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: map_order_data
- 归类：定制
- 原生锚点：券商 `mapping/order_data.py` 的 `map_order_data` 契约
- 注释草稿：
  ```python
  # 调用 `_rows` 提取有效订单字典列表；本组公共行情源无真实柜台订单流，返回已提供的原始行不伪造字段。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: calculate_order_statistics
- 归类：定制
- 原生锚点：订单统计字段（`total_buy_orders/total_sell_orders/total_completed_orders/total_open_orders/total_rejected_orders`）
- 注释草稿：
  ```python
  # 按 `action`（BUY/SELL）与 `status`（complete/open/rejected）统计给定订单列表的数量分布，空列表返回全 0 统计。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: transform_order_data
- 归类：定制
- 原生锚点：`transform_order_data` 原样透传转换契约
- 注释草稿：
  ```python
  # 把输入订单序列拷贝为列表返回，保持上游订单字段结构不变。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: map_position_data
- 归类：定制
- 原生锚点：`map_position_data` 持仓列表提取契约
- 注释草稿：
  ```python
  # 经 `_rows` 从响应提取持仓字典行列表，不改写原始数值。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: transform_positions_data
- 归类：定制
- 原生锚点：`transform_positions_data` 透传契约
- 注释草稿：
  ```python
  # 返回持仓列表的浅拷贝，供上游路由直接序列化。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: map_portfolio_data
- 归类：定制
- 原生锚点：`map_portfolio_data` 持仓组合字段（`quantity/average_price/ltp/pnl/pnlpercent/value`）
- 注释草稿：
  ```python
  # 规范化持仓行的持仓数量（取绝对值整数）、均价与现价；缺失现价时回退均价，未提供 pnl/pnlpercent 时按 `(ltp-avg)*qty` 计算并由 value 记录市值。
  # 输入为 error 响应时返回空列表，不生成虚假持仓。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: calculate_portfolio_statistics
- 归类：定制
- 原生锚点：`calculate_portfolio_statistics` 汇总字段（`totalholdingvalue/totalinvvalue/totalprofitandloss/totalpnlpercentage`）
- 注释草稿：
  ```python
  # 汇总持仓市值、成本、盈亏与盈亏百分比（成本大于 0 时计算百分比，否则为 0），四舍五入保留两位小数。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: transform_holdings_data
- 归类：定制
- 原生锚点：`transform_holdings_data` 标准持仓输出字段契约
- 注释草稿：
  ```python
  # 把持仓行规范为 OpenAlgo 前端消费的固定字段集（symbol/exchange/quantity/product/average_price/ltp/pnl/pnlpercent/value），缺失 product 默认 `CNC`。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: map_trade_data
- 归类：定制
- 原生锚点：`map_trade_data` 成交记录提取契约
- 注释草稿：
  ```python
  # 当输入为 dict 时取其 `data` 列表，否则返回空列表，不伪造成交记录。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/order_data.py :: transform_tradebook_data
- 归类：定制
- 原生锚点：`transform_tradebook_data` 透传契约
- 注释草稿：
  ```python
  # 把成交记录序列转为列表返回，保持原始字段不变。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/symbol_map.py :: _tq_prod_case
- 归类：定制
- 原生锚点：天勤 TqSdk 合约品种字母大小写规则（CZCE/CFFEX 大写、其余商品小写）
- 注释草稿：
  ```python
  # 按交易所返回品种代码的正确大小写：CZCE 与 CFFEX 大写，其他商品期货交易所小写，供拼接 TqSdk 合约代码使用。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/symbol_map.py :: to_tq_symbol
- 归类：定制
- 原生锚点：OpenAlgo/天勤符号互转契约（目标为天勤 `EXCHANGE.code` 或主连 `KQ.m@EXCHANGE.prod`）
- 注释草稿：
  ```python
  # 把本地或 OpenAlgo 期货符号规范为天勤原生格式：兼容已带 `KQ.m@`、带 `EXCHANGE.` 前缀、`品种0` 主连及普通 `品种+月份` 代码，自动推导或校验六家期货交易所。
  # CZCE 合约压为 3 位月份码并大写品种，CFFEX 品种大写，其余商品品种小写；非期货所、非法格式或不支持的主连写法直接抛 ValueError，不静默拼接错误合约。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/symbol_map.py :: from_tq_symbol
- 归类：定制
- 原生锚点：天勤原生符号还原为 OpenAlgo 本地 `(symbol, exchange)` 契约
- 注释草稿：
  ```python
  # 把 `KQ.m@SHFE.rb` 主连码还原为 `(RB0, 'SHFE')`，把 `SHFE.rb2610` 等普通合约还原为本地规则代码（CZCE/CFFEX 品种大写、其余小写）。
  # 缺少交易所前缀、品种非字母数字组合或不属六家期货所时抛 ValueError，供 `delta_est.resolve_contract` 严格对齐键名。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/transform_data.py :: transform_data
- 归类：定制
- 原生锚点：券商 `mapping/transform_data.py` 的 `transform_data` 下单参数透传契约
- 注释草稿：
  ```python
  # 把输入下单参数字典拷贝返回，供公共行情源占位的订单路由接口签名兼容，不额外增删字段。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/transform_data.py :: transform_modify_order_data
- 归类：定制
- 原生锚点：`transform_modify_order_data` 改单参数透传契约
- 注释草稿：
  ```python
  # 拷贝并返回改单参数字典，保持上游 `transform_modify_order_data` 函数签名兼容。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/transform_data.py :: map_order_type
- 归类：定制
- 原生锚点：`map_order_type` 订单价格类型映射
- 注释草稿：
  ```python
  # 把价格类型转为大写字符串，未提供时默认 `MARKET`。
  ```

### crates/seams/edge/assets/openalgo/brokers/_shared/transform_data.py :: map_variety
- 归类：定制
- 原生锚点：`map_variety` 产品类型映射
- 注释草稿：
  ```python
  # 返回固定值 `'NORMAL'`，满足上游产品类型映射函数签名；不承载额外门禁判断。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/__init__.py :: 包初始化与命名空间（无导出函数）
- 归类：继承
- 原生锚点：OpenAlgo `broker.binance` 原生包初始化模块（0 字节空文件）
- 资产/配置说明：纯上游继承：binance/__init__.py 为 0 字节空文件（SHA256 与上游空 `__init__.py` 一致），仅声明 `broker.binance` 包命名空间供原生插件加载器导入，不加注释。

### crates/seams/edge/assets/openalgo/brokers/binance/{api,database,mapping,streaming}/__init__.py :: 上游原生空包子包初始化组（api/__init__.py、database/__init__.py、mapping/__init__.py、streaming/__init__.py）
- 归类：继承
- 原生锚点：OpenAlgo `broker.binance` 原生各子包标准目录布局
- 资产/配置说明：纯上游继承：binance/api/__init__.py、binance/database/__init__.py、binance/mapping/__init__.py、binance/streaming/__init__.py 均为 0 字节空文件（SHA256 与上游空 `__init__.py` 一致），承接原生券商包结构，不加注释。

### crates/seams/edge/assets/openalgo/brokers/binance/api/auth_api.py :: authenticate_broker
- 归类：定制
- 原生锚点：上游 `utils/plugin_loader.py` 按名加载 `authenticate_broker` 并期望 `(auth_token, error_message)` 二元组契约
- 注释草稿：
  ```python
  # 以Binance `/api/v3/time` 公共服务器时间接口返回有效 `serverTime`作为Binance USDⓈ-M（U 本位）永续公共行情只读源的无凭据登录握手检查，握手成功返回 `('public-no-auth', None)`。
  # `/api/v3/time` 返回缺 `serverTime`或 HTTP 异常时返回 `(None, 错误说明)`，不伪造有效 token；该源只读，下单由 `order_api` 拒绝。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/data.py :: fetch_oi_map
- 归类：定制
- 原生锚点：Binance OI 历史拉取到秒级时间戳字典 `{t_sec: oi}` 的转换
- 注释草稿：
  ```python
  # 经 `OI_PERIOD_MAP` 换算目标周期，不支持的周期直接返回空 dict（由上层保留 `oi=None` 不补零）。
  # 调用 `fetch_oi_history` 拉真实 OI 序列并把毫秒时间戳过滤到 `[start_ms, end_ms]` 后整除为秒键返回，不跨源混拼。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/data.py :: fetch_bars
- 归类：定制
- 原生锚点：Binance UM `/fapi/v1/klines` 拉取与 OpenAlgo `COLUMNS` DataFrame 契约
- 注释草稿：
  ```python
  # 按 `TIMEFRAME_MAP` 映射周期并以 `native_perp_symbol` 还原交易所符号，从 `start_ms` 正向游标翻页拉 `/fapi/v1/klines`。
  # 只保留已收盘（收盘时间早于当前时间）的 K 线，成交量取原值、`oi` 先置 None 留待 OI 合并；接口返回非列表、游标不前进或超分页上限时抛异常，不补造 K 线。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/data.py :: fetch_quote
- 归类：定制
- 原生锚点：Binance UM `/fapi/v1/ticker/24hr` + `/fapi/v1/openInterest` 快照到 OpenAlgo `QUOTE_KEYS` 契约
- 注释草稿：
  ```python
  # 读取 24hr ticker（含 bidPrice/askPrice 一档盘口）生成标准行情快照，另取 `openInterest` 作为 `oi`（含 Bybit/OKX 回退链）。
  # ticker 非 dict 或缺 `lastPrice` 抛 ValueError；单独取 OI 失败时 `oi` 保留 None 而不写 0。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/data.py :: BrokerData.get_history
- 归类：定制
- 原生锚点：上游 `services/history_service.py` 调用 `BrokerData().get_history(symbol, exchange, interval, start_date, end_date)` 与 `/api/v1/history` 契约
- 注释草稿：
  ```python
  # 加密源历史主入口（同类 `BrokerData.__init__` 仅初始化 `auth_token` 与 `timeframe_map`，`BrokerData.timeframe_map` 为模块周期表属性，不另列注释）：经 `cached_history('binance_um', ...)` 走本地缓存与磁盘闸取 `Binance USDⓈ-M（U 本位）永续 K 线`，无数据抛 ValueError。
  # 再用 `broker._shared.binance_um.fetch_oi_history`（Binance OI 历史与归档/回退链） 拉同源 OI 序列，按 `OI_PERIOD_MAP` 与 `OI_PERIOD_SECONDS`（容差取对应 OI 桶秒数） 的周期容差 `merge_oi` 对齐合并并以 `persist_oi` 落盘（过磁盘空间闸）。
  # 缺真实 OI 时该根 `oi` 保持 None 不补零；OI 拉取接口本身报错如实抛出，由上层反映真实故障而非静默返回假持仓量。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/data.py :: BrokerData.get_quotes
- 归类：定制
- 原生锚点：上游 `BrokerData.get_quotes(symbol, exchange)` 实时单合约行情接口
- 注释草稿：
  ```python
  # 直接调用本模块 `fetch_quote` 返回标准 `QUOTE_KEYS` 行情快照，盘口与持仓量均来自该源公共接口（含上游已声明的同源回退）。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/data.py :: BrokerData.get_multiquotes
- 归类：定制
- 原生锚点：上游 `BrokerData.get_multiquotes(symbols)` 批量行情接口
- 注释草稿：
  ```python
  # 委托 `multiquotes(fetch_quote, symbols)` 逐项拉取报价，单合约失败以 `error` 字段返回而不中断整批。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/data.py :: BrokerData.get_depth
- 归类：定制
- 原生锚点：上游 `BrokerData.get_depth(symbol, exchange)` 五档深度接口
- 注释草稿：
  ```python
  # 先取 `fetch_quote` 快照，再请求 Binance `/fapi/v1/depth`（limit/sz=5），解析为 `price/quantity` 列表交 `depth_from_quote` 组装。
  # 盘口为空时由 `depth_from_quote` 抛 ValueError 明确不支持，不返回伪造挂单深度。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/margin_api.py :: calculate_margin_api
- 归类：定制
- 原生锚点：上游 `api/margin_api.py` 的 `calculate_margin_api(positions, auth)` 保证金计算入口（公共行情源无保证金柜台）
- 注释草稿：
  ```python
  # 纯公共行情券商不支持柜台保证金计算，显式抛 `NotImplementedError` 表明能力边界，不返回伪造保证金数值。
  # 同类/同模块无其他方法；`api/funds.py` 为模块级转导文件，见下方资产/配置说明条目。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/database/master_contract_db.py :: master_contract_download
- 归类：定制
- 原生锚点：上游 `utils/auth_utils.py` 后台调度的 `master_contract_download()` 主合约下载入口（写入 `SymToken`）
- 注释草稿：
  ```python
  # 调用 `sync_crypto_perp_contracts` 同步 USDT 永续合约主表（brexchange=BINANCE，允许修剪本家下市合约）。
  # 返回实际写入合约数；全部合约源不可用时异常如实抛出，不写空主表。
  ```

### crates/seams/edge/assets/openalgo/brokers/binance/api/funds.py :: get_margin_data
- 归类：转换
- 原生锚点：上游券商插件 `api/funds.py` 导出 `get_margin_data` 的模块契约
- 资产/配置说明：`binance/api/funds.py` 仅 1 行：`from broker._shared.http_feed import get_margin_data`，转导共享层同名函数（其注释草稿见 `_shared/http_feed.py :: get_margin_data`），无本文件自建函数体，不重复贴注释。

### crates/seams/edge/assets/openalgo/brokers/binance/api/order_api.py :: make_order_api
- 归类：转换
- 原生锚点：上游券商插件 `api/order_api.py` 导出下单/撤单/订单查询函数的模块契约
- 资产/配置说明：`binance/api/order_api.py` 调用 `_shared.http_feed.make_order_api` 并以 `globals().update(...)` 导出 `place_order_api`、`cancel_order` 等 10 个接口函数（草稿见 `_shared/http_feed.py :: make_order_api`），均返回不支持柜台的 400 错误而不伪造订单。

### crates/seams/edge/assets/openalgo/brokers/binance/mapping/order_data.py :: map_order_data
- 归类：转换
- 原生锚点：上游券商 `mapping/order_data.py` 十个标准导出函数（map_order_data、calculate_order_statistics 等）
- 资产/配置说明：`binance/mapping/order_data.py` 以 `from broker._shared.order_data import (...)` 原样转导 `_shared/order_data.py` 全部 10 个函数（各自注释草稿见 `_shared/order_data.py` 对应条目），本文件无自建函数定义。

### crates/seams/edge/assets/openalgo/brokers/binance/mapping/transform_data.py :: transform_data
- 归类：转换
- 原生锚点：上游券商 `mapping/transform_data.py` 标准导出函数（transform_data、transform_modify_order_data、map_order_type、map_variety）
- 资产/配置说明：`binance/mapping/transform_data.py` 以 `from broker._shared.transform_data import (...)` 原样转导 `_shared/transform_data.py` 4 个函数（注释草稿见 `_shared/transform_data.py` 对应条目），本文件无自建函数定义。

### crates/seams/edge/assets/openalgo/brokers/binance/streaming/binance_adapter.py :: BinanceWebSocketAdapter
- 归类：转换
- 原生锚点：上游 `websocket_proxy` 适配器导出命名约定与 `make_ws_adapter` 工厂契约
- 资产/配置说明：`binance/streaming/binance_adapter.py` 导入本券商 `BrokerData` 与 `fetch_quote`，调用 `make_ws_adapter('binance', fetch_quote, lambda s, e: BrokerData().get_depth(s, e))` 赋值给 `BinanceWebSocketAdapter`（类实现草稿见 `_shared/http_feed.py :: make_ws_adapter`），本文件无自建类体或函数体。

### crates/seams/edge/assets/openalgo/brokers/bybit/__init__.py :: 包初始化与命名空间（无导出函数）
- 归类：继承
- 原生锚点：OpenAlgo `broker.bybit` 原生包初始化模块（0 字节空文件）
- 资产/配置说明：纯上游继承：bybit/__init__.py 为 0 字节空文件（SHA256 与上游空 `__init__.py` 一致），仅声明 `broker.bybit` 包命名空间供原生插件加载器导入，不加注释。

### crates/seams/edge/assets/openalgo/brokers/bybit/{api,database,mapping,streaming}/__init__.py :: 上游原生空包子包初始化组（api/__init__.py、database/__init__.py、mapping/__init__.py、streaming/__init__.py）
- 归类：继承
- 原生锚点：OpenAlgo `broker.bybit` 原生各子包标准目录布局
- 资产/配置说明：纯上游继承：bybit/api/__init__.py、bybit/database/__init__.py、bybit/mapping/__init__.py、bybit/streaming/__init__.py 均为 0 字节空文件（SHA256 与上游空 `__init__.py` 一致），承接原生券商包结构，不加注释。

### crates/seams/edge/assets/openalgo/brokers/bybit/api/auth_api.py :: authenticate_broker
- 归类：定制
- 原生锚点：上游 `utils/plugin_loader.py` 按名加载 `authenticate_broker` 并期望 `(auth_token, error_message)` 二元组契约
- 注释草稿：
  ```python
  # 以Bybit `/v5/market/time` 返回 `retCode == 0` 且存在 `timeNano` 或 `timeSecond`作为Bybit V5 linear USDT 永续公共行情只读源的无凭据登录握手检查，握手成功返回 `('public-no-auth', None)`。
  # 握手返回非 0 retCode 或缺少时间戳或 HTTP 异常时返回 `(None, 错误说明)`，不伪造有效 token；该源只读，下单由 `order_api` 拒绝。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/data.py :: fetch_oi_map
- 归类：定制
- 原生锚点：Bybit `/v5/market/open-interest` 历史持仓量到 `{t_sec: oi}` 字典的转换
- 注释草稿：
  ```python
  # 按 `OI_PERIODS` 映射周期（不支持的周期返回空 dict），以 `native_perp_symbol` 还原合约名，用 `end_cursor` 向过去分页拉取 Bybit linear OI。
  # 只收窗口内非空 openInterest 并转秒时间戳；`retCode != 0`、游标不前进或超 10000 页上限时抛异常，不伪造缺失点位。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/data.py :: fetch_bars
- 归类：定制
- 原生锚点：Bybit `/v5/market/kline` 历史 K 线到 OpenAlgo `COLUMNS` DataFrame 契约
- 注释草稿：
  ```python
  # 按 `TIMEFRAME_MAP` 映射周期，用 `end_cursor` 向过去翻页拉取 linear K 线（每页 1000 根）。
  # 只收窗口内且 `t + bar_ms <= now_ms` 已走完的 K 线（按整根完成时间过滤），`oi` 暂置 None；`retCode != 0`、游标不前进或超页数上限抛 RuntimeError/ValueError。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/data.py :: fetch_quote
- 归类：定制
- 原生锚点：Bybit `/v5/market/tickers`（category=linear）到 `QUOTE_KEYS` 快照契约
- 注释草稿：
  ```python
  # 拉取 Bybit linear 24h ticker 并用 `make_quote` 组装快照，`prevPrice24h` 作为开盘价与昨收参考，携带 `bid1Price`/`ask1Price`。
  # ticker 自带 `openInterest` 非空时写入 `oi`，缺该字段保留 None 而不补零；`retCode != 0` 或无返回行抛 ValueError。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/data.py :: BrokerData.get_history
- 归类：定制
- 原生锚点：上游 `services/history_service.py` 调用 `BrokerData().get_history(symbol, exchange, interval, start_date, end_date)` 与 `/api/v1/history` 契约
- 注释草稿：
  ```python
  # 加密源历史主入口（同类 `BrokerData.__init__` 仅初始化 `auth_token` 与 `timeframe_map`，`BrokerData.timeframe_map` 为模块周期表属性，不另列注释）：经 `cached_history('bybit_linear', ...)` 走本地缓存与磁盘闸取 `Bybit V5 linear USDT 永续 K 线`，无数据抛 ValueError。
  # 再用 Bybit `/v5/market/open-interest`（category=linear，单页 200 条向过去翻页） 拉同源 OI 序列，按 `OI_PERIODS` 与 `OI_PERIOD_SEC`（容差取对应 OI 周期秒数） 的周期容差 `merge_oi` 对齐合并并以 `persist_oi` 落盘（过磁盘空间闸）。
  # 缺真实 OI 时该根 `oi` 保持 None 不补零；OI 拉取接口本身报错如实抛出，由上层反映真实故障而非静默返回假持仓量。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/data.py :: BrokerData.get_quotes
- 归类：定制
- 原生锚点：上游 `BrokerData.get_quotes(symbol, exchange)` 实时单合约行情接口
- 注释草稿：
  ```python
  # 直接调用本模块 `fetch_quote` 返回标准 `QUOTE_KEYS` 行情快照，盘口与持仓量均来自该源公共接口（含上游已声明的同源回退）。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/data.py :: BrokerData.get_multiquotes
- 归类：定制
- 原生锚点：上游 `BrokerData.get_multiquotes(symbols)` 批量行情接口
- 注释草稿：
  ```python
  # 委托 `multiquotes(fetch_quote, symbols)` 逐项拉取报价，单合约失败以 `error` 字段返回而不中断整批。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/data.py :: BrokerData.get_depth
- 归类：定制
- 原生锚点：上游 `BrokerData.get_depth(symbol, exchange)` 五档深度接口
- 注释草稿：
  ```python
  # 先取 `fetch_quote` 快照，再请求 Bybit `/v5/market/orderbook`（limit/sz=5），解析为 `price/quantity` 列表交 `depth_from_quote` 组装。
  # 盘口为空时由 `depth_from_quote` 抛 ValueError 明确不支持，不返回伪造挂单深度。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/margin_api.py :: calculate_margin_api
- 归类：定制
- 原生锚点：上游 `api/margin_api.py` 的 `calculate_margin_api(positions, auth)` 保证金计算入口（公共行情源无保证金柜台）
- 注释草稿：
  ```python
  # 纯公共行情券商不支持柜台保证金计算，显式抛 `NotImplementedError` 表明能力边界，不返回伪造保证金数值。
  # 同类/同模块无其他方法；`api/funds.py` 为模块级转导文件，见下方资产/配置说明条目。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/database/master_contract_db.py :: master_contract_download
- 归类：定制
- 原生锚点：上游 `utils/auth_utils.py` 后台调度的 `master_contract_download()` 主合约下载入口（写入 `SymToken`）
- 注释草稿：
  ```python
  # 分页拉取 Bybit `/v5/market/instruments-info` 全部在交易 USDT 永续合约（最多 20 页游标），解析 `lotSizeFilter.qtyStep` 与 `priceFilter.tickSize`。
  # 通过 `contract_row`/`upsert_contracts` 写入 `brexchange=BYBIT` 合约（`prune_crypto=True` 修剪本家下市永续）；未取到任何有效合约时抛 RuntimeError 不覆盖原表。
  ```

### crates/seams/edge/assets/openalgo/brokers/bybit/api/funds.py :: get_margin_data
- 归类：转换
- 原生锚点：上游券商插件 `api/funds.py` 导出 `get_margin_data` 的模块契约
- 资产/配置说明：`bybit/api/funds.py` 仅 1 行：`from broker._shared.http_feed import get_margin_data`，转导共享层同名函数（其注释草稿见 `_shared/http_feed.py :: get_margin_data`），无本文件自建函数体，不重复贴注释。

### crates/seams/edge/assets/openalgo/brokers/bybit/api/order_api.py :: make_order_api
- 归类：转换
- 原生锚点：上游券商插件 `api/order_api.py` 导出下单/撤单/订单查询函数的模块契约
- 资产/配置说明：`bybit/api/order_api.py` 调用 `_shared.http_feed.make_order_api` 并以 `globals().update(...)` 导出 `place_order_api`、`cancel_order` 等 10 个接口函数（草稿见 `_shared/http_feed.py :: make_order_api`），均返回不支持柜台的 400 错误而不伪造订单。

### crates/seams/edge/assets/openalgo/brokers/bybit/mapping/order_data.py :: map_order_data
- 归类：转换
- 原生锚点：上游券商 `mapping/order_data.py` 十个标准导出函数（map_order_data、calculate_order_statistics 等）
- 资产/配置说明：`bybit/mapping/order_data.py` 以 `from broker._shared.order_data import (...)` 原样转导 `_shared/order_data.py` 全部 10 个函数（各自注释草稿见 `_shared/order_data.py` 对应条目），本文件无自建函数定义。

### crates/seams/edge/assets/openalgo/brokers/bybit/mapping/transform_data.py :: transform_data
- 归类：转换
- 原生锚点：上游券商 `mapping/transform_data.py` 标准导出函数（transform_data、transform_modify_order_data、map_order_type、map_variety）
- 资产/配置说明：`bybit/mapping/transform_data.py` 以 `from broker._shared.transform_data import (...)` 原样转导 `_shared/transform_data.py` 4 个函数（注释草稿见 `_shared/transform_data.py` 对应条目），本文件无自建函数定义。

### crates/seams/edge/assets/openalgo/brokers/bybit/streaming/bybit_adapter.py :: BybitWebSocketAdapter
- 归类：转换
- 原生锚点：上游 `websocket_proxy` 适配器导出命名约定与 `make_ws_adapter` 工厂契约
- 资产/配置说明：`bybit/streaming/bybit_adapter.py` 导入本券商 `BrokerData` 与 `fetch_quote`，调用 `make_ws_adapter('bybit', fetch_quote, lambda s, e: BrokerData().get_depth(s, e))` 赋值给 `BybitWebSocketAdapter`（类实现草稿见 `_shared/http_feed.py :: make_ws_adapter`），本文件无自建类体或函数体。

### crates/seams/edge/assets/openalgo/brokers/okx/__init__.py :: 包初始化与命名空间（无导出函数）
- 归类：继承
- 原生锚点：OpenAlgo `broker.okx` 原生包初始化模块（0 字节空文件）
- 资产/配置说明：纯上游继承：okx/__init__.py 为 0 字节空文件（SHA256 与上游空 `__init__.py` 一致），仅声明 `broker.okx` 包命名空间供原生插件加载器导入，不加注释。

### crates/seams/edge/assets/openalgo/brokers/okx/{api,database,mapping,streaming}/__init__.py :: 上游原生空包子包初始化组（api/__init__.py、database/__init__.py、mapping/__init__.py、streaming/__init__.py）
- 归类：继承
- 原生锚点：OpenAlgo `broker.okx` 原生各子包标准目录布局
- 资产/配置说明：纯上游继承：okx/api/__init__.py、okx/database/__init__.py、okx/mapping/__init__.py、okx/streaming/__init__.py 均为 0 字节空文件（SHA256 与上游空 `__init__.py` 一致），承接原生券商包结构，不加注释。

### crates/seams/edge/assets/openalgo/brokers/okx/api/auth_api.py :: authenticate_broker
- 归类：定制
- 原生锚点：上游 `utils/plugin_loader.py` 按名加载 `authenticate_broker` 并期望 `(auth_token, error_message)` 二元组契约
- 注释草稿：
  ```python
  # 以OKX `/api/v5/public/time` 返回 `code == '0'` 且 `data[0].ts` 非空作为OKX V5 USDT 本位 SWAP 永续公共行情只读源的无凭据登录握手检查，握手成功返回 `('public-no-auth', None)`。
  # 握手 code 非 `'0'` 或 `data` 为空缺时间戳或 HTTP 异常时返回 `(None, 错误说明)`，不伪造有效 token；该源只读，下单由 `order_api` 拒绝。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/data.py :: inst_id
- 归类：定制
- 原生锚点：OKX SWAP 原生合约 ID（`<base>-<quote>-SWAP`）解析
- 注释草稿：
  ```python
  # 把 OpenAlgo `BTCUSDFUT`、`BTCUSDT`、`BTC-USDT-SWAP` 等形态归一为 OKX `BTC-USDT-SWAP`（支持 USDT/USDC 计价后缀解析，输出 SWAP instId）。
  # 无法识别计价币时抛 ValueError，供 OKX 全部公共接口统一使用。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/data.py :: fetch_oi_map
- 归类：定制
- 原生锚点：OKX `/api/v5/rubik/stat/contracts/open-interest-history` 到 `{t_sec: oi}` 字典的转换
- 注释草稿：
  ```python
  # 经 `inst_id` 转换合约、按 `OI_PERIODS` 选周期，以 `after` 游标向过去拉取 OKX 原生持仓量历史（取每行 `row[2]` 持仓量字段）。
  # 仅收 `[start_ms, end_ms]` 内非空值并转秒键；OKX `code != '0'`、游标不前进或超页数上限抛异常，不补零不混源。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/data.py :: fetch_bars
- 归类：定制
- 原生锚点：OKX `/api/v5/market/history-candles` 到 OpenAlgo `COLUMNS` DataFrame 契约
- 注释草稿：
  ```python
  # 用 `inst_id` 与 `TIMEFRAME_MAP` 拉取 OKX 历史 K 线，以 `after` 游标反向翻页，只保留确认标志 `r[8] == '1'` 的已收盘 K 线（兼容 9 列以外响应）。
  # OKX `code != '0'`、游标不前进或超分页上限时抛异常；`oi` 初值置 None，缺数据不伪造 K 线。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/data.py :: fetch_quote
- 归类：定制
- 原生锚点：OKX `/api/v5/market/ticker` + `/api/v5/public/open-interest` 到 `QUOTE_KEYS` 快照契约
- 注释草稿：
  ```python
  # 读取 OKX 24h ticker（last/open24h/high24h/low24h/vol24h/bidPx/askPx）组装标准快照，并查 `/api/v5/public/open-interest` 的 `oiCcy` 填 `oi`。
  # OI 查询异常或缺字段时 `oi` 保留 None 不补零；ticker 本身 `code != '0'` 或无数据抛 ValueError。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/data.py :: BrokerData.get_history
- 归类：定制
- 原生锚点：上游 `services/history_service.py` 调用 `BrokerData().get_history(symbol, exchange, interval, start_date, end_date)` 与 `/api/v1/history` 契约
- 注释草稿：
  ```python
  # 加密源历史主入口（同类 `BrokerData.__init__` 仅初始化 `auth_token` 与 `timeframe_map`，`BrokerData.timeframe_map` 为模块周期表属性，不另列注释）：经 `cached_history('okx_swap', ...)` 走本地缓存与磁盘闸取 `OKX V5 USDT 本位 SWAP 永续 K 线`，无数据抛 ValueError。
  # 再用 OKX `/api/v5/rubik/stat/contracts/open-interest-history`（按 instId 与 period 反向分页） 拉同源 OI 序列，按 `OI_PERIODS` 与 `OI_PERIOD_SEC`（容差取对应 OI 周期秒数） 的周期容差 `merge_oi` 对齐合并并以 `persist_oi` 落盘（过磁盘空间闸）。
  # 缺真实 OI 时该根 `oi` 保持 None 不补零；OI 拉取接口本身报错如实抛出，由上层反映真实故障而非静默返回假持仓量。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/data.py :: BrokerData.get_quotes
- 归类：定制
- 原生锚点：上游 `BrokerData.get_quotes(symbol, exchange)` 实时单合约行情接口
- 注释草稿：
  ```python
  # 直接调用本模块 `fetch_quote` 返回标准 `QUOTE_KEYS` 行情快照，盘口与持仓量均来自该源公共接口（含上游已声明的同源回退）。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/data.py :: BrokerData.get_multiquotes
- 归类：定制
- 原生锚点：上游 `BrokerData.get_multiquotes(symbols)` 批量行情接口
- 注释草稿：
  ```python
  # 委托 `multiquotes(fetch_quote, symbols)` 逐项拉取报价，单合约失败以 `error` 字段返回而不中断整批。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/data.py :: BrokerData.get_depth
- 归类：定制
- 原生锚点：上游 `BrokerData.get_depth(symbol, exchange)` 五档深度接口
- 注释草稿：
  ```python
  # 先取 `fetch_quote` 快照，再请求 OKX `/api/v5/market/books`（limit/sz=5），解析为 `price/quantity` 列表交 `depth_from_quote` 组装。
  # 盘口为空时由 `depth_from_quote` 抛 ValueError 明确不支持，不返回伪造挂单深度。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/margin_api.py :: calculate_margin_api
- 归类：定制
- 原生锚点：上游 `api/margin_api.py` 的 `calculate_margin_api(positions, auth)` 保证金计算入口（公共行情源无保证金柜台）
- 注释草稿：
  ```python
  # 纯公共行情券商不支持柜台保证金计算，显式抛 `NotImplementedError` 表明能力边界，不返回伪造保证金数值。
  # 同类/同模块无其他方法；`api/funds.py` 为模块级转导文件，见下方资产/配置说明条目。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/database/master_contract_db.py :: master_contract_download
- 归类：定制
- 原生锚点：上游 `utils/auth_utils.py` 后台调度的 `master_contract_download()` 主合约下载入口（写入 `SymToken`）
- 注释草稿：
  ```python
  # 拉取 OKX SWAP instruments 中 USDT 计价结算且 `state=live` 的合约，计算 `lotsize = lotSz * ctVal`（缺 ctVal 时退回 lotSz）并带 tickSize。
  # 经 `contract_row`/`upsert_contracts` 以 `brexchange=OKX`、`prune_crypto=True` 落库；无有效合约时抛 RuntimeError 保留旧表。
  ```

### crates/seams/edge/assets/openalgo/brokers/okx/api/funds.py :: get_margin_data
- 归类：转换
- 原生锚点：上游券商插件 `api/funds.py` 导出 `get_margin_data` 的模块契约
- 资产/配置说明：`okx/api/funds.py` 仅 1 行：`from broker._shared.http_feed import get_margin_data`，转导共享层同名函数（其注释草稿见 `_shared/http_feed.py :: get_margin_data`），无本文件自建函数体，不重复贴注释。

### crates/seams/edge/assets/openalgo/brokers/okx/api/order_api.py :: make_order_api
- 归类：转换
- 原生锚点：上游券商插件 `api/order_api.py` 导出下单/撤单/订单查询函数的模块契约
- 资产/配置说明：`okx/api/order_api.py` 调用 `_shared.http_feed.make_order_api` 并以 `globals().update(...)` 导出 `place_order_api`、`cancel_order` 等 10 个接口函数（草稿见 `_shared/http_feed.py :: make_order_api`），均返回不支持柜台的 400 错误而不伪造订单。

### crates/seams/edge/assets/openalgo/brokers/okx/mapping/order_data.py :: map_order_data
- 归类：转换
- 原生锚点：上游券商 `mapping/order_data.py` 十个标准导出函数（map_order_data、calculate_order_statistics 等）
- 资产/配置说明：`okx/mapping/order_data.py` 以 `from broker._shared.order_data import (...)` 原样转导 `_shared/order_data.py` 全部 10 个函数（各自注释草稿见 `_shared/order_data.py` 对应条目），本文件无自建函数定义。

### crates/seams/edge/assets/openalgo/brokers/okx/mapping/transform_data.py :: transform_data
- 归类：转换
- 原生锚点：上游券商 `mapping/transform_data.py` 标准导出函数（transform_data、transform_modify_order_data、map_order_type、map_variety）
- 资产/配置说明：`okx/mapping/transform_data.py` 以 `from broker._shared.transform_data import (...)` 原样转导 `_shared/transform_data.py` 4 个函数（注释草稿见 `_shared/transform_data.py` 对应条目），本文件无自建函数定义。

### crates/seams/edge/assets/openalgo/brokers/okx/streaming/okx_adapter.py :: OkxWebSocketAdapter
- 归类：转换
- 原生锚点：上游 `websocket_proxy` 适配器导出命名约定与 `make_ws_adapter` 工厂契约
- 资产/配置说明：`okx/streaming/okx_adapter.py` 导入本券商 `BrokerData` 与 `fetch_quote`，调用 `make_ws_adapter('okx', fetch_quote, lambda s, e: BrokerData().get_depth(s, e))` 赋值给 `OkxWebSocketAdapter`（类实现草稿见 `_shared/http_feed.py :: make_ws_adapter`），本文件无自建类体或函数体。

## E 掘金 cngm 与天勤 cntqsdk

### crates/seams/edge/assets/openalgo/brokers/cngm/plugin.json :: 插件元数据配置
- 资产/配置说明
  cngm 掘金券商插件清单，声明 `Plugin Name`/`Version`、支持交易所 `SH`/`SZ`/`SHFE`/`DCE`/`CZCE`/`CFFEX`/`INE`/`GFEX` 与 `broker_type: IN_stock`，供 OpenAlgo 原生券商注册与前端卡片加载。

### crates/seams/edge/assets/openalgo/brokers/cngm/README.md :: 插件说明文档
- 资产/配置说明
  插件说明文档：登录免填 API Key 时自动读取本机 `gmterm-serv` 本地 token，API Secret 可选填 `account_id`（仅行情可留空，下单必填），历史与实时 `oi` 取掘金真实返回值、缺失为 `null` 不补 0。

### crates/seams/edge/assets/openalgo/brokers/cngm/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，使 `broker.cngm` 作为标准 Python 包被 OpenAlgo 原生券商加载器导入。

### crates/seams/edge/assets/openalgo/brokers/cngm/api/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，承载 `cngm.api` 子包模块命名空间，无额外导出符号。

### crates/seams/edge/assets/openalgo/brokers/cngm/database/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，承载 `cngm.database` 子包命名空间，供原生主合约下载入口按路径导入。

### crates/seams/edge/assets/openalgo/brokers/cngm/mapping/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，承载 `cngm.mapping` 子包命名空间。

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，承载 `cngm.streaming` 子包命名空间。

### crates/seams/edge/assets/openalgo/brokers/cngm/api/auth_api.py :: _credentials
- 归类：定制
- 原生锚点：broker/<name>/api/auth_api.py 凭据读取约定；database/broker_keys_db.py `get_broker_keys(broker_name)`
- 注释草稿：
  ```python
  # 按环境变量 BROKER_API_KEY/BROKER_API_SECRET、database.broker_keys_db 已存密钥的优先级解析 GM token 与 account_id。
  # 未配置 API Key 时回退 gm_session.local_token() 自动读取本机 gmterm-serv 本地 token；api_secret 为空或 market-only 时视为纯行情会话（account_id=None）。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/auth_api.py :: parse_auth_token
- 归类：定制
- 原生锚点：broker/<name>/api/data.py 与 order_api.py 的 `auth`/`auth_token` 会话字符串契约
- 注释草稿：
  ```python
  # 解析认证返回的 JSON 会话串（含 token 与 account_id）或裸 token 字符串，统一返回 (token, account_id)。
  # account_id 为空或 market-only 归一化为 None，裸 token 时复用 _credentials() 解析出的账户。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/auth_api.py :: authenticate_broker
- 归类：定制
- 原生锚点：broker/angel/api/auth_api.py `authenticate_broker(code=None, ...)`
- 注释草稿：
  ```python
  # 实现原生券商登录入口：取 _credentials() 的 token（缺省自动取本地 gmterm-serv token），调 get_instruments 校验 token 可用且返回非空合约元数据。
  # 配置 account_id 时额外调 get_cash 验证账户可访问，成功返回 JSON 会话串作为 auth_token；失败返回 (None, 错误信息)，不伪造登录成功。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/auth_api.py :: disconnect_broker
- 归类：定制
- 原生锚点：broker/<name>/api/auth_api.py `disconnect_broker(auth_token=None)`
- 注释草稿：
  ```python
  # 原生登出入口：gmterm-serv 会话由共享 _Bridge 按进程与 atexit 管理，登出不强杀共享终端连接，直接返回 True。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/contract_map.py :: to_gm_symbol
- 归类：定制
- 原生锚点：broker/<name>/api/contract_map.py 符号转换接缝；OpenAlgo 交易所代码 SH/SZ 与 SHFE 等期货交易所约定
- 注释草稿：
  ```python
  # 将 OpenAlgo (symbol, exchange) 转为掘金 symbol（SHSE.xxxxxx/SZSE.xxxxxx 或交易所.合约），兼容已带交易所前缀输入。
  # 主连支持 XXX0 形式，CZCE 合约月份截为三位尾数，CFFEX 保留大写品种码，其余期货品种转小写；非法交易所或合约格式抛 ValueError。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/contract_map.py :: from_gm_symbol
- 归类：定制
- 原生锚点：broker/<name>/database/master_contract_db.py 与 order_api.py 的 brsymbol/symbol 互转约定
- 注释草稿：
  ```python
  # 将掘金 symbol（如 SHSE.600000、shfe.rb2610）拆回 (本地合约代码, OpenAlgo 交易所代码)，SHSE/SZSE 映射为 SH/SZ。
  # 缺少 '.' 分隔符的非法输入抛 ValueError，保证主合约库与订单回报不写入错位交易所。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/contract_map.py :: clean_float
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py 行情与订单数值字段清洗约定
- 注释草稿：
  ```python
  # 将掘金返回数值安全转为有限 float，NaN、正负无穷或不可解析值统一返回 None。
  # 用于价格与均价字段，避免用 0 伪造缺失行情或成交均价。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/contract_map.py :: position_summary
- 归类：定制
- 原生锚点：掘金 gm.api `get_position` 返回结构（side=1 多 / side=2 空，available 与 available_today）
- 注释草稿：
  ```python
  # 汇总指定掘金合约的可平多仓与空仓数量（按 available 可用量累计，并统计 available_today 今仓可平量）。
  # side=1 计入多仓、side=2 计入空仓，供 resolve_order_spec 自动判定开平与平今平昨。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/contract_map.py :: resolve_order_spec
- 归类：定制
- 原生锚点：掘金 gm.api `order_volume(symbol, volume, side, order_type, position_effect, price, account)` 参数契约
- 注释草稿：
  ```python
  # 将 OpenAlgo 下单 data 解析为掘金 order_volume 参数：方向 BUY/SELL 映射 side=1/2，限价单 order_type=1 校验正价格、市价单 order_type=2。
  # 显式 offset 优先映射 OPEN/CLOSE/CLOSETODAY；未指定时非期货按开仓处理，期货结合持仓可平量决定平仓（SHFE/INE 今仓足够用 CLOSETODAY）否则开仓，杜绝无持仓误平。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_bridge.py :: _default
- 归类：定制
- 原生锚点：Python `json.dumps` `default` 序列化回调（子进程桥接私有协议）
- 注释草稿：
  ```python
  # 为 gm.api 返回值提供 JSON 序列化兜底：datetime/date 转 ISO 字符串、numpy 标量经 .item() 提取、带 __dict__ 的对象展开公开属性。
  # 保证 gm_bridge 子进程能把 C SDK 返回的结构体与日期字段无损编码回父进程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_bridge.py :: _send
- 归类：定制
- 原生锚点：子进程桥接 stdout 协议（写向复制出的原始 stdout 句柄 `_proto_out`）
- 注释草稿：
  ```python
  # 向父进程专属协议输出流写一行 UTF-8 JSON 响应并立即 flush，避开已被重定向到 devnull 的 fd 1。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_bridge.py :: _check_account
- 归类：定制
- 原生锚点：掘金 gm.api `get_cash(account_id=...)` 账户上下文前置约定
- 注释草稿：
  ```python
  # 在调用无参账户查询（get_orders 等）前，先用 account_id 调 get_cash 让掘金 SDK 绑定目标资金账号上下文；account_id 为空则不动作。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_bridge.py :: _dispatch
- 归类：定制
- 原生锚点：掘金官方 Python SDK `gm.api` 原生函数集（set_token、history、current、order_volume 等）
- 注释草稿：
  ```python
  # 将桥接请求 op 分发到 gm.api 原生接口：set_token 设置 serv_addr（默认 127.0.0.1:7001）与 token/账户；local_token 调 get_encrypted_token 并剥离 Bearer 前缀。
  # 查询与下单参数原样透传给对应 gm.api 函数，账户级无参查询先 _check_account；不支持的 op 抛 ValueError，不伪造返回。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_bridge.py :: main
- 归类：定制
- 原生锚点：独立子进程行分隔 JSON RPC 主循环（配合 gm_session._Bridge）
- 注释草稿：
  ```python
  # 隔离 gm SDK/C SDK 的全局与 DLL 状态于独立子进程：启动前注册 csdk DLL 目录并把标准 stdout/stderr 重定向到 devnull，防止原生库打印污染协议帧。
  # 逐行读取 stdin 请求并调用 _dispatch，捕获异常回传含 message 与 status code 的错误帧；收到 _exit 或 stdin EOF 时回包后 os._exit(0) 退出。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: GmSessionError.__init__
- 归类：定制
- 原生锚点：自定义运行时异常（承载 gm SDK status code 供连接错误识别）
- 注释草稿：
  ```python
  # 初始化带掘金状态码 code 的会话异常，供上层 _is_conn_error 识别 1001 等连接类错误以触发桥重建。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _serv_addr
- 归类：定制
- 原生锚点：环境变量 `GM_SERV_ADDR` 与本机掘金终端默认地址 `127.0.0.1:7001`
- 注释草稿：
  ```python
  # 读取并归一化掘金终端服务地址：去掉 tcp:// 前缀，未配置时回落 127.0.0.1:7001。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _is_conn_error
- 归类：定制
- 原生锚点：掘金终端连接错误特征（code=1001 与常见连接拒绝/管道断开报错文本）
- 注释草稿：
  ```python
  # 判定异常是否属于 gmterm-serv 连接中断或桥进程退出类错误（code 1001、connection refused、broken pipe 等），用于决定是否重启桥重试一次。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _check_serv_addr
- 归类：定制
- 原生锚点：本机 TCP 端口探测 `socket.create_connection` 与掘金 `gmterm-serv` 监听地址
- 注释草稿：
  ```python
  # 在拉起 SDK 调用前以 2 秒超时探测 gmterm-serv TCP 端口可达性；不可达直接抛 code=1001 的 GmSessionError，提示先启动并登录 goldminer3 终端。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _Bridge.__init__
- 归类：定制
- 原生锚点：常驻子进程会话容器（gmterm-serv 连接由子进程内 gm SDK 持有）
- 注释草稿：
  ```python
  # 初始化桥进程句柄、读取队列与当前绑定的 token/account_id/serv_addr 状态，配 RLock 串行化所有跨线程桥调用。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _Bridge._start
- 归类：定制
- 原生锚点：子进程拉起 `subprocess.Popen`（隐藏窗口 `CREATE_NO_WINDOW`）
- 注释草稿：
  ```python
  # 先 _stop 清理旧实例，再以隐藏窗口方式启动 gm_bridge.py 子进程（cwd 指向 OpenAlgo 根目录、stderr 置 DEVNULL、行缓冲文本管道），并启动守护读线程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _Bridge._read_loop
- 归类：定制
- 原生锚点：子进程 stdout 管道后台读取线程
- 注释草稿：
  ```python
  # 守护线程循环把桥子进程 stdout 每行放入队列，EOF 或读取异常时放入 None 哨兵唤醒阻塞的 _roundtrip，避免死等超时。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _Bridge._stop
- 归类：定制
- 原生锚点：子进程生命周期回收 `terminate`/`kill` 与管道关闭
- 注释草稿：
  ```python
  # 清空会话绑定状态并回收桥子进程：存活时先 terminate 等 2 秒、超时再 kill，最后关闭 stdin/stdout 管道，不留孤儿进程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _Bridge._roundtrip
- 归类：定制
- 原生锚点：行分隔 JSON 请求响应协议（一次写一行请求、队列读一行响应）
- 注释草稿：
  ```python
  # 向桥子进程发送单行 JSON 请求并按 timeout 等待响应；进程已退出或读到 EOF 抛 RuntimeError，超时抛 TimeoutError，ok=False 时还原为带 code 的 GmSessionError。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _Bridge.call
- 归类：定制
- 原生锚点：gmterm-serv 会话复用与断线重连契约（token/账户/地址绑定缓存）
- 注释草稿：
  ```python
  # 在 RLock 内执行死桥复用与重建：每次先 _check_serv_addr 确认 gmterm-serv 在线，桥进程不存在或退出时复用拉起；仅 token、account_id 或 serv_addr 变化时才重启子进程并 set_token。
  # 连接类错误（如 1001、管道断开）最多停桥重试一次后抛出，非连接类 GmSessionError 直接上抛，不盲目重试业务指令。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _Bridge.local_token
- 归类：定制
- 原生锚点：掘金终端本地加密 token 获取（`gm.get_encrypted_token()`）
- 注释草稿：
  ```python
  # 确认 gmterm-serv 可达后拉起或复用桥进程，请求 local_token 读取终端当前登录用户的本地 token；失败时停桥并返回 None，由上层给出明确提示。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: _Bridge.close
- 归类：定制
- 原生锚点：进程退出清理钩子（`atexit.register`）
- 注释草稿：
  ```python
  # 在锁保护下调用 _stop 终止桥子进程并释放管道，供 atexit 注册与显式关闭复用。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: local_token
- 归类：定制
- 原生锚点：cngm `auth_api._credentials` 自动获取本地 token 入口
- 注释草稿：
  ```python
  # 模块级便捷函数：委托全局单例 _bridge 读取本机 gmterm-serv 的本地 token，读取失败返回 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/gm_session.py :: call
- 归类：定制
- 原生锚点：cngm 行情、资金、合约与下单模块统一会话调用入口
- 注释草稿：
  ```python
  # 委托全局 _bridge 调用指定 gm 操作；token 未显式传入时回调 auth_api._credentials() 解析 token 与账户，缺失时抛 GmSessionError 而不发空 token 请求。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: _opt_float
- 归类：定制
- 原生锚点：broker/<name>/api/data.py 数值字段清洗约定
- 注释草稿：
  ```python
  # 将掘金返回数值安全转为有限 float；NaN、无穷或解析失败返回 None，避免缺失行情字段被写成 0。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: _bar_ts
- 归类：定制
- 原生锚点：掘金 K 线 `bob`/`eob` 时间字段解析
- 注释草稿：
  ```python
  # 将 datetime 或 ISO 时间字符串转为 Unix 秒级时间戳；无时区信息时按北京时间 UTC+8 解释。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: _bar_open_ts
- 归类：定制
- 原生锚点：OpenAlgo `BrokerData.get_history` 返回 `timestamp` 为 K 线开盘时间（秒）的契约
- 注释草稿：
  ```python
  # 计算 K 线开盘秒级时间戳：优先取掘金 `bob` 字段，缺 `bob` 时用 `eob` 减去对应周期秒数（1d 按 86400 秒），两者均缺返回 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: _quote_ts
- 归类：定制
- 原生锚点：OpenAlgo 实时行情 `timestamp` 毫秒时间戳约定
- 注释草稿：
  ```python
  # 将掘金 tick 的 `created_at` 解析为毫秒时间戳；字段缺失或解析异常返回 None，由上层决定是否使用本地当前时间。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: _quote_dict
- 归类：定制
- 原生锚点：broker/<name>/api/data.py `get_quotes` 返回字典契约（bid/ask/ohlc/volume/oi/ltp/prev_close）
- 注释草稿：
  ```python
  # 把掘金 current tick 映射为 OpenAlgo 标准行情快照字典：买卖一价取 quotes[0]，持仓量取 `cum_position` 真实值，累计成交量取 `cum_volume`。
  # 所有数值经 _opt_float 清洗，终端未返回 `cum_position` 时 `oi` 为 None，不补 0、不跨字段伪造持仓量。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: BrokerData.__init__
- 归类：定制
- 原生锚点：broker/angel/api/data.py `class BrokerData: def __init__(self, auth_token)`
- 注释草稿：
  ```python
  # 初始化掘金行情类：保存原始 auth_token，经 parse_auth_token 拆出 token 与 account_id，并暴露 `timeframe_map = INTERVAL_MAP` 供原生周期选择。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: BrokerData._call
- 归类：定制
- 原生锚点：cngm `gm_session.call(op, args, token=..., account_id=..., timeout=...)` 会话封装
- 注释草稿：
  ```python
  # 以当前会话 token 与 account_id 调 gm_session.call 执行指定掘金操作，默认行情超时 60 秒，异常不吞掉而直接上抛。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: BrokerData._tick
- 归类：定制
- 原生锚点：掘金 gm.api `current(symbols=...)` 快照接口
- 注释草稿：
  ```python
  # 把本地代码转为掘金合约后调 current 获取快照并返回首条；终端返回空列表时抛 RuntimeError，由调用方如实感知行情缺失。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: BrokerData.get_history
- 归类：定制
- 原生锚点：broker/angel/api/data.py `BrokerData.get_history(self, symbol, exchange, interval, start_date, end_date)`
- 注释草稿：
  ```python
  # 实现原生历史 K 线接口：校验 interval 在 INTERVAL_MAP 内，日期范围按北京时间转秒级边界，调用 gm history（adjust=0 不复权、df=False）。
  # 过滤非正开盘价或越界时间戳的 K 线；`oi` 直接取掘金真实持仓字段 `position`（无值保持 None），volume 用可空 Int64，空结果返回带标准列的空 DataFrame。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: BrokerData.get_quotes
- 归类：定制
- 原生锚点：broker/angel/api/data.py `BrokerData.get_quotes(self, symbol, exchange)`
- 注释草稿：
  ```python
  # 获取单合约实时行情：经 _tick 拉取掘金 current 快照并用 _quote_dict 映射，oi 取真实 cum_position，无数据时抛错。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: BrokerData.get_multiquotes
- 归类：定制
- 原生锚点：broker/<name>/api/data.py `BrokerData.get_multiquotes(self, symbols)` 批量行情契约
- 注释草稿：
  ```python
  # 先以逗号拼接的掘金合约列表批量请求 current 并按 symbol 索引；批量失败或缺某项时回退单合约 _tick 拉取。
  # 每个标的独立产出 `data` 或 `error` 项，单标的失败不影响其余标的返回，不伪造空行情。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/data.py :: BrokerData.get_depth
- 归类：定制
- 原生锚点：broker/<name>/api/data.py `BrokerData.get_depth(self, symbol, exchange)` 五档盘口契约
- 注释草稿：
  ```python
  # 拉取单合约 current tick 并组装五档 bids/asks（不足五档补 None 价位/数量占位项）及买卖总量合计（无有效价位时合计为 None）。
  # 同时透出 _quote_dict 的 ltp、ohlc、volume 与真实 oi，保证深度订阅帧字段完整且不编造盘口。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/funds.py :: _num
- 归类：定制
- 原生锚点：broker/<name>/api/funds.py 资金数值解析约定
- 注释草稿：
  ```python
  # 把资金与持仓字段安全转为有限 float，NaN、无穷或非法值返回 None，用于判断字段是否真实存在。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/funds.py :: _fmt
- 归类：定制
- 原生锚点：OpenAlgo 资金接口返回两位小数字符串字段格式（`availablecash` 等）
- 注释草稿：
  ```python
  # 将有限浮点格式化为两位小数字符串；None 原样返回 None，不把缺失字段格式化为 "0.00"。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/funds.py :: _sum_field
- 归类：定制
- 原生锚点：掘金 `get_position` 持仓列表字段汇总
- 注释草稿：
  ```python
  # 对持仓字典列表中指定数值字段求和，仅累加可解析为有限数的项；没有任何有效值时返回 None，交由上层保留缺失语义。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/funds.py :: get_margin_data
- 归类：定制
- 原生锚点：broker/angel/api/funds.py `get_margin_data(auth_token)` 资金返回键（availablecash/collateral/m2munrealized/m2mrealized/utiliseddebits）
- 注释草稿：
  ```python
  # 解析会话 token 与 account_id，缺 token 或未配置资金账号（纯行情会话）直接抛 RuntimeError，不返回伪资金数据。
  # 调 gm get_cash 取可用资金（缺失回退 balance/nav）与保证金（used_bail/margin/frozen），浮盈/实盈缺项时用 get_position 汇总；现金响应为空或缺关键字段均抛错。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/margin_api.py :: calculate_margin_api
- 归类：定制
- 原生锚点：broker/angel/api/margin_api.py `calculate_margin_api(positions, auth)`
- 注释草稿：
  ```python
  # 掘金 SDK 未提供原生组合保证金试算接口，按原生 NotImplementedError 语义明确声明不支持，不自行估算或伪造保证金。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _err
- 归类：定制
- 原生锚点：OpenAlgo `place_order_api` 返回三元组 `(response, body, orderid)` 契约
- 注释草稿：
  ```python
  # 构造下单失败三元组：带 status 属性的命名空间响应、error 消息字典与 None orderid，供原生下单路由解析 HTTP 状态与错误文案。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _err_pair
- 归类：定制
- 原生锚点：OpenAlgo `cancel_order`/`modify_order` 返回二元组 `(body, status_code)` 契约
- 注释草稿：
  ```python
  # 构造 `(error_body, status_code)` 二元组，用于撤单、改单与全平接口向原生路由返回明确失败状态。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _session_call
- 归类：定制
- 原生锚点：cngm `gm_session.call` 会话调用约定
- 注释草稿：
  ```python
  # 解析 auth 中的 GM token（缺失抛 RuntimeError），透传参数与 30 秒超时调用 gm_session.call，统一供订单与持仓查询复用。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _place
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `place_order_api` 内部下单流程与掘金 `order_volume` 接口
- 注释草稿：
  ```python
  # 校验 token 与 account_id（未配置 account_id 返回 400，拒绝向空账户发单），期货未显式给 offset 时先拉 get_position 供自动开平判断。
  # 调掘金 order_volume 并检查返回 cl_ord_id 与 status=8 拒单项；成功后把 cl_ord_id 与 account_id 记入 _ORDER_ACCOUNT 便于后续撤单定位账户，失败原样回传错误。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: place_order_api
- 归类：定制
- 原生锚点：broker/angel/api/order_api.py `place_order_api(data, auth)`
- 注释草稿：
  ```python
  # 原生下单入口：直接委托 _place(data or {}, auth)，返回 OpenAlgo 标准 (response, body, orderid) 三元组。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: place_smartorder_api
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `place_smartorder_api(data, auth)`（智能单接口在插件中同普通限价/市价链）
- 注释草稿：
  ```python
  # 智能下单入口：复用 _place 按显式价格/市价参数走掘金原生 order_volume，不自建额外智能单状态机。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _resolve_account
- 归类：定制
- 原生锚点：掘金 `order_cancel` 要求 `(cl_ord_id, account_id)` 双键定位契约
- 注释草稿：
  ```python
  # 为撤单定位资金账号：优先取当前会话 account_id，其次查 _ORDER_ACCOUNT 缓存，最后遍历 get_orders 匹配 cl_ord_id 取回 account_id；均失败返回 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: cancel_order
- 归类：定制
- 原生锚点：broker/angel/api/order_api.py `cancel_order(orderid, auth)` 与掘金 `order_cancel(orders=[...])`
- 注释草稿：
  ```python
  # 先经 _resolve_account 解析订单所属资金账号（解析不到返回 400 提示配置 GM Account ID），再以 cl_ord_id + account_id 调掘金 order_cancel。
  # 成功返回 (success, 200)，异常返回 (error, 502)，不把未确认的撤单当作成功。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: modify_order
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `modify_order(data, auth)`（掘金 SDK 无原地改单 API）
- 注释草稿：
  ```python
  # 掘金 SDK 不提供原地改单接口，明确返回 400 说明需先撤原单再显式下新单，不静默执行可能改变数量的自动重下。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: cancel_all_orders_api
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `cancel_all_orders_api(order_data, auth_token)` 返回 `(cancelled, failed)`
- 注释草稿：
  ```python
  # 若未指定订单列表则先拉 get_unfinished_orders 取全部未完成委托的 cl_ord_id，逐个调用 cancel_order。
  # 按撤单结果分别累积到 cancelled 与带失败原因的 failed 列表返回，如实汇报部分失败。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _close_price
- 归类：定制
- 原生锚点：平仓保护限价取价（卖出取买一 bid_p、买入取卖一 ask_p，回退最新价 price）
- 注释草稿：
  ```python
  # 从掘金 tick 计算全平保护价格：SELL 优先买一价、BUY 优先卖一价，无有效一档价时回退最新成交价，均无正值返回 None 触发市价单。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: close_all_positions
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `close_all_positions(api_key, auth_token)` 与掘金平仓开平标志契约
- 注释草稿：
  ```python
  # 拉取全部持仓并按方向反向拆平仓腿：SHFE/INE 先平今（CLOSETODAY）再平昨（CLOSE），其余期货平昨、非期货不带 offset。
  # 每条腿优先用对手一档价下限价保护单（无报价用市价），经 place_order_api 发送；汇总成功腿数与失败明细，全部失败均为 504 时回 504 否则 502。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _status_str
- 归类：定制
- 原生锚点：OpenAlgo 订单状态字符串约定（complete/cancelled/rejected/open/unknown）与掘金 status 枚举映射
- 注释草稿：
  ```python
  # 把掘金数值订单状态映射为 OpenAlgo 标准状态：3->complete、5/12->cancelled、8->rejected、1/2/4/6/7/9/10/11/13/14->open，其余->unknown。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _ts
- 归类：定制
- 原生锚点：OpenAlgo 订单/成交通知 `timestamp` 秒级整数约定
- 注释草稿：
  ```python
  # 将 datetime 或 ISO 时间字符串转为秒级整数时间戳，解析失败返回 0 供展示层处理。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: _check_orders_access
- 归类：定制
- 原生锚点：掘金账户上下文绑定（`get_cash` 验证账户会话可用）
- 注释草稿：
  ```python
  # 在查询委托与成交回报前调 get_cash 验证账户可访问并触发 SDK 绑定账户上下文，返回当前 account_id。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: get_order_book
- 归类：定制
- 原生锚点：broker/angel/api/order_api.py `get_order_book(auth)` 返回键（orderid/symbol/exchange/action/quantity/filledqty/pendingqty/status 等）
- 注释草稿：
  ```python
  # 调 _check_orders_access 后拉掘金 get_orders，逐条转换为 OpenAlgo 委托簿字典：成交均价取 filled_vwap，拒单原因取 ord_rej_reason_detail，pendingqty 为 max(0, qty-filled)。
  # 状态经 _status_str 归一，异常时返回 `{"status": "error", "message": ...}`。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: get_positions
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `get_positions(auth)` 持仓返回契约
- 注释草稿：
  ```python
  # 调掘金 get_position 过滤 volume<=0 记录，side=1 为正多仓、side=2 转为负空仓；均价取 vwap（缺省回退 vwap_open），保证金取 cost、合约乘数取 multiplier。
  # 成本或市值字段缺失时保留 None（仅在均价存在时回退均价×数量计算 net_value），失败返回 error 字典。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: get_trade_book
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `get_trade_book(auth)` 成交簿契约与掘金 `get_execution_reports`
- 注释草稿：
  ```python
  # 校验账户访问后调掘金 get_execution_reports，把每条成交回报映射为 trade_id（exec_id 缺省回退 sno/cl_ord_id）、成交价、数量与秒级时间戳列表。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/api/order_api.py :: get_holdings
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `get_holdings(auth)` 证券持仓契约
- 注释草稿：
  ```python
  # 复用 get_positions 结果，过滤出正数量（多头）持仓作为持仓列表返回；上游查询出错时原样透传错误响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/database/master_contract_db.py :: _fetch_online
- 归类：定制
- 原生锚点：掘金 `get_instruments(exchanges=..., skip_suspended=True, df=False)` 在线合约查询
- 注释草稿：
  ```python
  # 用 _credentials() 取 GM token（未配置抛 RuntimeError），经 gm_session.call 拉取沪深与六大期货交易所未停牌合约元数据。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/database/master_contract_db.py :: _positive_num
- 归类：定制
- 原生锚点：主合约字段（price_tick、multiplier、trade_n）正数校验约定
- 注释草稿：
  ```python
  # 解析浮点数并仅在大于 0 且非 NaN 时返回该值，否则返回 None，防止零乘数或零最小跳动价写入主合约表。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/database/master_contract_db.py :: _expiry_str
- 归类：定制
- 原生锚点：OpenAlgo 主合约库 `expiry` 格式（`DD-MMM-YY` 大写英文月份）
- 注释草稿：
  ```python
  # 将 datetime 或前 10 位 ISO 日期字符串格式化为 `DD-MMM-YY` 大写到期日；空值或非法日期返回空字符串。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/database/master_contract_db.py :: _board_lotsize
- 归类：定制
- 原生锚点：A 股板块默认每手股数（科创板 200 股、主板/其他 100 股）
- 注释草稿：
  ```python
  # 当掘金未给出 trade_n 时按板块名称判定默认最小交易单位：含 kcb/star/科创 的板块取 200，其余取 100。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/database/master_contract_db.py :: master_contract_download
- 归类：定制
- 原生锚点：broker/<name>/database/master_contract_db.py `master_contract_download()` 与 `broker._shared.contract_store` `contract_row`/`upsert_contracts`
- 注释草稿：
  ```python
  # 在线拉取掘金合约元数据，跳过已退市日期早于今日的合约，将 sec_type 1/2 映射 EQUITY、3 映射 INDEX、4/10 映射 FUT，其余类型忽略。
  # 期货 lotsize 取 trade_n、contract_value 取 multiplier 并填到期日；证券 lotsize 取 trade_n 或板块默认股数，经 contract_row/upsert_contracts 写入原生主合约表；无有效合约抛 RuntimeError。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/mapping/order_data.py :: calculate_order_statistics / calculate_portfolio_statistics / map_order_data / map_portfolio_data / map_position_data / map_trade_data / transform_holdings_data / transform_order_data / transform_positions_data / transform_tradebook_data
- 归类：转换
- 原生锚点：broker/angel/mapping/order_data.py 导出函数集；`broker._shared.order_data` 共享实现
- 注释草稿：
  ```python
  # 从 broker._shared.order_data 原样导入并转出 calculate_order_statistics、calculate_portfolio_statistics、map_order_data、map_portfolio_data、map_position_data、map_trade_data、transform_holdings_data、transform_order_data、transform_positions_data、transform_tradebook_data 十个标准映射函数，无额外券商分支逻辑。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/mapping/transform_data.py :: map_product_type
- 归类：定制
- 原生锚点：broker/<name>/mapping/transform_data.py `map_product_type(product)` 产品类型映射契约
- 注释草稿：
  ```python
  # 掘金订单与持仓在 order_api 中固定以 MIS/NRML 标识，本函数将产品类型字符串去空白转大写（空值默认 MIS）直接透传。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/mapping/transform_data.py :: reverse_map_product_type
- 归类：定制
- 原生锚点：broker/<name>/mapping/transform_data.py `reverse_map_product_type(product)` 产品类型反映射契约
- 注释草稿：
  ```python
  # 反向产品类型映射同样返回去空白大写值（默认 MIS），与掘金侧不区分额外产品代码的策略保持一致。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py :: CngmWebSocketAdapter.__init__
- 归类：定制
- 原生锚点：websocket_proxy/base_adapter.py `BaseBrokerWebSocketAdapter.__init__(self, use_shared_zmq=False, shared_publisher=None)`
- 注释草稿：
  ```python
  # 调用基类构造初始化 ZMQ 发布链，初始化订阅字典、锁、停止事件与轮询线程句柄，轮询间隔取环境变量 CN_GM_POLL_INTERVAL（默认 2 秒）。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py :: CngmWebSocketAdapter.initialize
- 归类：定制
- 原生锚点：websocket_proxy/base_adapter.py `initialize(self, broker_name, user_id, auth_data=None)`
- 注释草稿：
  ```python
  # 绑定券商名、用户 ID 与认证 token（优先 auth_data["auth_token"]，缺省经 get_auth_token 按 force 决定是否绕过缓存读取），返回成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py :: CngmWebSocketAdapter.connect
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `connect()` 契约
- 注释草稿：
  ```python
  # 确认有可用 auth_token（必要时重新从 auth_db 读取），无 token 返回 NO_AUTH_TOKEN 错误，否则启动后台轮询线程并返回成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py :: CngmWebSocketAdapter.disconnect
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `disconnect()` 与 `cleanup_zmq()`
- 注释草稿：
  ```python
  # 置位停止事件并 join 轮询线程（最多 5 秒，避免非当前线程自 join），清空订阅字典并调用基类 cleanup_zmq 释放发布通道。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py :: CngmWebSocketAdapter.subscribe
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `subscribe(self, symbol, exchange, mode=2, depth_level=5)`
- 注释草稿：
  ```python
  # 校验 mode 属于 1(LTP)/2(QUOTE)/3(DEPTH)，在锁内登记 (symbol, exchange, mode) -> depth_level 订阅项，并确保轮询线程已启动。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py :: CngmWebSocketAdapter.unsubscribe
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `unsubscribe(self, symbol, exchange, mode=2)`
- 注释草稿：
  ```python
  # 在锁内从订阅字典移除对应 (symbol, exchange, int(mode)) 项并返回成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py :: CngmWebSocketAdapter._start_thread
- 归类：定制
- 原生锚点：适配器内部守护轮询线程生命周期管理
- 注释草稿：
  ```python
  # 在锁内检查轮询线程不存在或已结束时，清除停止事件并启动名为 CngmPoll 的守护线程，避免重复起线程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cngm/streaming/cngm_adapter.py :: CngmWebSocketAdapter._poll_loop
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `publish_market_data(topic, data)` 发布帧契约（topic `<exchange>_<symbol>_<LTP|QUOTE|DEPTH>`）
- 注释草稿：
  ```python
  # 守护轮询循环：按订阅拉取最新 auth_token 并去重合约集合，经 BrokerData.get_quotes 取行情（mode 2/3 附真实 oi）、按需拉 get_depth 组五档买卖队列。
  # 组装标准帧并以 `<exchange>_<symbol>_<模式名>` 为 topic 调 publish_market_data 发布；单合约拉取异常只记警告并跳过本轮该合约，循环末尾按 _poll_interval 可中断等待。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/plugin.json :: 插件元数据配置
- 资产/配置说明
  cntqsdk 天勤券商插件清单：声明支持六大期货交易所（`SHFE`/`DCE`/`CZCE`/`CFFEX`/`GFEX`/`INE`）、`broker_type: IN_stock`，描述天勤实盘（TqAccount）或快期模拟（TqKq）柜台交易与行情能力。

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，使 `broker.cntqsdk` 可被 OpenAlgo 原生券商加载器导入。

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，承载 `cntqsdk.api` 子包模块命名空间，无额外导出符号。

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/database/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，承载 `cntqsdk.database` 子包命名空间。

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/mapping/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，承载 `cntqsdk.mapping` 子包命名空间。

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标识文件，承载 `cntqsdk.streaming` 子包命名空间。

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/auth_api.py :: _credentials
- 归类：定制
- 原生锚点：broker/<name>/api/auth_api.py 凭据读取约定；database/broker_keys_db.py `get_broker_keys("cntqsdk")`
- 注释草稿：
  ```python
  # 优先取环境变量 BROKER_API_KEY/BROKER_API_SECRET 作为天勤快期账号与密码，缺项时从 database.broker_keys_db 已保存的 cntqsdk 密钥补齐。
  # 返回 (账号, 密码) 二元组，二者为天勤 TqAuth 认证凭据，独立于券商资金账号密码（后者走 TQ_ACCOUNT_* 环境变量）。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/auth_api.py :: authenticate_broker
- 归类：定制
- 原生锚点：broker/angel/api/auth_api.py `authenticate_broker(code=None)`
- 注释草稿：
  ```python
  # 校验天勤账号与密码均已配置后调 tq_session.open_session(api_key, api_secret, timeout=20) 建立 TqSdk 会话，成功返回会话 token 字符串作为 auth_token。
  # 凭据缺失或建连异常返回 (None, 明确错误文案)，不伪造 token。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/auth_api.py :: disconnect_broker
- 归类：定制
- 原生锚点：broker/<name>/api/auth_api.py `disconnect_broker(auth_token=None)`
- 注释草稿：
  ```python
  # 若传入 auth_token 则调 tq_session.close_session 关闭对应 TqSdk api 实例并移出会话表，返回 True。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/contract_map.py :: position_summary
- 归类：定制
- 原生锚点：TqSdk `api.get_position` 返回 Position 对象（pos_long/pos_short/pos_long_today/pos_short_today）
- 注释草稿：
  ```python
  # 从 TqSdk 持仓对象提取多头总量、空头总量、多头今仓与空头今仓四个整数字段；pos 为 None 时全部返回 0，供自动开平判断使用。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/contract_map.py :: resolve_order_spec
- 归类：定制
- 原生锚点：TqSdk `api.insert_order(symbol, direction, offset, volume, limit_price)` 参数契约
- 注释草稿：
  ```python
  # 将 OpenAlgo 下单 data 解析为 TqSdk insert_order 参数：合约经 to_tq_symbol 转换，direction 校验 BUY/SELL、volume 校验正整数，LIMIT/SL 校验正价格否则报错。
  # 显式 offset（OPEN/CLOSE/CLOSETODAY）优先，否则按可平持仓决定平仓（SHFE/INE 今仓足够用 CLOSETODAY）或开仓；CFFEX 非限价单使用 TqSdk `limit_price="BEST"` 市价指令。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/contract_map.py :: clean_float
- 归类：定制
- 原生锚点：broker/<name>/api 数值清洗约定（TqSdk 未就绪字段常为 NaN）
- 注释草稿：
  ```python
  # 把 TqSdk 返回的数值字段转为有限 float；TqSdk 尚未收到行情时的默认 NaN 及无穷、非数值均返回 None，避免 NaN 外泄或补 0。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: _oi_float
- 归类：定制
- 原生锚点：TqSdk Quote/K线数值字段清洗（NaN 表示未就绪）
- 注释草稿：
  ```python
  # 将数值安全转为非 NaN、非无穷 float，其余（含 None、NaN、非法字符串）统一返回 None，供持仓量与行情字段缺值表达使用。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: _quote_ts_ms
- 归类：定制
- 原生锚点：TqSdk `quote.datetime`（纳秒整数或 ISO 字符串）时间字段契约
- 注释草稿：
  ```python
  # 把 TqSdk 行情时间戳解析为毫秒整数：数值型超过 10^15 视为纳秒整除 10^6，否则按秒乘 1000；字符串按 ISO 解析并无时区时按 UTC+8，非法或缺失返回 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: _quote_dict
- 归类：定制
- 原生锚点：broker/<name>/api/data.py `get_quotes` 标准返回字典契约（prev_close 回退 pre_settlement）
- 注释草稿：
  ```python
  # 将 TqSdk Quote 映射为 OpenAlgo 行情字典：bid/ask 取一档报价，昨收优先 pre_close、缺失回退 pre_settlement（期货夜盘/结算价口径），oi 取 open_interest。
  # 全部数值经 _oi_float 清洗，未就绪字段保持 None，不补 0、不伪造盘口。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: fetch_tq_quote
- 归类：定制
- 原生锚点：TqSdk `api.get_quote(symbol)` 订阅与 `wait_update` 驱动刷新机制；模块内闭包 `_fetch`
- 注释草稿：
  ```python
  # 先调 watch(symbol, exchange) 把合约加入会话级行情采样关注集，再 require_session 取得已认证会话并在会话锁内执行 _fetch。
  # _fetch 订阅 quote 后轮询 wait_update（最长 5 秒）直到 last_price 有效，超时仍未就绪则抛 TqTimeoutError，绝不返回全 None 假快照。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: BrokerData.__init__
- 归类：定制
- 原生锚点：broker/angel/api/data.py `class BrokerData: def __init__(self, auth_token)`
- 注释草稿：
  ```python
  # 保存天勤会话 auth_token 并绑定 `timeframe_map = INTERVAL_SECONDS`（来自 _shared.symbol_map，含 1m 到 2h 及 D/W 共 12 个周期），供原生前端周期选择器读取。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: BrokerData.get_history
- 归类：定制
- 原生锚点：broker/angel/api/data.py `BrokerData.get_history(self, symbol, exchange, interval, start_date, end_date)`；TqSdk 原生图表协议 `_send_pack(aid="set_chart")`；`broker._shared.delta_est`
- 注释草稿：
  ```python
  # 天勤历史 K 线实现：校验 interval 属于 INTERVAL_SECONDS，按北京时间换算时间范围，在会话锁内经 _fetch 与 _is_ready 翻页拉取 K 线并在超时或游标不前进时停止、退出前释放图表。
  # oi 取真实 close_oi（缺失保留 None）；delta 按桶起点查询 delta_est 独立 WAL 库的盘口价差估算桶并按 buy-sell 取值，无样本时 delta=None 且 delta_source=None，不补零也不伪造更早历史。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: BrokerData.get_quotes
- 归类：定制
- 原生锚点：broker/angel/api/data.py `BrokerData.get_quotes(self, symbol, exchange)`
- 注释草稿：
  ```python
  # 委托 fetch_tq_quote 返回单合约实时行情字典，内部自动登记 watch 采样并保证 last_price 就绪或抛超时错误。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: BrokerData.get_multiquotes
- 归类：定制
- 原生锚点：broker/<name>/api/data.py `BrokerData.get_multiquotes(self, symbols)`
- 注释草稿：
  ```python
  # 逐个调用 fetch_tq_quote 获取批量行情，成功项放 `data`、失败项放 `error` 消息，单合约失败不阻断其余合约且不伪造数据。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/data.py :: BrokerData.get_depth
- 归类：定制
- 原生锚点：broker/<name>/api/data.py `BrokerData.get_depth(self, symbol, exchange)`；TqSdk Quote `bid_price1..5`/`ask_volume1..5` 字段
- 注释草稿：
  ```python
  # 在会话锁内订阅 quote 并等待 bid_price1 就绪（最长 5 秒），从 TqSdk 展平字段 bid_price{i}/ask_price{i}（i=1..5）组装非空五档 bids/asks。
  # 买卖五档全空时抛 TqTimeoutError；买卖总量合计仅在存在非空数量时求和否则为 None，oi 与快照取真实 _quote_dict 值。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/funds.py :: get_margin_data
- 归类：定制
- 原生锚点：broker/angel/api/funds.py `get_margin_data(auth_token)`；TqSdk `api.get_account()` 字段（available/margin/collateral/float_profit/close_profit）
- 注释草稿：
  ```python
  # 通过 tq_session.get_session 获取活跃会话（缺失抛 RuntimeError 提示先登录），在会话锁内 _fetch 中 wait_update 刷新账户并读取原生账户字段。
  # available、collateral、float_profit、close_profit、margin 分别映射到 availablecash/collateral/m2munrealized/m2mrealized/utiliseddebits 并格式化为两位小数字符串（非法值 None），内嵌 _fmt 负责格式化。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/margin_api.py :: calculate_margin_api
- 归类：定制
- 原生锚点：broker/angel/api/margin_api.py `calculate_margin_api(positions, auth)`
- 注释草稿：
  ```python
  # 天勤插件不自行实现组合保证金试算，按原生接口约定抛 NotImplementedError，避免返回估算或伪造保证金结果。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: Session.__init__
- 归类：定制
- 原生锚点：TqSdk `TqApi` 会话包装（非线程安全对象需串行访问）
- 注释草稿：
  ```python
  # 封装单个 TqApi 实例、运行模式描述（TqAccount 实盘或 TqKq 模拟）、访问互斥 RLock、最近使用时间戳与采样守护线程启动标志。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: Session.call
- 归类：定制
- 原生锚点：会话级串行化调用契约（保护 TqSdk `wait_update` 状态推进）
- 注释草稿：
  ```python
  # 在会话 RLock 内执行传入的可调用对象 fn 并更新 last_used 时间，保证多线程查询、下单与采样不会并发驱动同一 TqApi 事件循环。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: _cred_fp
- 归类：定制
- 原生锚点：凭据指纹绑定（SHA-256 哈希，防止不同账号恢复同一会话 token）
- 注释草稿：
  ```python
  # 计算账号与密码以 NUL 分隔拼接串的 SHA-256 十六进制摘要作为凭据指纹，用于会话恢复时核对当前保存的密钥是否仍属同一账号，避免跨账号串用连接。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: watch
- 归类：定制
- 原生锚点：天勤盘口价差法 delta 采样关注表（60 秒 TTL 活跃窗口）
- 注释草稿：
  ```python
  # 记录 (symbol, 大写 exchange) 到共享关注表 _WATCHED 并刷新当前时间戳；合约或交易所为空字符串时不登记，供采样循环只在被关注期间累积估算。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: unwatch
- 归类：定制
- 原生锚点：采样关注表主动移除接口
- 注释草稿：
  ```python
  # 在锁内从 _WATCHED 中移除指定 (symbol, exchange) 项，停止后台价差采样对该合约的继续累积。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: active_token
- 归类：定制
- 原生锚点：多会话表 `_SESSIONS` 最近活跃选择
- 注释草稿：
  ```python
  # 在 _LOCK 下返回 _SESSIONS 中 last_used 最大的会话 token；当前无任何活跃会话时返回 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: _sample_loop
- 归类：定制
- 原生锚点：后台盘口采样循环与 `broker._shared.delta_est.record_tq_quotes` 估算累积入口；内嵌闭包 `_tick`
- 注释草稿：
  ```python
  # 会话专属守护采样循环：仅当 _SESSIONS[token] 仍为当前会话时运行，每轮通过 sess.call(_tick) 在会话锁内 wait_update 1 秒并清理超过 60 秒未刷新的过期关注项。
  # _tick 对剩余活跃关注合约 get_quote 提取 last_price、bid_price1、ask_price1、volume 与毫秒时间戳快照，再交给 delta_est.record_tq_quotes 按成交价相对买一卖一价差分类累积主动买卖量；异常记警告后休眠 2 秒重试，不中断守护线程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: _start_sampler
- 归类：定制
- 原生锚点：会话采样守护线程幂等启动
- 注释草稿：
  ```python
  # 若 sess.daemon_started 已为 True 则直接返回，否则置位标志并启动名为 `tq-sample-<token尾6位>` 的守护线程执行 _sample_loop，保证每个会话只跑一个采样器。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: import_tqsdk
- 归类：定制
- 原生锚点：TqSdk 延迟导入检查（`TqAccount`, `TqApi`, `TqAuth`, `TqKq`）
- 注释草稿：
  ```python
  # 返回模块加载时缓存的 TqSdk 四个核心类；若模块导入时 tqsdk 缺失或导入失败（_IMPORT_ERROR 非空），抛出携带原始原因的 RuntimeError。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: _resume
- 归类：定制
- 原生锚点：`database/auth_db.py` `Auth` 模型与 `decrypt_token` 持久 token 校验恢复机制
- 注释草稿：
  ```python
  # 当内存 _SESSIONS 未命中时，在 _RESUME_LOCK 双检锁下查询 database.auth_db 中 broker="cntqsdk" 且未撤销的记录，确认解密 token 与请求 auth_token 匹配。
  # 再用 _credentials() 取当前天勤账号密码并核对 _SESSION_CREDS 凭据指纹（不一致则拒绝恢复），匹配后以原 auth_token 调 _open_session_key 重建 TqApi 会话；失败记日志返回 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: get_session
- 归类：定制
- 原生锚点：会话查询入口（行情、下单、资金与适配器共用）
- 注释草稿：
  ```python
  # auth_token 为空时返回 None；否则在 _LOCK 下查内存会话缓存，未命中时调用 _resume 尝试从持久化授权恢复会话。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: require_session
- 归类：定制
- 原生锚点：受保护接口会话前置校验
- 注释草稿：
  ```python
  # 调用 get_session 取会话，为 None 时抛 ValueError 提示先登录天勤，确保行情与交易调用不在无会话状态下静默降级。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: open_session
- 归类：定制
- 原生锚点：TqSdk 会话创建入口（生成 UUID token）
- 注释草稿：
  ```python
  # 生成 `tqsdk-<uuid4hex>` 形式的新会话 token，委托 _open_session_key 建立底层 TqApi 并返回该 token。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: _open_session_key
- 归类：定制
- 原生锚点：TqSdk `TqApi(account=..., auth=TqAuth(username, password), disable_print=True)` 原生构造与 `TqAccount`/`TqKq` 账户模式
- 注释草稿：
  ```python
  # 按环境变量 TQ_BROKER_ID/TQ_ACCOUNT_ID/TQ_ACCOUNT_PASSWORD 是否三者齐全选择 TqAccount 实盘柜台或默认 TqKq 快期模拟账户，并以 TqAuth 天勤账号密码创建 TqApi（disable_print 关闭 SDK 标准输出打印）。
  # 在 timeout 截止时间内循环 wait_update（单次最长 0.5 秒）直到 get_account().balance 非 NaN，超时抛 TimeoutError 并关闭已创建的 api；成功后登记会话与凭据指纹、启动盘口采样线程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/tq_session.py :: close_session
- 归类：定制
- 原生锚点：TqSdk `TqApi.close()` 资源释放契约
- 注释草稿：
  ```python
  # 在 _LOCK 下从 _SESSIONS 与 _SESSION_CREDS 移除 token 对应记录，使采样循环自行退出；若会话存在则在该会话锁内调用 api.close() 释放连接。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: _err
- 归类：定制
- 原生锚点：OpenAlgo `place_order_api` 三元组返回契约 `(response, body, orderid)`
- 注释草稿：
  ```python
  # 构造下单失败三元组（带 status 的 SimpleNamespace 响应、error body 与 None orderid），用于无会话、拒单或超时场景。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: _err_pair
- 归类：定制
- 原生锚点：OpenAlgo 撤单/改单二元组返回契约 `(body, status_code)`
- 注释草稿：
  ```python
  # 返回 `({"status": "error", "message": ...}, status_code)` 二元组，供 cancel/modify/close_all 接口向原生路由反馈失败。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: _num
- 归类：定制
- 原生锚点：TqSdk 数值字段清洗（价格、均价、乘数等）
- 注释草稿：
  ```python
  # 把输入安全解析为有限 float，NaN、无穷或解析失败返回 None，保证 TqSdk 未就绪数值不被写成 0。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: _get_order
- 归类：定制
- 原生锚点：TqSdk `api.get_order(order_id=None)` 返回字典或集合的访问方式
- 注释草稿：
  ```python
  # 调用 api.get_order() 获取委托映射，兼容具有 .get 方法的字典结构与普通键索引结构按字符串 order_id 取出 Order 对象。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: _place
- 归类：定制
- 原生锚点：TqSdk `api.insert_order` 与 `api.wait_update` 委托状态推进契约（order.is_error/is_online/status）
- 注释草稿：
  ```python
  # 获取会话（缺失返回 503），在会话锁内先读持仓供 resolve_order_spec 自动判定开平，再调 api.insert_order(**spec) 下单。
  # 在 8 秒窗口内循环 wait_update（单次最长 0.3 秒）等待委托进入 is_error、is_online 或 FINISHED 状态：拒单返回 502 及 last_msg，超时未获确认返回 504 并明确提示先查委托簿再决定是否重试（retry_safe 语义），确认在线或完成后返回 200 与 order_id。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: place_order_api
- 归类：定制
- 原生锚点：broker/angel/api/order_api.py `place_order_api(data, auth)`
- 注释草稿：
  ```python
  # 原生下单入口，直接委托 _place(data or {}, auth) 走天勤 insert_order 确认链。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: place_smartorder_api
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `place_smartorder_api(data, auth)`
- 注释草稿：
  ```python
  # 智能下单入口，复用 _place 原生下单与确认链，不另建与 TqSdk 状态脱节的额外下单状态机。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: cancel_order
- 归类：定制
- 原生锚点：TqSdk `api.cancel_order(order_id)` 与 Order.status/volume_left 终态契约
- 注释草稿：
  ```python
  # 在会话锁内 _cancel 调 api.cancel_order(str(orderid)) 并循环 wait_update（最长 5 秒），轮询委托出现拒错（is_error 抛 RuntimeError）或进入 FINISHED/volume_left==0 终态。
  # 确认终态返回 (success, 200)，5 秒未确认返回 504 撤单确认超时，异常返回 (error, 502)，不把未确认的撤单冒充成功。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: modify_order
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `modify_order(data, auth)` 与 TqSdk 无原地改单时的先撤后下实现
- 注释草稿：
  ```python
  # 先在会话锁内 _fetch 读取原委托的合约、方向、原始数量与价格，与传入的非 None 修改字段合并生成新单参数。
  # 调 cancel_order 撤原单且确认成功后才用 _place 下新单并返回新 orderid；原单撤单失败或重下失败如实返回对应错误码与原因。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: cancel_all_orders_api
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `cancel_all_orders_api(order_data, auth_token)` 返回 `(cancelled, failed)`
- 注释草稿：
  ```python
  # 会话不存在时把全部目标订单标记为失败；未指定目标列表时通过 _alive 查询 status=="ALIVE" 的全部活动委托。
  # 逐单调用 cancel_order，将成功的订单信息加入 cancelled、失败的附 message 加入 failed 后返回。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: _leg_protect_price
- 归类：定制
- 原生锚点：TqSdk Quote 一档价与最新价保护限价选取
- 注释草稿：
  ```python
  # 获取平仓保护价：SELL 平多优先取买一价 bid_price1、BUY 平空优先取卖一价 ask_price1，缺失时回退最新价 last_price，均非正值返回 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: close_all_positions
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `close_all_positions`；TqSdk `api.get_position()`、`insert_order` 与 `volume_left` 成交确认契约
- 注释草稿：
  ```python
  # 在会话锁内 _legs 遍历持仓生成反向平仓腿：SHFE/INE 区分今仓（CLOSETODAY）与昨仓（CLOSE）分别平多/平空，附 _leg_protect_price 保护限价（无有效价用市价）。
  # 逐腿调用 place_order_api 下单，随后 _confirm 在 8 秒内循环 wait_update 等待所有已发委托达到 FINISHED 或 is_error；最终按 volume_left==0 确认全部成交并统计成功腿数，未成交、拒单或超时均计入失败，全超时回 504 否则 502。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: _status_str
- 归类：定制
- 原生锚点：OpenAlgo 订单状态字符串约定（rejected/complete/cancelled/open）与 TqSdk Order 状态映射
- 注释草稿：
  ```python
  # 将 TqSdk Order 状态映射为标准状态：is_error 为 rejected，status=="FINISHED" 且 volume_left==0 为 complete，FINISHED 且有剩余量为 cancelled，其余为 open。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: get_order_book
- 归类：定制
- 原生锚点：broker/angel/api/order_api.py `get_order_book(auth)`；TqSdk `api.get_order()` Order 字段
- 注释草稿：
  ```python
  # 在会话锁内 _fetch 调 wait_update(0.3s) 与 api.get_order()，把全部委托映射为原生委托簿字典：price_type=="ANY" 视为 MARKET（price=None），否则为 LIMIT，成交均价取 trade_price，成交/剩余量分别取 volume_orign-volume_left 与 volume_left。
  # 纳秒级 insert_date_time 整除 10^9 转为秒级 timestamp，查询异常返回 error 字典。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: get_positions
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `get_positions(auth)`；TqSdk Position 与 Quote.volume_multiple 字段
- 注释草稿：
  ```python
  # 在会话锁内 _fetch 读取 api.get_position()，按多空两侧拆分为 BUY/SELL 两行（quantity 对多头为正、空头为负），均价取 position_price_long/short、盈亏取 position_profit_long/short，跳过数量为 0 的方向。
  # lot_size 从对应合约 Quote 的 volume_multiple 取并缓存于本轮字典（缺失为 None），margin 取持仓保证金；session 不存在或异常均返回 error 字典。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: get_trade_book
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `get_trade_book(auth)`；TqSdk `api.get_trade()` 成交记录字段
- 注释草稿：
  ```python
  # 在会话锁内 _fetch 调 api.get_trade() 遍历成交对象，映射 orderid、trade_id、合约代码与交易所、方向、成交量、成交价及纳秒转秒的成交时间戳，返回标准 success/data 结构。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/api/order_api.py :: get_holdings
- 归类：定制
- 原生锚点：broker/<name>/api/order_api.py `get_holdings(auth)`（天勤为期货账户，证券持仓不适用）
- 注释草稿：
  ```python
  # 明确返回 error 提示本账户不支持证券 holdings 查询并引导改用 get_positions，不伪造空持仓成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/database/master_contract_db.py :: master_contract_download
- 归类：定制
- 原生锚点：broker/<name>/database/master_contract_db.py `master_contract_download()`；TqSdk `query_quotes`/`query_symbol_info`；`broker._shared.contract_store`
- 注释草稿：
  ```python
  # 校验天勤账号密码后用 open_session 临时建立会话，在 _query 中遍历六大期货交易所分别查 ins_class 为 FUTURE 与 CONT 的未到期合约，并调 query_symbol_info 获取合约乘数与最小跳动价；finally 中无论成败均 close_session 释放临时连接。
  # 将普通合约经 from_tq_symbol 拆为本地代码与交易所，主连 `KQ.m@交易所.品种` 转为 `品种0` 格式合约代码（is_main=True 直接作为展示代码）；跳过非目标交易所或非法项后写入 FUT 主合约行（lotsize 至少为 1，token 保存原始天勤代码），无有效合约抛 RuntimeError 后 upsert_contracts。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/mapping/order_data.py :: calculate_order_statistics / calculate_portfolio_statistics / map_order_data / map_portfolio_data / map_position_data / map_trade_data / transform_holdings_data / transform_order_data / transform_positions_data / transform_tradebook_data
- 归类：转换
- 原生锚点：broker/angel/mapping/order_data.py 导出函数集；`broker._shared.order_data` 共享实现
- 注释草稿：
  ```python
  # 从 broker._shared.order_data 导入并原样转出 calculate_order_statistics、calculate_portfolio_statistics、map_order_data、map_portfolio_data、map_position_data、map_trade_data、transform_holdings_data、transform_order_data、transform_positions_data、transform_tradebook_data 十个映射函数，无额外定制分支。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/mapping/transform_data.py :: map_product_type
- 归类：定制
- 原生锚点：broker/<name>/mapping/transform_data.py `map_product_type(product)`
- 注释草稿：
  ```python
  # 天勤期货订单/持仓在 order_api 中统一标记 MIS/NRML，此处把 product 去空白转大写返回，空值默认 MIS，保持与原生映射函数签名兼容。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/mapping/transform_data.py :: reverse_map_product_type
- 归类：定制
- 原生锚点：broker/<name>/mapping/transform_data.py `reverse_map_product_type(product)`
- 注释草稿：
  ```python
  # 反映射同样将 product 去空白转大写返回（默认 MIS），供下单参数规范化链路调用。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter.__init__
- 归类：定制
- 原生锚点：websocket_proxy/base_adapter.py `BaseBrokerWebSocketAdapter.__init__(self, use_shared_zmq=False, shared_publisher=None)`
- 注释草稿：
  ```python
  # 初始化基类 ZMQ 通道并创建订阅表、锁、停止事件与轮询线程句柄；轮询间隔取 CN_TQSDK_POLL_INTERVAL 环境变量（默认 2 秒）。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter.initialize
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `initialize(self, broker_name, user_id, auth_data=None)`
- 注释草稿：
  ```python
  # 保存券商名、用户 ID 并解析会话 token（优先 auth_data["auth_token"]，否则 get_auth_token 读取），返回基类标准成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter.connect
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `connect()`
- 注释草稿：
  ```python
  # 确认会话 token 有效（必要时绕过缓存从 auth_db 刷新），无 token 返回 NO_AUTH_TOKEN 错误，否则启动后台轮询线程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter.disconnect
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `disconnect()` 与 `cleanup_zmq()`
- 注释草稿：
  ```python
  # 触发停止事件并等待轮询线程退出（join 超时 5 秒且避免自 join），清空订阅表并释放 ZMQ 资源后返回成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter.subscribe
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `subscribe(self, symbol, exchange, mode=2, depth_level=5)`
- 注释草稿：
  ```python
  # 校验 mode 为 1/2/3 后在锁内记录 (symbol, exchange, mode) 订阅项并确保轮询线程运行，非法 mode 返回 INVALID_MODE 错误。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter.unsubscribe
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `unsubscribe(self, symbol, exchange, mode=2)`
- 注释草稿：
  ```python
  # 在锁内移除对应 (symbol, exchange, int(mode)) 订阅项并返回成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter._start_thread
- 归类：定制
- 原生锚点：后台轮询守护线程幂等启动
- 注释草稿：
  ```python
  # 在锁内当轮询线程为空或已退出时清除停止事件并启动名为 CntqsdkPoll 的守护线程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter._quote
- 归类：定制
- 原生锚点：适配器内部行情拉取钩子（委托 `BrokerData.get_quotes`）
- 注释草稿：
  ```python
  # 调用传入 BrokerData 实例的 get_quotes(symbol, exchange) 获取快照，作为轮询循环可覆写的取数接缝。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter._depth
- 归类：定制
- 原生锚点：适配器内部五档深度拉取钩子（委托 `BrokerData.get_depth`）
- 注释草稿：
  ```python
  # 调用传入 BrokerData 实例的 get_depth(symbol, exchange) 获取五档盘口数据，供 DEPTH 模式组帧使用。
  ```

### crates/seams/edge/assets/openalgo/brokers/cntqsdk/streaming/cntqsdk_adapter.py :: CntqsdkWebSocketAdapter._poll_loop
- 归类：定制
- 原生锚点：BaseBrokerWebSocketAdapter `publish_market_data(topic, data)`；`broker._shared.delta_est.record_tq_quotes` 盘口采样
- 注释草稿：
  ```python
  # 守护轮询循环：每轮刷新 auth_token，对去重后的订阅合约经 _quote 拉快照，并把本轮成功快照交给 delta_est.record_tq_quotes 同步累积盘口价差估算（异常仅记警告不影响推送）。
  # 有 mode=3 订阅时经 _depth 拉五档并组装 buy/sell 队列与总买卖量，mode 2/3 帧附真实 oi，最后以 `<exchange>_<symbol>_<模式名>` topic 调用 publish_market_data 发布，末尾按 _poll_interval 可中断等待。
  ```

## F 历史公共源 cnhistory 与 cnquotes

### crates/seams/edge/assets/openalgo/brokers/cnhistory/plugin.json :: 插件元数据配置
- 资产/配置说明
  `plugin.json` 声明 OpenAlgo 券商插件元数据：`Plugin Name` 为 `cnhistory`、`broker_type` 为 `IN_stock`、`leverage_config` 为 `false`，`supported_exchanges` 覆盖 `SH`/`SZ`/`BJ` 与 `SHFE`/`DCE`/`CZCE`/`CFFEX`/`GFEX`/`INE` 及 `CRYPTO`；供原生插件发现与行情类型判定读取。

### crates/seams/edge/assets/openalgo/brokers/cnquotes/plugin.json :: 插件元数据配置
- 资产/配置说明
  `plugin.json` 声明 OpenAlgo 券商插件元数据：`Plugin Name` 为 `cnquotes`、`broker_type` 为 `IN_stock`、`leverage_config` 为 `false`，`supported_exchanges` 覆盖 `SH`/`SZ`/`BJ` 与 `SHFE`/`DCE`/`CZCE`/`CFFEX`/`GFEX`/`INE`（不含 `CRYPTO`）；供原生插件发现与行情类型判定读取。

### crates/seams/edge/assets/openalgo/brokers/cnhistory/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnhistory` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnhistory.api` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnhistory/database/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnhistory.database` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnhistory.hist1m` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnhistory/mapping/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnhistory.mapping` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnhistory.streaming` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnquotes/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnquotes` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnquotes.api` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnquotes/database/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnquotes.database` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnquotes/mapping/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnquotes.mapping` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/__init__.py :: 包初始化与命名空间（无导出函数）
- 资产/配置说明
  空包标记文件，仅用于使 `cnquotes.streaming` 成为可按 `broker.*` 路径动态导入的标准 Python 包，无模块级导出或副作用。

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/auth_api.py :: authenticate_broker
- 归类：定制
- 原生锚点：blueprints/brlogin.py 对 `broker.<name>.api.auth_api.authenticate_broker(code)` 的二元组解包 `(auth_token, error_message)` 与 `database/auth_db.py` token 入库契约
- 注释草稿：
  ```python
  # 公共行情源无券商账户密钥：以 SH `000001` 指数真实快照可达且 `ltp>0` 作为握手探针，成功返回 `('public-no-auth', None)` 供原生会话签发 openalgo auth_token。
  # 探针无数据或抛异常时返回 `(None, 原因)`，不伪造有效凭证，由原生 `/auth` 与 `/api/v1/*` 的 apikey 校验链拒绝未登录调用。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/data.py :: _covers_window
- 归类：定制
- 原生锚点：services/history_service.py 对 `BrokerData.get_history` 返回 K 线完整性与请求窗口一致性的消费前提
- 注释草稿：
  ```python
  # 检查本地聚合前 1m/周期时间戳序列是否覆盖 `[start_s, end_s]`（允许起始对齐周期桶及相邻点间隔不超过 15 个周期）。
  # 空序列仅在窗口无效（`end_s < start_s`）时视为覆盖；存在超限空洞返回 False，触发外层回退上游补齐，避免把残缺区间当完整历史返回。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/data.py :: _normalize
- 归类：定制
- 原生锚点：services/history_service.py `df.to_dict`/`to_json` 序列化契约与上游列名 `COLUMNS`（含 `oi`）
- 注释草稿：
  ```python
  # 将 DataFrame 规整到 `COLUMNS + ['delta', 'delta_source']`：缺任一必需 K 线列则返回空表，绝不补零列冒充行情。
  # 统一 `timestamp` 为 int64 秒，`oi`/`delta`/`delta_source` 缺失值保持 `None`（object dtype），保证下游 JSON 序列化为 null 而非 0 或 NaN。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/data.py :: BrokerData
- 归类：定制
- 原生锚点：services/history_service.py、quotes_service.py、depth_service.py 按 `BrokerData(auth_token)` 实例化并调用 `get_history`/`get_quotes`/`get_multiquotes`/`get_depth`
- 注释草稿：
  ```python
  # OpenAlgo 原生行情数据类契约实现：持有 `auth_token` 与 `timeframe_map`（`TIMEFRAME_MAP`），为 `/api/v1/history`、`/api/v1/quotes`、`/api/v1/multiquotes`、`/api/v1/depth` 提供统一入口。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/data.py :: BrokerData.__init__
- 归类：定制
- 原生锚点：services/history_service.py 等原生服务优先按单参 `BrokerData(auth_token)` 构造（原生会按签名回退两参/三参）
- 注释草稿：
  ```python
  # 保存原生会话传入的 `auth_token` 并挂载模块级 `TIMEFRAME_MAP`，不自行解析或绕过原生 apikey 鉴权结果。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/data.py :: BrokerData.get_history
- 归类：定制
- 原生锚点：services/history_service.py `get_history` 调用 `data_handler.get_history(symbol, exchange, interval, start_date, end_date)`；`/api/v1/history` 路由
- 注释草稿：
  ```python
  # CRYPTO 分支归一原生永续符号（`native_perp_symbol`），校验周期支持范围后先 `backfill_1m_range` 补齐 1m 空洞再读本地 `get_local_crypto_bars`；本地仍无真实 K 线抛 `ValueError`，由原生服务转为错误响应而不返回假数据。
  # 国内期货归一 `normalize_fut_oa_symbol`；分钟/小时/日线优先查本地 SQLite 并用 `_covers_window` 校验覆盖，缺口与 `get_cached_history` 上游缓存结果按时间戳合并去重，合并后仍不覆盖窗口则抛 `ValueError`。
  # 不支持周期或日线以上非 `BUCKET_MS` 周期直接走 `get_cached_history` 并 `_normalize`，`oi` 缺失一律为 `None` 不补零。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/data.py :: BrokerData.get_quotes
- 归类：定制
- 原生锚点：services/quotes_service.py `get_quotes` 调用 `BrokerData.get_quotes(symbol, exchange)` 与 `/api/v1/quotes`
- 注释草稿：
  ```python
  # 经共享 `fetch_snapshots` 获取真实快照并按 `QUOTE_KEYS` 裁剪返回；无快照时抛 `ValueError` 交原生服务处理，不返回全零报价。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/data.py :: BrokerData.get_multiquotes
- 归类：定制
- 原生锚点：services/quotes_service.py 批量行情路径调用 `BrokerData.get_multiquotes(symbols)` 与 `/api/v1/multiquotes`
- 注释草稿：
  ```python
  # 一次批量 `fetch_snapshots` 拉取全部 `(symbol, exchange)`，逐项输出 `{'symbol', 'exchange', 'data': QUOTE_KEYS 子集}`，缺快照项以 `error` 字段如实标注，保持请求顺序。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/data.py :: BrokerData.get_depth
- 归类：定制
- 原生锚点：services/depth_service.py `get_depth` 调用 `BrokerData.get_depth(symbol, exchange)` 与 `/api/v1/depth`
- 注释草稿：
  ```python
  # 基于真实快照调用共享 `depth_from_quote(snap, bids, asks)` 组装五档深度；无快照时抛 `ValueError`，买卖盘为空时由 `depth_from_quote` 抛出市场不支持深度异常，不构造虚假档位。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/funds.py :: get_margin_data
- 归类：定制
- 原生锚点：services/funds_service.py 动态加载 `broker.<name>.api.funds.get_margin_data(auth_token)`（`/api/v1/funds`）
- 注释草稿：
  ```python
  # 纯再导出 `broker._shared.http_feed.get_margin_data`：公共行情源无真实资金账户，统一抛 `RuntimeError` 拒绝资金查询，不返回补零保证金字段。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/margin_api.py :: calculate_margin_api
- 归类：定制
- 原生锚点：services/margin_service.py 动态加载 `broker.<name>.api.margin_api.calculate_margin_api(positions, auth)`（`/api/v1/margin`）
- 注释草稿：
  ```python
  # 公共历史行情源无券商保证金计算链，显式抛 `NotImplementedError`，避免按固定比例估算出非真实券商保证金误导下单。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/api/order_api.py :: place_order_api / place_smartorder_api / cancel_order / modify_order / cancel_all_orders_api / close_all_positions / get_order_book / get_positions / get_trade_book / get_holdings
- 归类：定制
- 原生锚点：services/place_order_service.py、cancel_order_service.py、orderbook_service.py 等原生服务动态导入 `broker.<name>.api.order_api` 标准下单/查询函数集
- 注释草稿：
  ```python
  # 由共享 `broker._shared.http_feed.make_order_api` 生成并绑定模块级导出 `place_order_api`、`place_smartorder_api`、`cancel_order`、`modify_order`、`cancel_all_orders_api`、`close_all_positions`、`get_order_book`、`get_positions`、`get_trade_book`、`get_holdings`。
  # 公共行情源无柜台交易能力：下单/撤改单/平仓返回原生约定的 400 错误状态（下单三元组或 `(body, 400)` 二元组），查询簿返回 `status: error` 字典，`cancel_all_orders_api` 抛 `RuntimeError`，均不伪造交易结果或假委托。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/database/master_contract_db.py :: _fetch_sina_node
- 归类：定制
- 原生锚点：services/master_contract_status.py 与合约下载链触发 `master_contract_download` 时由内部抓取上游标的池
- 注释草稿：
  ```python
  # 分页并发抓取新浪行情中心指定节点（沪深 A 股 `hs_a`、ETF `etf_hq_fund`）列表，按 `sh`/`bj`/`sz` 前缀映射为 OpenAlgo `SH`/`BJ`/`SZ` 交易所。
  # 经原生 `utils.httpx_client.get_httpx_client` 发起请求，按 `(code, exchange)` 去重返回 `(code, exchange, name)`，缺代码或符号的行丢弃。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/database/master_contract_db.py :: _fetch_all_a_shares
- 归类：定制
- 原生锚点：`master_contract_download` 内部调用，构建主合约表权益类标的集合
- 注释草稿：
  ```python
  # 合并新浪沪深 A 股与场内 ETF 两个节点的抓取结果并按 `(code, exchange)` 去重，作为后续 `EQUITY` 主合约行输入。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/database/master_contract_db.py :: master_contract_download
- 归类：定制
- 原生锚点：database/master_contract_db.py 或原生合约下载调度器按 `broker.<name>.database.master_contract_db.master_contract_download()` 调用；原生主合约 SQLite `symtoken` 表契约
- 注释草稿：
  ```python
  # A 股列表为空时抛 `RuntimeError` 不写入空主合约表；否则用共享 `contract_row` 生成指数 `INDEX`、A 股/ETF `EQUITY`、期货主连 `XX0` 与期货具体月份合约 `FUT` 行（带真实乘数 `contract_value` 与到期日映射）。
  # 经共享 `upsert_contracts` 写入原生合约存储，随后尝试同步 CRYPTO 永续合约（`sync_crypto_perp_contracts`）；加密同步失败只记警告并保留已落库国内合约，返回累计写入条数。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/mapping/order_data.py :: calculate_order_statistics / calculate_portfolio_statistics / map_order_data / map_portfolio_data / map_position_data / map_trade_data / transform_holdings_data / transform_order_data / transform_positions_data / transform_tradebook_data
- 归类：转换
- 原生锚点：原生下单与报表服务经 `broker.<name>.mapping.order_data` 动态导入的十个标准映射函数契约
- 注释草稿：
  ```python
  # 原样再导出 `broker._shared.order_data` 的 `calculate_order_statistics`、`calculate_portfolio_statistics`、`map_order_data`、`map_portfolio_data`、`map_position_data`、`map_trade_data`、`transform_holdings_data`、`transform_order_data`、`transform_positions_data`、`transform_tradebook_data`。
  # 映射逻辑与券商无关，统一由共享模块单处实现，本文件仅承接原生 `mapping/order_data.py` 模块路径与导出符号名契约。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/mapping/transform_data.py :: map_order_type / map_variety / transform_data / transform_modify_order_data
- 归类：转换
- 原生锚点：原生下单/改单链与 `services/broker_keepalive_service.py` 动态加载 `broker.<name>.mapping.transform_data` 导出函数契约
- 注释草稿：
  ```python
  # 原样再导出 `broker._shared.transform_data` 的 `map_order_type`、`map_variety`、`transform_data`、`transform_modify_order_data` 四个标准转换函数，保持原生导入路径完整，不新增私有映射逻辑。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/store.py :: default_dir
- 归类：定制
- 原生锚点：OpenAlgo `DATABASE_URL` 与本地历史缓存目录约定（原生 `database/` 与 `data/` 目录解析）
- 注释草稿：
  ```python
  # 优先取环境变量 `OPENALGO_1M_DIR`；其次从 `sqlite:///...` 形式的 `DATABASE_URL` 父目录派生 `history_1m` 子目录；最后回退到种子 OpenAlgo 根目录下 `data/history_1m`。
  # 所有本地 1m/aggTrades SQLite 库统一锚定该目录，保证读写双方与隔离用户根下配置解析一致。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/store.py :: _migrate_legacy_crypto_exchange
- 归类：定制
- 原生锚点：`bars` 表 `PRIMARY KEY(symbol, exchange, ts)` 与 OpenAlgo 原生加密交易所标签 `CRYPTO` 对齐要求
- 注释草稿：
  ```python
  # 库内存在旧标签 `exchange='BINANCE'` 行时，将其合并迁移到统一标签 `CRYPTO` 后删除旧标签行。
  # 冲突合并时 OHLC/成交量非空值优先保留，`high` 取最大值、`low` 取最小值，`open_interest` 与 `taker_buy_volume` 用 `COALESCE` 防止非空旧值被 NULL 覆盖。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/store.py :: open_db
- 归类：定制
- 原生锚点：原生 SQLite WAL 使用惯例与 OpenAlgo `data/` 数据库落点契约
- 注释草稿：
  ```python
  # 打开 `{kind}_1m.db`：`readonly=True` 时文件不存在直接返回 `None` 并以只读 URI `mode=ro` 打开，供查询路径安全探测。
  # 可写模式自动建目录、启用 `PRAGMA journal_mode=WAL`、`synchronous=NORMAL` 与 `busy_timeout=30000`，创建 `bars`（含 OHLCV、`taker_buy_volume`、`open_interest`）、`meta`（键值游标）与 `agg_trades`（`(symbol, trade_id)` 主键的逐笔成交表）三张表，并对 crypto 库执行旧标签迁移。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/store.py :: insert_bars
- 归类：定制
- 原生锚点：原生历史 K 线 OHLCV+`oi` 消费契约（上游只产 `(symbol, exchange, ts, open, high, low, close, volume, taker_buy_volume, open_interest)` 十元组）
- 注释草稿：
  ```python
  # 批量 upsert 写入 `bars`：冲突 `(symbol, exchange, ts)` 时刷新 OHLC 与成交量，`taker_buy_volume` 用 `COALESCE(excluded, bars)` 防回退丢值。
  # `open_interest` 固定 `COALESCE(excluded.open_interest, bars.open_interest)`，使 K 线增量同步不抹掉已回填的真实持仓量，空值保留由后续同源 OI 流程补齐。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/store.py :: meta_get
- 归类：定制
- 原生锚点：`meta(key, value)` 表键值读取约定
- 注释草稿：
  ```python
  # 按主键 `key` 查询 `meta.value`，不存在时返回 `None`，供增量同步游标与月度完成标记读取。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/store.py :: meta_set
- 归类：定制
- 原生锚点：`meta(key, value)` 表键值写入约定
- 注释草稿：
  ```python
  # 在事务内以 `INSERT OR REPLACE` 将任意游标或标记字符串化后写入 `meta` 表。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: parse_ts_ms
- 归类：定制
- 原生锚点：原生 `/api/v1/history` 起止日期字符串/时间戳到毫秒时间轴转换契约
- 注释草稿：
  ```python
  # 兼容数字时间戳（秒或毫秒自适应）与 ISO/`YYYY-MM-DD HH:MM`/`YYYY-MM-DD` 字符串：无时区串按 UTC+8（北京时间）解释，带时区串转换到 UTC+8 后再取 epoch 毫秒。
  # `is_end=True` 时按输入精度把结束时间扩展到该分钟/天末尾前一毫秒，空值返回 `None`。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: aggregate
- 归类：定制
- 原生锚点：原生 K 线多周期聚合 OHLCV 规则（首 open、最大 high、最小 low、末 close、量累加）
- 注释草稿：
  ```python
  # 把 1m 行按目标 `interval` 桶宽（支持 2m～1d）聚合：国内品种默认加 `SH_OFFSET_MS`（8h）使日线按北京时间零点切桶，加密品种传 `day_offset_ms=0` 按 UTC 切桶。
  # `taker_buy_volume` 仅在分量非空时累加，`oi` 取桶内最近非空值；不支持周期或 `1m` 原样返回。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: _select_sql
- 归类：定制
- 原生锚点：`bars` 表只读查询列顺序（与 `query_bars` 行解包位置一一对应）
- 注释草稿：
  ```python
  # 拼接固定列 `SELECT` 语句：`limit` 非空时按 `ts DESC` 取最近 N 条，否则按 `ts ASC` 升序返回区间内全部行。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: query_bars
- 归类：定制
- 原生锚点：`BrokerData.get_history` 本地 K 线读取约定与 `store.open_db` 只读库结构
- 注释草稿：
  ```python
  # 以只读模式连接本地库（文件不存在直接返回空列表），`crypto` 库强制 `exchange='CRYPTO'`，`FUTURES` 通配交易所过滤；默认剔除尚未收盘的周期 K 线（`include_unclosed=False`）。
  # 先按放大后的 SQL limit 取最近原始 1m 行再 `_aggregate` 合成目标周期，保证聚合后截取最近 `limit` 根时 OHLCV 桶完整；SQLite 异常返回空列表而不伪造 K 线。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: get_local_1m_bars
- 归类：定制
- 原生锚点：`BrokerData.get_history` 与原生 history 服务 DataFrame 列契约（`timestamp` 秒级、`oi`、`delta`、`delta_source`）
- 注释草稿：
  ```python
  # 按顺序依次尝试 `crypto_1m.db` 与 `cn_futures_1m.db`，首个命中非空库即聚合返回标准列 DataFrame。
  # `timestamp` 转为秒；`oi` 缺数据保留 `None`；`delta = 2*taker_buy_volume - volume` 与 `delta_source='taker_buy_volume'` 仅在本地真实记录主动买量时给出，否则为 `None`，不补零不伪造主动买卖方向。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: _wm_bucket_start_ms
- 归类：定制
- 原生锚点：`get_local_crypto_bars` 周线/月线聚合的桶起点计算
- 注释草稿：
  ```python
  # 按 UTC 计算周线（本周周一）或月线（当月 1 日）零点对应的毫秒时间戳。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: get_local_crypto_bars
- 归类：定制
- 原生锚点：`BrokerData.get_history` CRYPTO 分支与原生 history 服务 K 线列契约
- 注释草稿：
  ```python
  # 读取 `crypto_1m.db`：标准分钟/小时/日线走 `query_bars` 聚合，`W`/`M` 由 1m 行按 `_wm_bucket_start_ms` 分桶聚合 OHLCV/oi/taker_buy_volume。
  # 返回 `timestamp`（秒）与 OHLCV，且仅在有真实 `taker_buy_volume` 时输出 `delta` 与 `delta_source`，`oi` 缺失保持 `None`；无数据返回带完整列名的空 DataFrame。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: query_agg_trades
- 归类：定制
- 原生锚点：种子合成链 `/api/v1/history` 扩展参数 `data_type='aggTrades'`（`scripts/openalgo-payload.mjs` 注入 `history_service.get_history` 分支）的数据消费契约
- 注释草稿：
  ```python
  # 只读查询 `crypto_1m.db` 的 `agg_trades` 表：按 `symbol` 与时间区间 `[start_ms, end_ms]` 过滤并按 `trade_id` 升序排列，可选 `limit` 截断；库文件不存在或无记录返回带完整列的空 DataFrame。
  # 逐笔成交展开为 K 线兼容列（OHLC 均取成交价、`volume` 为成交量）并附 `trade_id`、`price`、`qty`、`is_buyer_maker` 与推导的 `side`（买方非 maker 为主动买 `buy`，否则 `sell`）；`oi` 显式置全 None object 列，不伪造持仓量。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/read.py :: get_agg_trades
- 归类：定制
- 原生锚点：`services/history_service.py` 经合成补丁在 `/api/v1/history` 收到 `data_type='aggTrades'` 时调用（`from broker.cnhistory.hist1m.read import get_agg_trades`）
- 注释草稿：
  ```python
  # 先调用 `archive_agg_trades_range(symbol, start_ms, end_ms, root)` 按磁盘安全闸把请求区间逐笔成交归档入本地 SQLite，再执行只读 `query_agg_trades` 返回真实逐笔数据。
  # 归档拉取异常直接向调用方抛出，由原生 history 服务错误处理链转为非 200 响应，不返回伪造成交记录。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _session
- 归类：定制
- 原生锚点：`requests.Session` 线程本地复用惯例
- 注释草稿：
  ```python
  # 为每个工作线程惰性创建独立 `requests.Session` 并保留系统代理环境配置（`trust_env=True`），避免跨线程共享连接状态。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _get
- 归类：定制
- 原生锚点：币安公共数据归档 HTTP 下载通用调用点
- 注释草稿：
  ```python
  # 带指数退避（1s/2s）最多重试 `retries` 次的 GET 包装；`404` 直接返回空/状态而不重试，其余失败返回 `None`，不抛未处理网络异常中断整批任务。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _s3_list
- 归类：定制
- 原生锚点：Binance 官方 S3 兼容桶 `data.binance.vision` ListObjectsV2 XML 接口
- 注释草稿：
  ```python
  # 按 `prefix`（可选 `delimiter`）分页拉取 S3 对象键列表，跟随 `IsTruncated`/`NextContinuationToken` 游标直到全部列完，返回 `(keys, prefixes)`；拉取失败抛 `RuntimeError` 不返回半截目录冒充全集。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: list_symbols
- 归类：定制
- 原生锚点：`download_crypto` 与 `run_phase1` 的加密永续品种枚举入口
- 注释草稿：
  ```python
  # 列出币安 U 本位月度 K 线归档目录前缀，以 `SYMBOL_RE`（`^[A-Z0-9]{2,30}USDT$`）过滤非法名，核心品种 `CORE` 按优先级排前，其余字母序排列。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: parse_month_zip
- 归类：定制
- 原生锚点：`store.insert_bars` 十元组行格式与币安月度/日度 1m K 线 CSV 列序（含主动买成交量第 9 列）
- 注释草稿：
  ```python
  # 解压 zip 内首个 CSV，跳过表头与非数字时间戳行，统一微秒/秒/毫秒时间戳到毫秒，输出 `(symbol, 'CRYPTO', ts, o, h, l, c, volume, taker_buy_volume, None)`；归档不含 OI 故 `oi` 置 None 待同源 OI 补齐。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: parse_sina_futures
- 归类：定制
- 原生锚点：`store.insert_bars` 十元组行格式与国内期货交易所映射 `FUT_EXCHANGE`
- 注释草稿：
  ```python
  # 解析新浪期货 JSONP 响应（正则提取括号内 JSON 数组），按本地 UTC+8 时间转毫秒，映射品种前缀到 `SHFE`/`DCE`/`CZCE`/`CFFEX`/`INE`/`GFEX` 等真实交易所，持仓量取真实字段 `p`，`taker_buy_volume` 为 None。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _load_tqsdk
- 归类：定制
- 原生锚点：上游 `tqsdk` SDK 原生接口（`TqApi`/`TqSim`/`TqAuth`）延迟导入
- 注释草稿：
  ```python
  # 惰性导入并返回 `tqsdk` 的 `TqApi`、`TqSim`、`TqAuth` 三元组，使未安装天勤依赖的环境仍可使用新浪兜底行情源。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _tq_main_candidates
- 归类：定制
- 原生锚点：天勤主连代码规范 `KQ.m@<交易所>.<品种>`（郑商所/中金所品种大写，其余小写）
- 注释草稿：
  ```python
  # 仅对 `XX0` 主连形式且品种在 `FUT_EXCHANGE` 中的代码生成天勤主连候选：按交易所惯例优先大小写，再附另一种大小写兜底；非法输入返回空列表。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _parse_tq_klines
- 归类：定制
- 原生锚点：天勤 `get_kline_serial` DataFrame 结构（纳秒 `datetime` 与 `close_oi` 列）与 `bars` 表结构
- 注释草稿：
  ```python
  # 把天勤 60s K 线 DataFrame 转为 `bars` 十元组：纳秒时间戳整除 1e6 到毫秒，`close_oi` 为真实数值时写入持仓量，NaN 或缺失时保留 `None`；按时间戳去重升序，跳过 OHLC 为 NaN 的行。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _fetch_sina_fut1m
- 归类：定制
- 原生锚点：新浪期货 `InnerFuturesNewService.getFewMinLine` 公开 1m 接口
- 注释草稿：
  ```python
  # 带期货 Referer/User-Agent 请求指定主连品种近端 1m 线，最多重试 2 次，全部失败返回空列表交由上层决定跳过或报错。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _env_value
- 归类：定制
- 原生锚点：OpenAlgo `.env` 配置约定（含 `app/.env` 与 `data/.env` 落点）及 `database.broker_keys_db.get_broker_keys`
- 注释草稿：
  ```python
  # 先查进程环境变量 `os.environ[key]`，再按候选路径依次查找 `.env` 文件解析 `KEY=VALUE`（兼容 `export ` 前缀与引号包裹），用于读取 `TQ_USERNAME`/`TQ_PASSWORD` 等凭据，找不到返回空串。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: fetch_futures_once
- 归类：定制
- 原生锚点：上游 `tqsdk` `TqApi.get_kline_serial` 契约、原生 `broker_keys_db.get_broker_keys('cntqsdk')` 凭据存储与 `store.insert_bars`
- 注释草稿：
  ```python
  # 国内期货一轮历史落库：优先用 `.env` 或原生 `get_broker_keys('cntqsdk')` 中的天勤账号密码以 `TqSim()` 模拟账户建 `TqApi` 拉主连真实 1m 与持仓量（`close_oi`）；凭据缺失或登录失败如实记日志并回退新浪源。
  # 将天勤与新浪数据按时间戳合并（新浪行缺 OI 且天勤同刻有真实 OI 时保留该 OI）后 `insert_bars` upsert 入库，结束时关闭天勤会话与 SQLite 连接，返回 `(成功品种数, 处理行数)`。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _month_bounds
- 归类：定制
- 原生锚点：`_done_month` 月度完整性校验的时间边界计算
- 注释草稿：
  ```python
  # 解析 `YYYY-MM` 字符串，返回该月 UTC 起止毫秒时间戳（结束为次月 1 日零点）与该月天数。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _done_month
- 归类：定制
- 原生锚点：`download_crypto` 断点续传跳过已完成月份逻辑与 `meta` 表游标记录
- 注释草稿：
  ```python
  # 先查 `meta` 中 `done:<sym>:<ym>` 完成标记；未标记时核查库内该月 K 线条数达到理论分钟数 95% 以上且首尾覆盖完整，满足则补写完成标记并视为已完成，否则重新下载。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _recent_daily_urls
- 归类：定制
- 原生锚点：币安 U 本位 `daily/klines` 官方 zip 归档 URL 布局
- 注释草稿：
  ```python
  # 生成 `[start_d, today)` 日期范围内的日线 zip URL 列表（`start_d` 最早不早于 `today - (days+40)` 天），用于当月尚未出月包的增量拼接。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: download_crypto
- 归类：定制
- 原生锚点：`store.insert_bars` 幂等 upsert 与 `meta` 表断点游标契约
- 注释草稿：
  ```python
  # 并发枚举目标 USDT 永续品种的月度 K 线 zip（支持近 N 个月或 `all_history` 全量，并附带当月月包与近期日包补齐），已完成非当月月份经 `_done_month` 跳过。
  # 以有界并发线程池下载解析并经 `store.insert_bars` 幂等写入 `crypto_1m.db`，成功月份记录 `done` 标记，失败项如实记日志不中断其余任务，返回处理 K 线总数。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: run_phase1
- 归类：定制
- 原生锚点：`download.py main` `--phase1` 首阶段批量历史落库入口
- 注释草稿：
  ```python
  # 核心前 8 个品种（`CORE[:8]`）下载全部历史 K 线，前 100 其余品种下载近 24 个月 K 线，分两次调用 `download_crypto` 完成首轮冷启动数据铺底。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: incremental_crypto
- 归类：定制
- 原生锚点：`store.insert_bars` 与 `_recent_daily_urls` 日度增量更新链
- 注释草稿：
  ```python
  # 读取库内已有全部加密品种，并发拉取近 `days` 天日度 1m zip 并 upsert 入库，返回本次写入处理的行数；库内尚无品种时直接返回 0。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: _make_logger
- 归类：定制
- 原生锚点：`download.py` 命令行入口日志函数签名 `log(msg)`
- 注释草稿：
  ```python
  # 返回带时间戳前缀的闭包 `log`：指定 `log_path` 时追加写 UTF-8 文本文件，否则写标准输出并立即 flush，避免后台窗口/管道缓冲丢失进度。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/download.py :: main
- 归类：定制
- 原生锚点：命令行入口 `python -m broker.cnhistory.hist1m.download`（支持 `--mode crypto/futures/gm-futures/all` 等参数）
- 注释草稿：
  ```python
  # 解析 `--root`、`--mode`、`--days`、`--months`、`--phase1`、`--loop-futures` 等参数分发到 `gm_download.download_gm_futures`、`fetch_futures_once`（可定时循环）与 `download_crypto`/`run_phase1`；所有落库统一经 `store` 模块执行。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: _env_files
- 归类：定制
- 原生锚点：OpenAlgo `.env` 多候选位置契约（MiniApp `app/.env`、`data/.env` 与释放根目录 `.env`）
- 注释草稿：
  ```python
  # 按优先级生成去重后的 `.env` 候选路径序列，依次覆盖传入用户根 `u_root`、历史库根 `root` 推导目录与模块所在 OpenAlgo 包目录，供凭据查找逐个尝试。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: _dotenv_value
- 归类：定制
- 原生锚点：`_env_files` 候选 `.env` 解析约定
- 注释草稿：
  ```python
  # 按 `_env_files` 顺序读取 UTF-8 文本解析 `KEY=VALUE`（兼容 `export ` 前缀与成对引号），命中首个非文件异常配置即返回字符串值，未找到返回空串。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: _service_token
- 归类：定制
- 原生锚点：需求「掘金终端 gmterm-serv 自动取本地 token」与本机 `gmterm-serv.exe` 进程命令行参数契约；AGENTS.md 无黑窗纪律
- 注释草稿：
  ```python
  # 通过 PowerShell `Get-CimInstance Win32_Process` 读取 `gmterm-serv.exe` 命令行并用正则提取 `--token=<hex>`；子进程带 `creationflags=CREATE_NO_WINDOW` 避免弹出黑色控制台窗口。
  # 查询失败、超时或未找到 `--token=` 参数时返回空串，不抛异常阻断后续其他凭据来源。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: get_gm_token
- 归类：定制
- 原生锚点：`gm.api.set_token` 鉴权凭据准备链与本地掘金终端会话复用机制
- 注释草稿：
  ```python
  # 非强制服务模式优先取进程环境变量 `GM_TOKEN` 或 `.env` 中的 `GM_TOKEN`；未配置或 `force_service=True` 时回退 `_service_token()` 从运行中的 `gmterm-serv` 命令行自动取 token。
  # token 找不到时返回空串，由调用方决定抛错或重试，不伪造 token。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: _load_gm
- 归类：定制
- 原生锚点：掘金官方 Python SDK `gm.api`（依赖 `csdk` 原生 DLL 与 protobuf）加载约束
- 注释草稿：
  ```python
  # 设置 `PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION=python` 规避 protobuf C++ 兼容冲突，定位 `gm` 包内 `csdk` 目录并调用 `os.add_dll_directory` 注册原生库搜索路径后导入 `gm.api` 与 `pandas`。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: _run_worker
- 归类：定制
- 原生锚点：`gm.api.history(symbol, frequency='60s', adjust=ADJUST_NONE, df=True)` 原生历史接口与 `store.insert_bars` 表结构
- 注释草稿：
  ```python
  # 子进程工作函数：将 stdout/stderr 重定向到 devnull 屏蔽 C 层日志、另存原 stdout 句柄回传进度行；用 `gm.set_token` 设置 token，循环品种拉取 60s 历史 K 线并映射真实 `position` 持仓量写入 `cn_futures_1m.db`。
  # 首次拉取失败时强制从 `gmterm-serv` 重取新 token 重试一次（处理死桥/旧 token），仍失败如实写 `ERROR` 行而不补零；逐批 commit 后输出 `WORKER_DONE` 并 `os._exit(0)` 结束进程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: download_fut_exchange
- 归类：定制
- 原生锚点：`download.py FUT_EXCHANGE` 品种到交易所映射表单一来源约定
- 注释草稿：
  ```python
  # 返回共享 `download.FUT_EXCHANGE` 字典，保证 worker 与主进程使用同一套期货品种交易所归属映射。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: download_gm_futures
- 归类：定制
- 原生锚点：`gmterm-serv` token 自动获取、多进程并行历史下载与无框黑窗纪律（`CREATE_NO_WINDOW`）
- 注释草稿：
  ```python
  # 先调 `get_gm_token` 解析 token（缺失时抛 `RuntimeError` 提示未找到 GM token），将目标品种均匀切分为最多 `workers` 份并以子进程执行本文件 `--worker` 模式下载近 `days` 天数据。
  # 子进程以 `CREATE_NO_WINDOW` 创建、独立传入 `GM_TOKEN` 环境变量并禁写字节码，主进程 `communicate` 回收进度与错误尾部日志，返回各子进程输出行列表。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/gm_download.py :: main
- 归类：定制
- 原生锚点：命令行入口 `python gm_download.py [--worker ...]` 与 `download.py --mode gm-futures` 调用链
- 注释草稿：
  ```python
  # 解析命令行参数：`--worker` 模式校验品种属于已知期货品种表后调用 `_run_worker`；默认模式调用 `download_gm_futures` 并把进度日志写到 stderr 以便与 worker 结果行分离。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: disk_ok
- 归类：定制
- 原生锚点：需求「磁盘安全空间闸」：所有 1m 与 aggTrades 归档写入前必须满足的可用空间下限
- 注释草稿：
  ```python
  # 检查目标目录（不存在时取其父目录）所在磁盘剩余空间是否不低于 `OPENALGO_MIN_FREE_GB`（默认 20 GiB），读取失败或低于阈值返回 False 并记警告日志。
  # 所有同步与回填循环在每轮写入前检查该闸，触发低空间时暂停或中止写入以保护磁盘。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _zip_rows
- 归类：定制
- 原生锚点：币安官方 UM K 线 zip CSV 格式与 `store.insert_bars` 十元组结构
- 注释草稿：
  ```python
  # 从 zip 字节流解析首个 CSV，兼容微秒/毫秒/秒级首列时间戳统一到毫秒，仅保留 `[start_ms, now_ms-60s]` 内已收盘的 K 线。
  # 输出十元组含真实 `taker_buy_volume`（第 9 列）而 `open_interest` 暂置 `None`，交由同源 OI 流程补齐，不补零。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: fetch_klines
- 归类：定制
- 原生锚点：币安合约 `/fapi/v1/klines` 接口与 `_shared.binance_um.fapi_get` 多源承接、官方 `data.binance.vision` UM 月/日归档降级链
- 注释草稿：
  ```python
  # 优先经共享 `fapi_get('/fapi/v1/klines', ...)` 拉取已收盘 1m K 线并返回带 `taker_buy_volume` 的十元组；REST 不可达时按月份切片回退官方 UM 月度 zip，当月未出月包时回退日度 zip。
  # 多个镜像源依次尝试并按时间戳去重升序截取至多 `limit` 根；全部来源均无数据时返回空列表，不生成合成 K 线。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _apply_oi
- 归类：定制
- 原生锚点：`bars.open_interest` 只补空值约定与分钟桶对齐规则
- 注释草稿：
  ```python
  # 将输入 OI 对按 1m 桶起点对齐后执行 `UPDATE bars SET open_interest=? ... AND open_interest IS NULL`：仅填补当前为 NULL 的行，不覆盖已存在的真实持仓量。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _archive_metrics_day
- 归类：定制
- 原生锚点：`broker._shared.binance_um.archive_metrics_day` 官方日度 metrics（含 OI）归档解析器
- 注释草稿：
  ```python
  # 薄转发调用共享 `broker._shared.binance_um.archive_metrics_day(symbol, day_ms)`，复用共享模块单一实现的日度指标归档读取逻辑，不在本模块重复实现解析器。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: fetch_oi_history
- 归类：定制
- 原生锚点：需求「历史与实时 OI 来自同源连续序列，严禁跨所差分制造假 P 跳变」与 `_shared.binance_um.fetch_oi_history` 签名
- 注释草稿：
  ```python
  # 固定以 `allow_fallback=False` 调用共享 `_shared.binance_um.fetch_oi_history(symbol, start_ms, end_ms, period)`：只允许返回币安本所 `openInterestHist` 真实 5m 序列。
  # 禁止静默回退到其他交易所或替代 OI 源，避免跨所口径差异写入本地 bars 造成虚假持仓量跳变；无同源数据时异常交由调用方记录并保持原值。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _fill_oi_for_range
- 归类：定制
- 原生锚点：`bars.open_interest` 同源 5m OI 对齐回填与存量纠偏规则
- 注释草稿：
  ```python
  # 以 `bisect_right(keys, ts) - 1` 为每个本地 bar 时间戳寻找不晚于该时刻的最近 5m OI 桶，且仅在 `0 <= ts - keys[idx] <= 300_000`（5 分钟内）才采用该 OI 值。
  # 查询不带 `open_interest IS NULL` 限制并直接 UPDATE 对应时间戳：既填补空值，也用同源 5m 序列纠回此前可能被跨源或错配污染的存量非空 `open_interest`。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _sync_oi
- 归类：定制
- 原生锚点：`oi_cursor:<symbol>` 增量游标机制、币安 `/fapi/v1/openInterest` 实时快照接口与同源 OI 约束
- 注释草稿：
  ```python
  # 按 `meta` 中 `oi_cursor:<symbol>`（缺省回看 24 小时）增量拉取币安 5m `fetch_oi_history` 并经 `_fill_oi_for_range` 对齐写入，成功后推进游标；另扫描库内仍有 NULL OI 的时段补拉一次同源历史覆盖。
  # 实时快照请求 `/fapi/v1/openInterest` 显式传 `allow_fallback=False`，且仅在响应非空、`openInterest` 非空且 `data_source in (None, 'binance')` 时通过 `_apply_oi` 写入当前分钟桶，杜绝非币安源 OI 混入。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _insert_agg_rows
- 归类：定制
- 原生锚点：`agg_trades` 表 `PRIMARY KEY(symbol, trade_id)` 幂等写入契约
- 注释草稿：
  ```python
  # 对非空逐笔成交元组列表执行 `INSERT OR IGNORE INTO agg_trades VALUES (?,?,?,?,?,?)`，依赖主键去重重复拉取的成交，返回本批处理条数。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _agg_trades_from_archive
- 归类：定制
- 原生锚点：币安官方 UM `daily/aggTrades` zip 归档与 `agg_cursor:<symbol>` 游标机制
- 注释草稿：
  ```python
  # 在已收盘 UTC 日期范围内（单次最多 `max_days` 天且受 `disk_ok` 空间闸保护）从多个镜像下载日度 aggTrades zip，兼容微秒/毫秒时间戳与 maker 标志解析为六元组后入库。
  # 仅在 `advance_cursor=True`（常规无起点增量同步）时用最大成交 ID+1 单调推进 `agg_cursor`；镜像全部 404 视为无数据跳过该日，网络/解析异常则停止本次归档避免越过错日。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: archive_agg_trades
- 归类：定制
- 原生锚点：币安 `/fapi/v1/aggTrades` REST 接口（`fromId`/`startTime`/`endTime`）与 `agg_cursor` 增量归档契约
- 注释草稿：
  ```python
  # 按 `agg_cursor`（或显式 `start_ms`/`end_ms`）分页拉取 `/fapi/v1/aggTrades`（每页 limit=1000，最多 `max_pages` 页）并 `INSERT OR IGNORE` 入库，未指定起点时同步更新游标。
  # REST 异常或返回非列表时回退 `_agg_trades_from_archive` 官方日度 zip 归档承接；全程受 `disk_ok` 空间闸保护，未传入外部连接时自行开关 SQLite 连接。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _agg_trades_rest_segment
- 归类：定制
- 原生锚点：`archive_agg_trades_range` 日内分段的 REST 分页兜底与断点续传状态记录（`meta` 表）
- 注释草稿：
  ```python
  # 在指定时间段 `[seg_s, seg_e]` 内循环按 `fromId` 分页拉取 `/fapi/v1/aggTrades` 并入库，每页同事务更新 `meta[key]` JSON 状态（含 `date`、`phase` 与下一页 `from_id`，完成时为 None）。
  # 低磁盘空间、非法响应或游标不前进立即抛 `RuntimeError` 终止归档，不伪造完成标记；完成后清理调用方分段状态由外层负责。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: archive_agg_trades_range
- 归类：定制
- 原生锚点：`get_agg_trades` 按需归档入口与币安 UM 日度 aggTrades 归档 + REST 当日兜底组合链
- 注释草稿：
  ```python
  # 将 `[start_ms, end_ms]` 按 UTC 日切分：已收盘日优先下载官方日度 aggTrades zip 入库并在 `meta` 记录 `agg_range_cursor` 断点，缺失的日包调用 `_agg_trades_rest_segment` 用 REST 补拉；当日时段用 `today_rest` 阶段 REST 归档。
  # 全程受 `disk_ok` 磁盘闸保护，支持中断后从 `meta` 保存的日期与 `from_id` 断点续传；全部区间处理完成后删除该临时游标键并返回累计处理行数，不伪造缺失成交。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: sync_crypto_once
- 归类：定制
- 原生锚点：后台定时同步一轮：`fetch_klines` + `_sync_oi` + `archive_agg_trades` 组合流水线
- 注释草稿：
  ```python
  # 以核心币种 `CORE_SYMBOLS` 并集库内已有品种为集合，逐品种从本地最大时间戳后推进最多 3 页 1m K 线（首次回看 3 天），随后执行同源 `_sync_oi` 补持仓量。
  # 首次无 `agg_cursor` 时用 `_latest_agg_id` 初始化逐笔游标再增量归档 aggTrades；各环节独立捕获异常记警告继续处理其他币种，不中断整轮同步。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: cursor_set
- 归类：定制
- 原生锚点：`meta` 表 `agg_cursor:<symbol>` 游标存在性判断
- 注释草稿：
  ```python
  # 查询 `meta` 中是否已写入该品种的 `agg_cursor` 键，供首轮同步决定是否先对齐最新成交 ID。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _latest_agg_id
- 归类：定制
- 原生锚点：币安 `/fapi/v1/aggTrades`（limit=1）最新成交 ID 查询
- 注释草稿：
  ```python
  # 请求最近一笔逐笔成交并返回 `agg_trade_id + 1` 作为初始增量游标，请求失败或无数据返回 `None` 并记警告，不返回任意假游标。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: sync_futures_once
- 归类：定制
- 原生锚点：国内期货 1m 本地库 `cn_futures_1m.db` 周期增量更新与 `download._fetch_sina_fut1m` 公开接口
- 注释草稿：
  ```python
  # 检查磁盘空间闸后，对库内已有品种（为空时用 `download.FUTURES_SYMBOLS` 主连列表）拉取新浪 1m 线并过滤已收盘 K 线经 `store.insert_bars` 幂等写入，单品种失败记日志跳过。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: _loop
- 归类：定制
- 原生锚点：`start_background` 守护线程主循环
- 注释草稿：
  ```python
  # 启动延迟 5 秒后进入无限循环：在 `disk_ok` 通过时依次执行 `sync_crypto_once` 与 `sync_futures_once`，异常记录完整堆栈后继续，每轮间隔 60 秒，作为 daemon 守护线程随宿主进程退出而终止。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: start_background
- 归类：定制
- 原生锚点：OpenAlgo 进程内后台同步启动钩子（幂等单次启动守护线程）
- 注释草稿：
  ```python
  # 在 `_START_LOCK` 保护下通过模块级 `_STARTED` 标志保证全进程只启动一次名为 `openalgo-1m-sync` 的 daemon 后台线程执行 `_loop`；重复调用直接返回不重复起线程。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/hist1m/sync_1m.py :: backfill_1m_range
- 归类：定制
- 原生锚点：`BrokerData.get_history` CRYPTO 分支按需回补链与 `/fapi/v1/history` 真实 K 线完整性要求
- 注释草稿：
  ```python
  # 检查磁盘闸后扫描目标区间 `[s_ms, min(e_ms, now_ms-60s)]` 内本地已有 K 线时间戳，精确计算首尾及中间缺口段，按缺口逐段调用 `fetch_klines` 拉取并 `insert_bars` upsert 补齐。
  # K 线写入后拉取同源 `fetch_oi_history`（内部 `allow_fallback=False`）并用 `_fill_oi_for_range` 对齐纠偏覆盖区间 OI；请求覆盖当前分钟桶时再取 `allow_fallback=False` 实时快照，仅在 `data_source in (None, 'binance')` 时经 `_apply_oi` 补当前桶 OI。
  # OI 补齐失败仅记警告不回滚已落库真实 K 线；返回区间内实际存在的不同时间戳 K 线根数供上层判断是否覆盖窗口。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter
- 归类：定制
- 原生锚点：websocket_proxy/broker_factory.py 按 `{broker_name.capitalize()}WebSocketAdapter` 动态查找并继承 `BaseBrokerWebSocketAdapter` 的原生 WebSocket 适配器契约
- 注释草稿：
  ```python
  # 类名 `CnhistoryWebSocketAdapter` 精确匹配原生 `websocket_proxy.broker_factory._get_adapter_class` 动态拼名约定；以共享 `fetch_snapshots` 轮询替代原生交易所 WebSocket 长连接，输出标准 ZMQ 推送主题。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter.__init__
- 归类：定制
- 原生锚点：`websocket_proxy/base_adapter.py BaseBrokerWebSocketAdapter.__init__(use_shared_zmq, shared_publisher)` 与原生连接池实例化契约
- 注释草稿：
  ```python
  # 调用 `super().__init__` 复用原生 ZMQ socket、端口分配与连接池支持，维护本地订阅表 `subscriptions`、线程锁、停止事件与守护轮询线程引用。
  # 轮询间隔取环境变量 `CN_HISTORY_POLL_INTERVAL`（默认 2 秒），用于后续节流公共行情源请求频率。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter.initialize
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.initialize(broker_name, user_id, auth_data=None)` 初始化接口
- 注释草稿：
  ```python
  # 保存 `broker_name`、`user_id` 与 `auth_data` 中的 `auth_token`，返回 `_create_success_response('Initialized')` 标准响应字典，不自行建立额外网络会话。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter.connect
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.connect()` 启动接口（`websocket_proxy/server.py` 调用）
- 注释草稿：
  ```python
  # 启动（或确保已存活）后台轮询线程后返回 `_create_success_response('Connected')`，轮询循环仅在存在订阅标的时才发起行情请求。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter.disconnect
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.disconnect()` 停止接口与退出清理纪律
- 注释草稿：
  ```python
  # 置位 `_stop_event` 并在非当前线程调用时对轮询线程 `join(timeout=5)` 等待退出，清空订阅表并调用原生 `cleanup_zmq()` 释放 ZMQ 资源，返回标准 Disconnected 响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter.subscribe
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.subscribe(symbol, exchange, mode=2, depth_level=5)` 与 LTP(1)/QUOTE(2)/DEPTH(3) 模式枚举
- 注释草稿：
  ```python
  # 校验 `mode` 属于 `{1, 2, 3}`（非法返回 `INVALID_MODE` 错误响应），在线程锁保护下将 `(symbol, exchange, mode)` 与 `depth_level` 记入订阅表并确保轮询线程运行。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter.unsubscribe
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.unsubscribe(symbol, exchange, mode=2)` 取消订阅契约
- 注释草稿：
  ```python
  # 在线程锁保护下从订阅表移除 `(symbol, exchange, int(mode))` 键（不存在时静默忽略），返回标准 Unsubscribed 成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter._start_thread
- 归类：定制
- 原生锚点：守护轮询线程幂等启动辅助方法（供 `connect`/`subscribe` 内部复用）
- 注释草稿：
  ```python
  # 在 `_lock` 保护下检查线程引用是否为空或已退出，若是则清除 `_stop_event` 并启动名为 `CNHistoryPoll` 的 daemon 线程执行 `_poll_loop`。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnhistory/streaming/cnhistory_adapter.py :: CnhistoryWebSocketAdapter._poll_loop
- 归类：定制
- 原生锚点：原生 `publish_market_data(topic, data)` ZMQ 推送契约（主题格式 `<EXCHANGE>_<SYMBOL>_<LTP|QUOTE|DEPTH>`）
- 注释草稿：
  ```python
  # 循环至 `_stop_event` 置位：批量合并订阅标的去重调用 `fetch_snapshots` 拉取真实快照（异常时记警告并跳过本轮），按各订阅 mode 组装 LTP/QUOTE/DEPTH 字段字典。
  # `mode` 为 QUOTE/DEPTH 时附带真实 `oi`（无则 None），DEPTH 模式附带有效买卖五档 `depth` 与涨跌停价（若源提供），汇总买卖量无档位量时置 None 不补零，最后经 `publish_market_data` 推送并用 `_stop_event.wait` 休眠轮询间隔以便立即响应停止。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/auth_api.py :: authenticate_broker
- 归类：定制
- 原生锚点：blueprints/brlogin.py 对 `broker.<name>.api.auth_api.authenticate_broker(code)` 的二元组解包 `(auth_token, error_message)` 与 `database/auth_db.py` token 入库契约
- 注释草稿：
  ```python
  # 公共实时行情源无券商密钥：以 SH `000001` 指数真实快照可达且 `ltp>0` 作为握手探针，成功返回 `('public-no-auth', None)` 供原生会话签发 openalgo auth_token。
  # 探针无数据或抛异常时返回 `(None, 原因)`，不伪造登录成功，由原生 `/api/v1/*` apikey 鉴权链拦截未授权请求。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/data.py :: BrokerData
- 归类：定制
- 原生锚点：services/history_service.py、quotes_service.py、depth_service.py 按 `BrokerData(auth_token)` 实例化并调用 `get_history`/`get_quotes`/`get_multiquotes`/`get_depth`
- 注释草稿：
  ```python
  # OpenAlgo 原生行情数据类契约实现：保存 `auth_token` 与 `timeframe_map`，为 `/api/v1/history`、`/api/v1/quotes`、`/api/v1/multiquotes`、`/api/v1/depth` 提供统一行情入口（不含 CRYPTO 市场）。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/data.py :: BrokerData.__init__
- 归类：定制
- 原生锚点：原生行情服务单参构造 `BrokerData(auth_token)` 契约
- 注释草稿：
  ```python
  # 保存原生鉴权链传入的 `auth_token`（可选）与共享 `TIMEFRAME_MAP`，不自行绕过原生 apikey 校验。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/data.py :: BrokerData.get_history
- 归类：定制
- 原生锚点：services/history_service.py `get_history` 调用 `BrokerData.get_history(symbol, exchange, interval, start_date, end_date)` 与 `/api/v1/history`
- 注释草稿：
  ```python
  # 调用共享 `get_cached_history(..., db_name='cnquotes_klines.db')` 获取并落盘缓存真实上游 K 线，规整为上游 `COLUMNS` 列集合与 int64 秒级 `timestamp`。
  # `oi` 仅在真实返回值非空时保留数值，缺失一律为 `None`（object dtype），不补零；上游无数据时返回带标准列的空 DataFrame 交由原生 history 服务处理。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/data.py :: BrokerData.get_quotes
- 归类：定制
- 原生锚点：services/quotes_service.py `get_quotes` 调用 `BrokerData.get_quotes(symbol, exchange)` 与 `/api/v1/quotes`
- 注释草稿：
  ```python
  # 经共享 `fetch_snapshots` 获取真实行情快照并按 `QUOTE_KEYS` 裁剪返回；未取到快照时抛 `ValueError` 交原生服务转为错误响应，不返回补零报价。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/data.py :: BrokerData.get_multiquotes
- 归类：定制
- 原生锚点：services/quotes_service.py 批量行情路径调用 `BrokerData.get_multiquotes(symbols)` 与 `/api/v1/multiquotes`
- 注释草稿：
  ```python
  # 一次批量 `fetch_snapshots` 拉取请求的全部标的并按请求顺序组装结果：命中项写入 `data`（`QUOTE_KEYS` 子集），未命中项写入 `error: 'No quote returned'`，不伪造数据。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/data.py :: BrokerData.get_depth
- 归类：定制
- 原生锚点：services/depth_service.py `get_depth` 调用 `BrokerData.get_depth(symbol, exchange)` 与 `/api/v1/depth`
- 注释草稿：
  ```python
  # 从真实快照调用共享 `depth_from_quote(snap, snap.get('bids'), snap.get('asks'))` 生成深度数据；无快照时抛 `ValueError`，无档位时由 `depth_from_quote` 抛不支持深度异常。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/funds.py :: get_margin_data
- 归类：定制
- 原生锚点：services/funds_service.py 动态加载 `broker.<name>.api.funds.get_margin_data(auth_token)`（`/api/v1/funds`）
- 注释草稿：
  ```python
  # 纯再导出 `broker._shared.http_feed.get_margin_data`：公共行情源无真实资金账户，统一抛 `RuntimeError` 拒绝资金查询，不返回补零保证金字段。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/margin_api.py :: calculate_margin_api
- 归类：定制
- 原生锚点：services/margin_service.py 动态加载 `broker.<name>.api.margin_api.calculate_margin_api(positions, auth)`（`/api/v1/margin`）
- 注释草稿：
  ```python
  # 公共行情源无券商保证金计算链，显式抛 `NotImplementedError`，避免给出非真实券商保证金估算值。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/api/order_api.py :: place_order_api / place_smartorder_api / cancel_order / modify_order / cancel_all_orders_api / close_all_positions / get_order_book / get_positions / get_trade_book / get_holdings
- 归类：定制
- 原生锚点：services/place_order_service.py、cancel_order_service.py、orderbook_service.py 等原生服务动态导入 `broker.<name>.api.order_api` 标准下单/查询函数集
- 注释草稿：
  ```python
  # 由共享 `broker._shared.http_feed.make_order_api` 生成并绑定模块级导出 `place_order_api`、`place_smartorder_api`、`cancel_order`、`modify_order`、`cancel_all_orders_api`、`close_all_positions`、`get_order_book`、`get_positions`、`get_trade_book`、`get_holdings`。
  # 公共行情源无柜台交易能力：下单/撤改单/平仓返回原生约定的 400 错误状态（下单三元组或 `(body, 400)` 二元组），查询簿返回 `status: error` 字典，`cancel_all_orders_api` 抛 `RuntimeError`，均不伪造交易结果或假委托。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/database/master_contract_db.py :: _fetch_all_a_shares
- 归类：定制
- 原生锚点：`master_contract_download` 内部调用，构建东方财富 A 股与 ETF 标的池
- 注释草稿：
  ```python
  # 通过原生 `utils.httpx_client.get_httpx_client` 分页请求东方财富 `push2` 列表接口（沪深主板/创业板/科创板/北交所及场内 ETF 板块过滤器 `fs`），解析 `f12` 代码、`f13` 市场号与 `f14` 名称。
  # `f13==1` 映射 `SH`，代码以 `4`/`8`/`92` 开头映射北交所 `BJ`，其余映射 `SZ`；按 `total` 与空页条件终止分页并做 0.05s 节流，返回 `(code, exchange, name)` 列表。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/database/master_contract_db.py :: master_contract_download
- 归类：定制
- 原生锚点：database/master_contract_db.py 或原生合约下载调度器按 `broker.<name>.database.master_contract_db.master_contract_download()` 调用；原生主合约 SQLite `symtoken` 表契约
- 注释草稿：
  ```python
  # 东方财富 A 股列表为空时抛 `RuntimeError` 不写入空表；否则以 `contract_row` 生成指数 `INDEX`、A 股/ETF `EQUITY`、期货主连 `XX0` 与期货月份合约 `FUT` 行（附真实合约乘数与到期日映射）。
  # 经共享 `upsert_contracts` 写入原生合约存储并返回写入条数；cnquotes 仅服务国内交易所（`plugin.json` 不含 CRYPTO），不写入加密合约。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter
- 归类：定制
- 原生锚点：websocket_proxy/broker_factory.py 按 `{broker_name.capitalize()}WebSocketAdapter` 动态查找并继承 `BaseBrokerWebSocketAdapter` 的原生 WebSocket 适配器契约
- 注释草稿：
  ```python
  # 类名 `CnquotesWebSocketAdapter` 精确匹配 `cnquotes`.capitalize() 拼名规则；以共享 `fetch_snapshots` 定时轮询模拟实时推送，通过原生 `publish_market_data` 发往 ZMQ。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter.__init__
- 归类：定制
- 原生锚点：`websocket_proxy/base_adapter.py BaseBrokerWebSocketAdapter.__init__(use_shared_zmq, shared_publisher)` 与原生连接池实例化契约
- 注释草稿：
  ```python
  # 调用 `super().__init__` 初始化原生 ZMQ 资源与共享发布者支持，维护订阅字典、互斥锁、停止事件与线程句柄；轮询间隔读取 `CN_QUOTES_POLL_INTERVAL`（默认 2 秒）。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter.initialize
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.initialize(broker_name, user_id, auth_data=None)` 初始化接口
- 注释草稿：
  ```python
  # 记录 `broker_name`、`user_id` 和 `auth_data.get('auth_token')`，返回 `_create_success_response('Initialized')` 标准字典。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter.connect
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.connect()` 启动接口（`websocket_proxy/server.py` 调用）
- 注释草稿：
  ```python
  # 调用 `_start_thread` 确保后台轮询线程存活并返回 `_create_success_response('Connected')`。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter.disconnect
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.disconnect()` 停止接口与退出清理纪律
- 注释草稿：
  ```python
  # 置位停止事件、带超时 join 轮询线程（避免自我 join）、清空订阅并调用 `cleanup_zmq()` 清理原生 ZMQ 资源，返回 Disconnected 响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter.subscribe
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.subscribe(symbol, exchange, mode=2, depth_level=5)` 与 LTP(1)/QUOTE(2)/DEPTH(3) 模式枚举
- 注释草稿：
  ```python
  # 拒绝 1/2/3 之外的 mode 并返回 `INVALID_MODE` 错误响应；合法订阅写入 `subscriptions` 后启动轮询线程并返回 Subscribed 响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter.unsubscribe
- 归类：定制
- 原生锚点：原生 `BaseBrokerWebSocketAdapter.unsubscribe(symbol, exchange, mode=2)` 取消订阅契约
- 注释草稿：
  ```python
  # 在锁内移除 `(symbol, exchange, int(mode))` 订阅键（不存在安全忽略），返回 Unsubscribed 成功响应。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter._start_thread
- 归类：定制
- 原生锚点：守护轮询线程幂等启动辅助方法
- 注释草稿：
  ```python
  # 在 `_lock` 保护下确认无线程存活时清除停止事件并启动 daemon 线程 `CNQuotesPoll` 执行 `_poll_loop`。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/streaming/cnquotes_adapter.py :: CnquotesWebSocketAdapter._poll_loop
- 归类：定制
- 原生锚点：原生 `publish_market_data(topic, data)` ZMQ 推送契约（主题格式 `<EXCHANGE>_<SYMBOL>_<LTP|QUOTE|DEPTH>`）
- 注释草稿：
  ```python
  # 循环拉取合并后的订阅标的真实快照：单标的帧组装独立包裹 `try/except`，单个标的字段异常只记警告并跳过该标的，不影响同轮其余标的推送。
  # 按 mode 输出标准字段（QUOTE/DEPTH 带 `oi`、DEPTH 带买卖盘 `depth` 与可选涨跌停价），缺失档位汇总为 `None` 不补零，以 `<exchange>_<symbol>_<mode_name>` 主题调用 `publish_market_data` 发布并按间隔等待退出。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/mapping/order_data.py :: calculate_order_statistics / calculate_portfolio_statistics / map_order_data / map_portfolio_data / map_position_data / map_trade_data / transform_holdings_data / transform_order_data / transform_positions_data / transform_tradebook_data
- 归类：转换
- 原生锚点：原生下单与报表服务经 `broker.<name>.mapping.order_data` 动态导入的十个标准映射函数契约
- 注释草稿：
  ```python
  # 原样再导出 `broker._shared.order_data` 的 `calculate_order_statistics`、`calculate_portfolio_statistics`、`map_order_data`、`map_portfolio_data`、`map_position_data`、`map_trade_data`、`transform_holdings_data`、`transform_order_data`、`transform_positions_data`、`transform_tradebook_data`。
  # 映射逻辑与券商无关，统一由共享模块单处实现，本文件仅承接原生 `mapping/order_data.py` 模块路径与导出符号名契约。
  ```

### crates/seams/edge/assets/openalgo/brokers/cnquotes/mapping/transform_data.py :: map_order_type / map_variety / transform_data / transform_modify_order_data
- 归类：转换
- 原生锚点：原生下单/改单链与 `services/broker_keepalive_service.py` 动态加载 `broker.<name>.mapping.transform_data` 导出函数契约
- 注释草稿：
  ```python
  # 原样再导出 `broker._shared.transform_data` 的 `map_order_type`、`map_variety`、`transform_data`、`transform_modify_order_data` 四个标准转换函数，保持原生导入路径完整，不新增私有映射逻辑。
  ```
