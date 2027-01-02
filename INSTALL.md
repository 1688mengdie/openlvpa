# OpenLVPA 安装指南

> [OpenLVPA 首页](README.md) · [English README](README.en.md) · [下载核验（详版）](docs/releasing/verify-downloads.zh-CN.md)

OpenLVPA 是**多 Agent 协同量化交易开源软件汉化整合包**（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包），非 OpenBitFun 或 OpenAlgo 上游官方发行版，与上游无隶属、赞助或背书关系（详见 [免责声明](DISCLAIMER.md)）。OpenLVPA `0.0.1` 是整合包发行版号，底座为 OpenBitFun（NSH 2.0.0 内核基线）+ OpenAlgo。本安装包是原生 NSH 桌面应用（Windows Inno Setup 安装包），内置托管 Python 与 OpenAlgo MiniApp 运行时。**安装版日常使用不需要预装系统 Python、Node.js 或 Rust**；只有从源码构建才需要开发工具链（源码链会自动安装或准备大部分工具）。

## 一、系统要求

| 项目 | 要求 | 说明 |
|:--|:--|:--|
| 操作系统 | Windows 10/11 x64（64 位） | 安装包标识 `windows-x64`，使用 Inno Setup 安装器 |
| 桌面运行环境 | Windows WebView2 Runtime | Windows 10/11 现代系统一般已内置；NSH 原生桌面宿主经 WebView2 渲染界面 |
| 外部行情终端（可选） | 掘金量化终端 `gmterm-serv` | 仅使用 `cngm` 掘金券商/行情源时需要在本机启动并登录；`cntqsdk` 天勤与其他公共源不需要 |
| 磁盘空间 | 建议预留 ≥ 20 GB 空闲空间 | 安装包内含托管 Python 与依赖；本地 1m K 线/OI/逐笔归档会持续占用空间，内置 `disk_ok` 磁盘安全闸 |
| 源码构建额外要求 | Git、PowerShell 5.1+、联网与 `winget` | MSVC C++ 生成工具（VS 2022 Build Tools VCTools 工作负载）、Rust stable、`uv`、Node `22.24.0`、pnpm 与 Inno Setup 6 由 `scripts/run-chain.mjs` / `target-dir.mjs` 自动检测并铺设或安装（MSVC 经 `winget` 安装、`vswhere` 定位并由 `vcvars64.bat` 注入构建环境） |

## 二、下载与 SHA256 核验

1. 打开 <https://github.com/1688mengdie/openlvpa/releases>，下载对应版本的安装包与哈希文件：
   - 安装包：`OpenLVPA-Desktop-0.0.1-windows-x64.exe`
   - 校验文件：`SHA256SUMS` 或同名 `.sha256`（以随发行上传的实际文件为准）
2. 把安装包与校验文件放在同一目录，在该目录打开 **PowerShell**：

```powershell
# 计算安装包实际 SHA256
(Get-FileHash -Algorithm SHA256 .\OpenLVPA-Desktop-0.0.1-windows-x64.exe).Hash.ToLowerInvariant()

# 查看随包 SHA256SUMS 内容并人工/脚本对照
Get-Content .\SHA256SUMS

# 若发行附带同名 .sha256 文件，可一键比对：
$exe = ".\OpenLVPA-Desktop-0.0.1-windows-x64.exe"
$expected = (Get-Content "$exe.sha256" -Raw).Trim().Split()[0].ToLowerInvariant()
$actual = (Get-FileHash -Algorithm SHA256 $exe).Hash.ToLowerInvariant()
if ($actual -eq $expected) { "SHA256 OK" } else { throw "SHA256 mismatch" }
```

哈希不一致时**不要运行安装包**，重新下载。

### 代码签名与 SmartScreen 说明

首版 `0.0.1`（beta 预发布）默认发行构建**未配置 Authenticode 代码签名证书**（仅当打包显式传入 `signingShell` 时才执行签名脚本，默认本地构建不走签名）。因此：

- 安装包属性里可能没有「数字签名」选项卡，Windows SmartScreen 可能弹出「Windows 已保护你的电脑 / 未知发布者」提示。
- 在**确认 SHA256 与官方 Release 公布的哈希一致**后，点击 **「更多信息」（More info）→「仍要运行」（Run anyway）**。
- 首版本地默认构建不配置 OpenLVPA 自有 updater 签名密钥，建议在 GitHub Releases 手动下载新版安装包覆盖安装升级（用户配置目录会被保留），不要依赖未配置的自动更新源。

## 三、安装、首启与 OpenAlgo 初始化

1. **运行安装器**：双击 `OpenLVPA-Desktop-0.0.1-windows-x64.exe`，按向导选择安装目录（默认用户级目录下的 `OpenLVPA` 安装目录），完成安装。
   - 安装目录内主程序保留原生二进制名 `openbitfun-desktop.exe`，并带 `resources\miniapps\openalgo` 内置运行时（含 `python\python.exe` 与 `app\app.py`）。
2. **首次启动**：从开始菜单或安装目录启动桌面端。宿主内置 MiniApp 播种器会检查 `%APPDATA%\openbitfun\data\miniapps\openalgo` 下的 `.builtin-manifest.json`（`version` + `content_hash`），首次安装或哈希变化时自动释放新版 OpenAlgo MiniApp（释放后与种子源码完全解耦）。
   - 若之前运行过旧版 MiniApp 且看到旧界面，先关闭应用，**只删除** `%APPDATA%\openbitfun\data\miniapps\openalgo` 这一项（不要动 `%APPDATA%\openbitfun` 其他配置），再重启触发全新释放。

**快捷方式图标与名称说明**：本版桌面与开始菜单快捷方式名为 `OpenLVPA`（`OpenLVPA.lnk`），图标取自安装目录 `nsh\icon.ico`；主程序 `openbitfun-desktop.exe` 本身不内嵌 `.ico` 资源，手动指向 exe 创建的快捷方式或指向 exe 的卸载项显示默认图标属上游原生行为。若曾安装/卸载旧目录后桌面图标变空白或打开报错，通常是残留 `.lnk` 指向已删除目录或 `IconLocation` 失效，删除该残留快捷方式后用当前版本开始菜单项重新创建即可；任务栏已固定图标不会被安装器自动刷新，换路径重装后先取消任务栏固定再重新固定。

**共享 AppId 卸载项与任务栏分组说明**：本安装包继承上游 Inno `AppId`（`com.openbitfun.desktop`），Windows「应用和功能 / 卸载」注册项 `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\{com.openbitfun.desktop}_is1` 与上游 OpenBitFun 2.x 桌面安装版相同。不建议与上游安装版同时安装在同一台机器后交叉卸载：后安装的一方会接管该 AppId 登记的卸载入口与卸载图标指向，卸载时会运行当前登记的卸载器并执行原生远控服务撤销/移除步骤（`openbitfun-rd-service.exe --revoke` / `--remove`）。本版开始菜单与桌面快捷方式名为 `OpenLVPA.lnk`，与上游 `OpenBitFun.lnk` 文件名不同、互不覆盖，但两者运行时窗口 AppUserModelID 同为 `com.openbitfun.desktop`（快捷方式本身不写 AUMID），若同时运行会在任务栏归入同一组。用户配置目录始终固定共享 `%APPDATA%\openbitfun`（`path_manager.rs` 由 `data_namespace()` 决定，与 `bundleId`/AppId 无关，MiniApp 释放落点也共用此根）。卸载器本身不删用户数据目录；卸载或清理残留时请妥善备份，勿误删该目录（其中含个人数据库、`.env` 与密钥）。

3. **打开 OpenAlgo MiniApp**：在 NSH 主界面的 MiniApp 入口中点击 **OpenAlgo**。
   - 释放后的 `ui.js` 引导壳会自动运行 `python/python.exe openalgo_start.py` 启动 Flask-SocketIO 后端（`CREATE_NO_WINDOW` 无黑窗），监听 `127.0.0.1` 上的**操作系统分配动态空闲端口**（没有固定 18741 端口，也没有本地反向代理）。
   - 实时运行信息写在 MiniApp 根目录 `openalgo-runtime.json`：`instance_id`、`child_pid`、`supervisor_pid`、`port`、`job_name`。取端口只读 `port`。
   - 页面关闭、JS worker 被池回收或退出宿主进程时，OpenAlgo 后端均继续独立运行（不自动回收），持续供托管策略与 MCP 使用。需要停止后端时，先关闭 OpenAlgo MiniApp 标签页，再显式运行 `<MiniApp根>\python\python.exe <MiniApp根>\openalgo_stop.py`（按本代命名 Job 与镜像校验只终止该 MiniApp 自己的托管 `python/python.exe` 进程树，不强杀 MCP 或其他 Python 进程；Job 不设 `KILL_ON_JOB_CLOSE`）。
4. **创建管理员与获取 API Key**：
   - 在 OpenAlgo 界面路由中打开 **`/setup`**，设置管理员用户名与密码并登录（上游路由 `App.tsx` 中的 `/setup`）。
   - 登录后打开 **`/apikey`** 创建/复制 API Key。此 Key 用于 OpenAlgo 原生接口鉴权与 MCP 配置，**只保存在本地，勿泄露给他人**。
   - 数据库文件：`<MiniApp根>\app\db\openalgo.db`（由 `app\.env` 的 `DATABASE_URL = 'sqlite:///db/openalgo.db'` 与后端 cwd `app/` 决定）。
   - 密钥文件：`<MiniApp根>\app\.env`（首次启动自动生成 `APP_KEY`、`API_KEY_PEPPER`、`FERNET_SALT` 等）。**`app/.env` 与 `app/db/openalgo.db` 必须配对备份**，手工修改 `API_KEY_PEPPER` 或 `FERNET_SALT` 会导致库内加密的券商凭据与 API Key 无法解密。代码中不存在 `data/.env` 镜像或自动迁移到 `data/openalgo.db` 的机制。
5. **切换三语**：在 NSH 原生「设置 → 语言」中切换 **简体中文（zh-CN）/ 繁体中文（zh-TW）/ English（en-US）**。宿主通过 `localeChange` 事件实时通知 MiniApp，MiniApp 壳层入口直接导入由种子 `locales.json`（14,472 键，含 `zh-CN`/`zh-TW`/`en-US`）生成的 `.miniapp-locales-data` 词表对象并内联进单文件 `ui.js`，壳层文案经原生 `window.app.t(ROWS[key], key)` 查词（回退顺序：当前 locale 精确命中 → `zh*` 回退 `zh-CN` → `en-US` → `zh-CN` → 词表行首值 → fallback key），根组件 `Host` 用一次 `useEffect` 以 `window.app.on('localeChange', cb)` 订阅、`window.app.off('localeChange', cb)` 退订，更新 state 并经 `<LocaleContext.Provider value={{ locale, t }}>` 触发原地重渲染（不重启后端；用户释放目录根不写入也不读取 `locales.json`）。多语同步覆盖壳层（文档/免责声明入口与状态横幅等）与已接入构建期展示位转换的业务文案（组件内 `JSXText`、展示属性、对象展示键 getter 及 `toast`/`alert` 提示首参等），经 `LocaleContext` 原地重渲染生效；`'BUY'`/`'LIMIT'` 等业务枚举与取值代码不改写，歧义词（如 `Open`/`Close`）与模块顶层常量 JSX、class `render` 等非转换位置保持英文原文。界面使用原生窗口最小化/最大化按钮，无悬浮控制窗。

## 四、选择券商与数据源接入

在 OpenAlgo 内进入券商选择/配置界面（Select Broker → Configure）及登录页：

| 标识 | 类型 | 接入步骤与边界 |
|:--|:--|:--|
| `cngm`（掘金） | 自建国内期货/行情插件 | **必须先在本机启动并登录掘金终端 `gmterm-serv`**，插件支持自动读取本地 token，修复死桥复用。主连与普通合约历史带真实 `oi`。未运行 `gmterm-serv` 时登录/行情会失败，不会伪造数据。 |
| `cntqsdk`（天勤） | 自建期货/行情插件 | 使用天勤快期账号密码独立登录（支持 `TqAccount` 实盘账户 / `TqKq` 快期模拟账户配置，按插件配置页字段填写），**不需要掘金终端，也不依赖天勤免费版额度上限**。主动买卖 `delta` 由实时盘口价差法在独立 WAL 库估算累积（成交价≥卖一归主动买、≤买一归主动卖），界面与文档标明估算来源，不伪造启动前更早历史。 |
| `cnhistory` | 公共历史数据源 | 提供国内期货常规周期历史与本地 1m K 线归档；其 `hist1m` 模块同时承担加密 1m/OI 后台同步与逐笔 `aggTrades` 本地归档。`aggTrades` 不是 `POST /api/v1/history` 的 `interval` 周期（原生 `SUPPORTED_INTERVALS` 不含 `aggTrades`），逐笔数据通过该接口传 `data_type="aggTrades"` 获取。 |
| `cnquotes` | 公共实时行情源 | 提供实时行情承接；与历史/OI 数据按同源连续原则供原生接口使用。 |
| `binance` / `okx` / `bybit` | 加密官方公开源/券商源 | 1m 历史与最新 K 线、OI 历史与快照走原生链路与本地 1m 库；逐笔 `aggTrades` 由 `cnhistory` `hist1m` 后台同步（`archive_agg_trades`）落本地 `app/db/history_1m/crypto_1m.db` 的 `agg_trades` 表，并由本地 Python 函数 `get_agg_trades`/`query_agg_trades` 读取，也可经原生 `POST /api/v1/history` 传 `data_type="aggTrades"`（`interval` 仍须为 `"5m"` 等合法 K 线周期并携带有效 `apikey` 与 `start_date`/`end_date`）获取；只拉公共行情不需要账户 API 密钥，查询私有账户/下单才需配置 API Key。Binance UM 共享取数层（`_shared/binance_um.py`）在 Binance 连接异常、超时或 401/403/429/451/5xx 源故障时自动回退 Bybit（及 OI 快照再备 OKX）公共端点，回退失败抛错；OI 历史在 Binance 源数据不足时整段窗口切单一备源（Bybit 优先、OKX 备），不与部分 Binance OI 拼接、不跨所差分、不补零；独立 `okx`/`bybit` 插件仍固定使用各自官方域名。 |
| 其他上游原生券商 | 上游 OpenAlgo 继承插件 | 插件地位与路由完全继承原生。**上游原生继承插件，以各券商官方接口与凭据可用性为准**（本发行未逐一用实盘凭据实测全部上游券商）。 |

所有自建与继承券商均通过原生 `/api/v1/*` 接口提供服务（上游限制自建交易所的 `VALID_EXCHANGES`、schema `OneOf`、service 白名单与前端交易所下拉限制在合成阶段放开），**不存在 `/api/v1/orderflow` 私有旁路接口**。

## 五、加载指标与 Analyzer 模拟验证

1. 在 OpenAlgo 界面打开 **`/charts`**（`/trading` 只是上游旧地址重定向），搜索合约（如国内期货主力或加密交易对）加载 K 线。
2. 打开右侧指标选择器（Indicator Picker）：
   - **四象 `sixiang`**：副图指标（`placement: 'pane'`），固定常量 `SZ=0, DL=1`，展示 `JD=P+N`、`JK=P-N` 八象限结构。
   - **乾坤 `qiankun`**：主图 K 线替换指标（`placement: 'onchart'`），固定周期常量 `T=1`（对应规格中乾坤固定周期参数口径），只画八色 K 线（增实心、减空心等源码惯例），剔除无关计算。
   - 两者均走原生 `POST /api/v1/history`（约 30 秒刷新），缺真实 `oi`/`delta` 时返回 `null` 并在界面如实显示无数据，不补零。
3. 打开 **Analyzer** 页面切换为模拟模式，在下单面板提交一笔模拟订单并到 Order Book / Positions 核对结果。未完成模拟验证前不要关闭只读保护去运行实盘 Agent。

## 六、日常目录、备份与重释放边界

MiniApp 释放根目录为 `%APPDATA%\openbitfun\data\miniapps\openalgo`（若设 `OPENBITFUN_USER_ROOT` 则为 `<该目录>\data\miniapps\openalgo`）：

| 相对路径 | 用途 | 内置重释放时行为 |
|:--|:--|:--|
| `app/.env` | 数据库 URL、`API_KEY_PEPPER`、`FERNET_SALT`、券商配置 | **已存在即原样保留**（`openalgo_user_path` 跳过同步且仅在文件不存在时写入初始模板，重释放不删除 `FLASK_PORT`、不重新合并 `VALID_BROKERS`；运行期 `openalgo_start.py` 的 `align_host_env` 只对齐 `HOST_SERVER` 并按规则移除占位、本机或端口不匹配的 `REDIRECT_URL`） |
| `app/db/`（含 `openalgo.db` 与 `history_1m/`） | 主数据库与本地 1m/OI/逐笔库（`crypto_1m.db`、`cn_futures_1m.db`） | **整目录保留** |
| `app/data/` | 用户持久数据目录 | **整目录保留** |
| `app/keys/`、`app/storage.json`、任意层级 `storage.json` | 密钥/状态文件 | **保留** |
| `app/strategies/`（含 `scripts/`、`openscript/`、自写 `indicators/`） | Python 策略、OpenScript 源码与自定义指标 | **整棵第一层子树跳过同步覆盖并保留多余文件**（`openalgo_user_path` 命中 `strategies` 且 `openalgo_sync_tree` 不删除目标多余文件）；唯一例外是 `sixiang.js`、`qiankun.js` 每次重释放由 `seed_openalgo_runtime` 强制写入内置新版 |
| `strategy_configs.json`（任意层级，含 `app/strategies/`） | Python 策略配置 | **保留**（`openalgo_user_path` 按文件名保护） |

**备份规范**：上述自写 Python 策略、策略配置与 OpenScript 源码在正常重释放中均原地保留；仍建议把自写策略、配置与源码定期备份到 MiniApp 释放目录之外的独立目录，用于防范手工误删、磁盘故障或执行整目录重置（删除整个 MiniApp 落点）后的恢复。`app/.env` 与 `app/db/openalgo.db` 始终成对备份。

**1m 本地库补充说明**：默认位于 `<MiniApp根>\app\db\history_1m\`（由 `DATABASE_URL` 推导 `db/history_1m` 加 cwd `app/`；若需自定义可用环境变量 `OPENALGO_1M_DIR` 指定）。`openalgo_start.py` 启动后端时直接调用 `broker.cnhistory.hist1m.sync_1m.start_background()` 启动后台同步守护线程：首轮延迟约 5 秒，之后每轮间隔约 60 秒，带磁盘安全闸 `disk_ok`。手动补历史需在 `<MiniApp根>\app` 目录作为工作目录运行 `python\python.exe -m broker.cnhistory.hist1m.download`（且 `--root` 若显式传入须与上述默认目录一致）。逐笔 `aggTrades` 除后台按游标增量归档（`archive_agg_trades`）外，也可调用 `archive_agg_trades_range(symbol, start_ms, end_ms, ...)` 归档指定时间区间，用 `broker.cnhistory.hist1m.read.get_agg_trades(symbol, start_ms, end_ms, root=None)` 按需归档区间后读取（或 `query_agg_trades(symbol, start_ms=None, end_ms=None, root=None, limit=None)` 仅读本地已归档数据）；HTTP 侧可调用原生 `POST /api/v1/history` 并在请求体传 `apikey`、`symbol`、`interval`（如 `"5m"`）、`start_date`、`end_date` 与 `data_type: "aggTrades"` 获取同一归档数据（`interval` 不作逐笔分桶周期）。

## 七、开发者：冷启动源码构建与分叉命令

种子仓库：<https://github.com/1688mengdie/openlvpa>。吸收树声明在 `scripts/absorbed-sources.json`：从 `https://github.com/GCWing/BitFun.git`（`main`）与 `https://github.com/marketcalls/openalgo.git`（`main`）浅克隆最新提交（不依赖本机固定的 `E:/lvpa-baselines` 目录）。

```powershell
git clone https://github.com/1688mengdie/openlvpa.git
cd openlvpa

# 前置展开命令：前五步一条跑到终点，产出可直接构建与开发的 .lvpa/ 成品
pnpm run expand

# 分叉 1：第六步构建安装包（在 .lvpa 内执行上游 pnpm run desktop:build）
pnpm run desktop:build

# 分叉 2：第六步开发运行（在 .lvpa 内执行上游 pnpm run desktop:dev）
pnpm run desktop:dev
```

| 命令 | 对应脚本 | 覆盖冷启动步骤 | 终点 |
|:--|:--|:--|:--|
| `pnpm run expand` | `node scripts/run-chain.mjs expand`（调 `sync-upstream.mjs` 的 `compose()`） | ① 种子展开（clone 声明分支到 `.work/`、删除并重建 `.lvpa/`、铺骨架与资产）→ ② `openalgo` 依赖安装 → ③ 构建 `openalgo` 原生运行时 → ④ 合成 `openbitfun`（wrapper 落地、`seams.json` 重写与 MiniApp bundle 内联）→ ⑤ `.lvpa` 内 `pnpm install --frozen-lockfile` 与 `pnpm run desktop-nsh:web` | 完整 `.lvpa/` 工作区，最后清理 `.work/` 临时取料目录 |
| `pnpm run desktop:build` | `node scripts/run-chain.mjs desktop:build`（在 `.lvpa` 执行 `pnpm run desktop:build`） | ⑥ 构建 `openbitfun` 桌面发行版与 Windows Inno Setup 安装包（缺 Inno Setup 6 先自动 `winget install --id JRSoftware.InnoSetup -e --silent`） | 安装包 `OpenLVPA-Desktop-0.0.1-windows-x64.exe`（位于 `.lvpa/target/desktop-nsh/` 输出目录下） |
| `pnpm run desktop:dev` | `node scripts/run-chain.mjs desktop:dev`（在 `.lvpa` 执行 `pnpm run desktop:dev`） | ⑥ 构建开发配置并启动桌面开发实例 | 开发窗口正常启动、正常退出且回收子进程树 |

**冷启动注意**：

- 两处分叉互不包含：`desktop:build` / `desktop:dev` **不会重做前五步**。干净机器必须先跑 `pnpm run expand` 产出 `.lvpa/` 后再跑分叉命令。
- 种子展开每次会 `rmSync(.lvpa)` 后重建，并**从 GitHub 拉取声明分支最新 commit**（不是固定 lock commit）。冷启动重展开后若上游 `main` 更新，成品也随之更新；上游变动导致合成锚点失效时应在种子合成脚本/接缝修复，**不直接修改 `.lvpa` 作为持久改动**。
- 开发者隔离调试：在 `.lvpa` 内运行 `pnpm run desktop:dev -- --isolated-data` 可把宿主测试数据落在 checkout 的 `.openbitfun/desktop-dev/`；或用进程级环境变量 `OPENBITFUN_USER_ROOT`（控制 `config/app.json`、`agents/`、`data/miniapps/`）搭配 `OPENBITFUN_HOME`（控制 product home，默认 `~/.openbitfun`）指向独立临时目录，避免读写本机正在使用的 `%APPDATA%\openbitfun`。
- **开发模式正常退出**：Windows/Linux 主窗口点关闭按钮默认按上游 `app.close_button_behavior`（默认 `minimize_to_tray`）最小化到系统托盘而不退出进程。正常退出开发版请走系统托盘图标右键退出或应用菜单退出（或把 `app.close_button_behavior` 设为 `quit` 再关窗），退出后子进程树由原生清理链回收。直接向 `desktop:dev` 终端按 Ctrl+C 属强制中断 runner，上游 `scripts/desktop-nsh-dev.mjs` 中断分支会以退出码 `1` 结束（`status ?? (signal ? 1 : 0)`），这是中断退出码而非构建失败，实测 0 孤儿进程、无黑窗残留。

## 八、常见问题速查

- **MCP 连接失败或修改配置不生效**：预置 `command` 为 `<MiniApp根>/python/python.exe`，预置 `args` 为 `["<MiniApp根>/openalgo_start.py", "--mcp", "<MiniApp根>/app/mcp/mcpserver.py"]`（第 1 项为启动包装器脚本，第 2 项为 `--mcp` 子命令，第 3 项为传给 `run_mcp` 的原生脚本路径，不是 base URL）。`run_mcp` 启动时按候选顺序探活 `openalgo-runtime.json` 的 `port` 与 `.env` `FLASK_PORT` 解析后端端口，并从 `env.OPENALGO_API_KEY` 读取平台 API Key（预置为 `""` 待填；为空或后端未上线时退出码 1 进入原生 `Failed` 并在详情弹窗 `statusMessage` 显示指引，不查库解密），再在同进程内以 `sys.argv = [mcpserver_path, api_key, "http://127.0.0.1:<port>"]` 执行未修改的原生 `mcpserver.py`（重启后端端口变化后重连即可刷新；轮换 Key 后需先更新该 `env` 值再重连）。外部修改 `%APPDATA%\openbitfun\config\app.json` 不会自动启动新 MCP 子进程，需在 NSH MCP 设置界面卡片点启动/重连或经界面 JSON 视图保存。详见 [docs/agent/openalgo-mcp.md](docs/agent/openalgo-mcp.md)。
- **调度时间差 2.5 小时**：OpenAlgo 的 Python 策略与 OpenScript 调度硬编码使用 IST（`Asia/Kolkata`，UTC+5:30），比北京时间（UTC+8）晚 2.5 小时且不可配置。例如北京时间 09:00 对应页面填写 `06:30`。
- **升级后自写策略消失**：`app/strategies/`（含 `scripts/`、`openscript/`）、`strategy_configs.json` 均在 `openalgo_user_path` 保护范围内，且 `openalgo_sync_tree` 不删除目标目录多余文件，正常重释放不会删除它们。丢失通常源于手工误删、外部清理或整目录重置（删除整个 MiniApp 落点），可从外部备份恢复；内置 `sixiang.js` 与 `qiankun.js` 会在每次重释放时被内置新版覆写。

- [免责声明](DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
