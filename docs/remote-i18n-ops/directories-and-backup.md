# 用户配置目录、文件契约、保留规则与备份恢复

本篇详细说明 OpenAlgo MiniApp 在用户配置目录里的真实文件落点、数据库与密钥绑定关系、内置重释放时的保留与清理规则（精确到 `openalgo_user_path` 守卫），以及安全的备份、升级、回滚与重置步骤。

> **数据保护说明**：
> 用户自写的 **Python 策略脚本（`app/strategies/scripts/`）**、**策略配置（任意层级 `strategy_configs.json`）** 和 **OpenScript 源码与运行配置（`app/strategies/openscript/`、`app/strategies/openscript_*.json`）** 已被重释放守卫保护，**不会被重释放同步覆盖**（同步流程本身也只覆盖同名文件、不清理多余文件）。不过定期把重要策略与配置备份到 MiniApp 目录之外的本地文件夹，仍是防范误删、磁盘故障或手动重置目录的建议措施。

## 1. 用户配置根与 MiniApp 根

### 1.1 用户配置根（`user_config_root`）

默认情况下（未设置隔离环境变量 `OPENBITFUN_USER_ROOT` 时），Windows 用户配置根为：

```text
%APPDATA%\openbitfun
```

例如 `C:\Users\<你的用户名>\AppData\Roaming\openbitfun`。若本机配置了目录联接（例如 `C:\Users\Administrator\AppData\Roaming\openbitfun` 指向 `G:\C_Link\Users\Administrator\AppData\Roaming\openbitfun`），两者是**同一个物理目录**。

用户配置根下的其他兄弟目录（如 `agents\`、`config\app.json`、其他内置 MiniApp 目录）与 OpenAlgo 无关，任何清理操作均不得修改或删除。

### 1.2 OpenAlgo MiniApp 根

OpenAlgo MiniApp 的释放落点是所有 OpenBitFun / NSH 2.0 版本共享的用户配置目录，不是某个前端实例私有目录：

```text
<用户配置根>\data\miniapps\openalgo\
```

下文记为 **`<MiniApp根>`**。因为 `dataNamespace` 保持原生 `"openbitfun"`，无论从哪个 OpenLVPA 安装实例启动，释放位置均为该目录；本次构建释放的 MiniApp 即为该共享目录中的当前版本。

## 2. 目录树与真实落点契约

```text
<用户配置根>\                                  （默认 %APPDATA%\openbitfun）
├── config\
│   └── app.json                              # NSH 全局配置：模型、MCP（mcp_servers.mcpServers）等，不在 MiniApp 根内
├── agents\                                   # 用户级自定义 Agent/Mode 提示词 .md，不在 MiniApp 根内
└── data\
    └── miniapps\
        └── openalgo\                         # 即 <MiniApp根>
            ├── .builtin-manifest.json        # 内置释放清单：记录 version + hash 及 local_override 状态
            ├── storage.json                  # MiniApp 前端/宿主存储，重释放保留
            ├── meta.json / index.html        # 内置 MiniApp 元数据与入口
            ├── openalgo_start.py             # 后端启动引导脚本（释放时由内置资产写入）
            ├── openalgo_stop.py              # 后端停止脚本（校验 exe 路径后按 Job 树/PID 停止）
            ├── seed-stamp.json               # 种子载荷同步指纹（与内置 seed-stamp.json 一致时跳过运行时同步）
            ├── openalgo-runtime.json         # 运行状态：instance_id, child_pid, supervisor_pid, port, job_name
            ├── python-path.txt               # 固定内容 python/python.exe
            ├── python\                       # 托管 Python 3.12 解释器与全部已装依赖（重释放全量同步）
            │   └── python.exe                # MCP stdio command 与启停脚本共用的解释器
            ├── logs\                         # 后端与 supervisor 日志（位于 MiniApp 根下，不在 app/ 内）
            │   ├── server.log                # Flask-SocketIO 后端子进程 stdout/stderr
            │   └── supervisor.log            # 后端 supervisor 进程日志
            └── source\                       # 宿主内置播种器写入的 ui.js / worker.js / style.css 等源文件
                ├── ui.js                     # 启动壳 + 内联 React bundle（远控与桌面同源）
                └── worker.js                 # 宿主 Node worker：http / doc / ensureBackend / wsOpen / wsSend / wsClose / streamClose（仅负责网络/后端/文档代连，不处理词表读取）
            └── app\                          # OpenAlgo 后端工作目录（后端 cwd 设为 <MiniApp根>\app）
                ├── .env                      # 密钥与配置：APP_KEY、API_KEY_PEPPER、FERNET_SALT、DATABASE_URL、VALID_BROKERS 等
                ├── app.py                    # OpenAlgo 入口源码
                ├── mcp\
                │   └── mcpserver.py          # MCP stdio 入口脚本（真实落点）
                ├── broker\                   # 券商插件目录（注意是单数 broker）
                │   ├── cngm\  cntqsdk\  cnhistory\  cnquotes\
                │   ├── binance\  okx\  bybit\
                │   └── ...                   # 上游原生继承券商插件
                ├── db\                       # 数据库目录（守卫保护目录，重释放保留）
                │   ├── openalgo.db           # 主数据库：账户、加密后的券商密钥、API Key、设置
                │   ├── sandbox.db            # Analyzer 模拟模式数据库
                │   └── history_1m\           # 本地 1m 与逐笔归档默认目录（见下）
                │       ├── crypto_1m.db      # 加密 1m K 线 + OI
                │       ├── cn_futures_1m.db  # 国内期货 1m K 线 + OI
                │       └── cn_delta_est.db   # 天勤盘口价差估算 delta（WAL SQLite，在线累积）
                ├── data\                     # 守卫保护目录（重释放保留）
                ├── keys\                     # 守卫保护目录（重释放保留）
                ├── storage.json              # 守卫保护文件（重释放保留）
                ├── log\                      # OpenAlgo 应用内业务/策略日志目录（守卫保护目录）
                │   └── strategies\           # Python 托管策略运行日志（源码 log/strategies）
                └── strategies\
                    ├── indicators\           # 自定义 JS 指标（守卫保护不清理；但内置同名 2 文件强制覆写）
                    │   ├── sixiang.js
                    │   └── qiankun.js
                    ├── scripts\              # Python 策略运行位（守卫保护，重释放不覆盖不清理）
                    ├── openscript\           # OpenScript .oscript 源码（守卫保护，重释放不覆盖不清理）
                    └── strategy_configs.json # Python 策略配置（守卫按文件名保护，重释放不覆盖不清理）
```

### 2.1 五项易混淆路径事实

1. **主数据库是 `app\db\openalgo.db`，不是 `data\openalgo.db`**：
   `app\.env` 默认 `DATABASE_URL = 'sqlite:///db/openalgo.db'`，后端 cwd 为 `<MiniApp根>\app`，`_resolve_sqlite_path` 把相对 sqlite 路径解析到 `app/.env` 同级下的 `db/openalgo.db`。
2. **没有 `data\.env` 镜像/冗余备份机制，也没有 `data/openalgo.db` 迁移**：
   现行源码里没有「把 `app/db/openalgo.db` 迁移到 `data/openalgo.db`」或「`app/.env` 丢失后从 `data/.env` 自动恢复」的逻辑。`.env` 的真实位置是 **`<MiniApp根>\app\.env`**（不是 MiniApp 根下的 `.env`，也不是 `data\.env`）。它的安全性来自重释放同步跳过既有 `.env`（仅在不存在时写入初始文件，见第 4 节），而不是 `data/.env` 副本。升级/备份时请直接备份真实的 `app\.env`。
3. **`openalgo-runtime.json` 只有 `port`，没有 `proxy_port`**：
   文件字段精确为 `instance_id`、`child_pid`、`supervisor_pid`、`port`、`job_name` 五个。不存在 `proxy_port`，也没有 `18741` 首选端口或本地反向代理进程。
4. **1m 库在 `app\db\history_1m\`，不在 `data\history_1m\`**：
   `store.py` 与 `delta_est.py` 都由 `DATABASE_URL` 的 `db/openalgo.db` 推导出 `db/history_1m`（可用环境变量 `OPENALGO_1M_DIR` 覆盖）。因为默认落在 `app/db/` 内，正好受守卫保护保留。
5. **日志有两处位置，注意区分**：
   - 进程 stdout/stderr 日志：`<MiniApp根>\logs\server.log` 与 `<MiniApp根>\logs\supervisor.log`（MiniApp 根下，不在 `app/` 同步清理范围）；
   - OpenAlgo 业务与 Python 策略日志：`<MiniApp根>\app\log\` 与 `<MiniApp根>\app\log\strategies\`（`log` 在 `openalgo_user_path` 守卫保护目录清单内，重释放不覆盖也不清理；诊断日志仍建议按需导出留存）。

## 3. `.env` 密钥与数据库的绑定关系

### 3.1 三个关键密钥的作用

`openalgo_start.py` 的 `ensure_keys()` 在启动时用 `load_dotenv(dotenv_path=app_dir / ".env", override=True)` 加载 `app\.env`，首次运行生成并写回以下密钥，随后注入进程环境变量：

| 键名 | 作用 |
|:--|:--|
| `APP_KEY` | Flask/应用签名与加密用途的应用主密钥（影响会话签名等） |
| `API_KEY_PEPPER` | API Key 哈希计算 pepper 与派生加密密钥的盐材料之一 |
| `FERNET_SALT` | 与 `API_KEY_PEPPER` 一起经 PBKDF2 派生 **Fernet 对称加密 key** 的盐 |

OpenAlgo 用由 `API_KEY_PEPPER` + `FERNET_SALT` 派生出的 Fernet key 加密 SQLite 数据库里的敏感密文列：**券商凭据（broker keys）、用户 API Key 加密副本、TOTP 等**。

### 3.2 必须配对备份、不得单独替换 `.env` 的原因

- 数据库 `app\db\openalgo.db` 里存的不是明文券商密钥，而是用上述 `app\.env` 中的 `API_KEY_PEPPER` 和 `FERNET_SALT` 派生密钥加密后的密文。
- **若只复制了 `openalgo.db` 却换了一个新的 `.env`（或重装了系统/重置目录导致首次启动生成了新的 `APP_KEY`/`API_KEY_PEPPER`/`FERNET_SALT`），数据库里原有的券商密钥、API Key 和 TOTP 密文将全部无法解密。**
- 同理，**绝不要手工修改 `app\.env` 里已有的 `API_KEY_PEPPER` 或 `FERNET_SALT` 值**用于排查问题。一旦修改导致密文无法解密，只能把 `app\.env` 恢复为备份原件（或重新到 Broker Configuration 和 `/apikey` 手工重录全部券商密钥与 API Key）。
- 正确做法：**把 `app\.env` 与整个 `app\db\` 目录作为一个不可分割的整体一起备份**。备份属于高度敏感材料，请放在本地安全位置或加密压缩保存，不要上传网盘公开分享或提交 Git。

## 4. 重释放机制与精确保留/清理清单（源码级）

### 4.1 什么时候触发重释放

内置 MiniApp 播种器（`builtin.rs` `should_seed_builtin_app`）比较已落点 `<MiniApp根>\.builtin-manifest.json` 记录的 `version` 和 `hash` 与当前内置资产的 `version`、`builtin_content_hash`：两者一致返回 `Skip` 跳过包级释放；任一不一致则执行释放更新并更新 `.builtin-manifest.json`。

此外，宿主 `ensure_runtime_synced("openalgo")` 会调用种子函数 `seed_openalgo_runtime(app_dir)` 做运行时目录同步：先比较 `<MiniApp根>\seed-stamp.json` 与内置 `seed-stamp.json`（并检查 `python/python.exe`、`app/app.py` 存在），一致则直接返回；不一致才执行 `python/` 与 `app/` 同步、写启停脚本、补初始 `.env`（仅当不存在）、强制覆写内置指标并写回新 `seed-stamp.json`。

若用户或工具对 MiniApp 设置了 `local_override`（本地定制覆盖标记），播种器返回 `PreservedLocalOverride` 而**保留本地修改不覆盖**，只记录有可更新版本。如果你发现「装了新版但界面没变」，除了 hash 未变被 Skip，也要检查是否被 `local_override` 保护（排查见 [故障排查](troubleshooting-and-faq.md)）。

`builtin_content_hash` 哈希原生 bundle 字段（`meta.json`、`index.html`、`style.css`、`ui.js`、`worker.js`、`esm_dependencies_json`）以及种子补丁额外计入的 `seed-stamp.json`。`seed-stamp.json` 由 `scripts/openalgo-payload.mjs` 对内置 `bundle-assets` 目录（含 `ui.js`、`openalgo_start.py`、`openalgo_stop.py` 等）和载荷 `app/` 目录内容哈希生成。词表在构建期内联进 `ui.js` 且载荷变化也反映到 `seed-stamp.json`，因此改种子词表经重新构建后会影响 `ui.js` 与 `seed-stamp.json` 从而改变 hash（词表文件本身不以 `locales.json` 名义落进用户目录或单独被 Rust `include_str!` 哈希）。

### 4.2 `openalgo_user_path` 守卫与清理规则

`seed_openalgo_runtime` 只调用 `openalgo_sync_tree` 做递归复制覆盖（**只复制覆盖同名文件，不清理删除用户目录多出的文件**）。同步前用 `openalgo_user_path` 守卫判断相对路径，命中守卫的条目**直接跳过复制覆盖**。相对 `app/` 的守卫规则精确为：

1. **`app/` 下第一层目录名**（转小写）属于 `db`、`data`、`log`、`logs`、`keys`、`strategies`：整个子树跳过（因此整个 `app/strategies/` 含 `scripts/`、`openscript/`、`indicators/` 及自定义子目录都不被同步写入）。
2. **按文件名保护（任意层级，转小写）**：`.env`、`saved_keys`、`storage.json`、`strategy_configs.json`。
3. **`app/` 根级环境文件**：文件名（转小写）以 `.env` 开头（如 `.env.local`、`.env-prod`）。
4. **数据与日志后缀（任意层级，转小写）**：`.db`、`.duckdb`、`.sqlite`、`.sqlite3`、`-wal`、`-shm`、`-journal`、`.log`。

未命中守卫的条目由 `openalgo_sync_tree` 从新版载荷复制覆盖同名文件；**旧目录里多出的文件或目录不会被删除**（仅目录位置与同名源文件冲突导致无法建目录时才删冲突普通文件）。另外 `.env` 只在 `<app>\.env` **不存在**时从载荷写入初始内容（**不做行级合并、不删 `FLASK_PORT`**）；`strategies/indicators/` 下的 `sixiang.js` 与 `qiankun.js` 每次强制覆写；MiniApp 根下旧私有 `lvpa_data_server.py` 与旧根级 `locales.json` 会被显式 `remove_file` 删除。

### 4.3 逐项去留对照表

| 相对 `<MiniApp根>` 的路径 | 重释放时的真实结果 | 用户操作要求 |
|:--|:--|:--|
| `app\.env` | **保留不覆盖**：同步跳过 `.env`；仅当 `<app>\.env` 不存在时写入初始 `.env`（无行级合并） | 原有密钥与券商配置不变；仍须与 `db/` 配对做外部备份 |
| `app\db\`（含 `openalgo.db`、`sandbox.db`、`history_1m\`） | **整目录保留**（守卫保护 `db`） | 1m 库与数据库升级不丢；仍需定期配对 `app\.env` 备份 |
| `app\data\` | **整目录保留**（守卫保护 `data`） | 用户数据与策略原文件安全保留；也可作长期归档目录 |
| `app\keys\` | **整目录保留**（守卫保护 `keys`） | 证书/密钥文件安全 |
| `app\storage.json` 与 MiniApp 根 `storage.json` | **保留**（`app\storage.json` 命中守卫；根 `storage.json` 不在 `app/` 同步清理范围） | 前端状态不丢 |
| `app\strategies\indicators\` | **整个 `strategies/` 第一层子树跳过同步覆盖**，自写指标不被覆盖；**但同步后强制写入种子 `sixiang.js` 与 `qiankun.js`** | 自写指标安全，不要直接改内置同名文件 |
| `app\strategies\scripts\`（自写 `.py` 策略） | **保留**（第一层目录 `strategies` 整树跳过同步，同步本身也不删多余文件） | 留在原目录即可，仍建议定期备份到外部目录 |
| `app\strategies\strategy_configs.json`（Python 策略配置） | **保留**（守卫按文件名保护任意层级 `strategy_configs.json`） | 配置重释放不丢，重要配置建议外部备份 |
| `app\strategies\openscript\` 与 `app\strategies\openscript_*.json` | **保留**（`strategies` 第一层目录整树跳过同步；`strategy_configs.json` 另按文件名保护） | 源码与运行/调度配置均保留，重要配置建议备份 |
| `app\log\`、`app\logs\` 与其他未命中守卫的 `app\` 自定义文件/目录 | `app\log\`、`app\logs\` **受守卫保护跳过**；未命中守卫的同名文件可能被新版源覆盖，但多余文件不会被删除 | 自定义文件建议放 `app\data\` 等保护目录或外部 |
| `python\`（托管 Python） | 不在 `app/` 守卫范围，由 `openalgo_sync_tree` 从新版源覆盖同名文件（不删除多余文件，升级依赖版本建议以新覆盖文件为准） | 不要依赖往 `python\` 手装临时包持久保留；额外需求请自建外部 venv |
| MiniApp 根 `logs\` | 不在 `app/` 同步范围内，不会被触碰 | 后端运行崩溃日志在升级后仍可查 |
| 旧版残留私有旁路文件（如根下旧 `lvpa_data_server.py`） | 由 `seed_openalgo_runtime` 显式删除清理 | 正常清理，勿恢复私有旁路 |

## 5. 可操作的备份清单与步骤

### 5.1 升级/覆盖安装前必做备份

备份时建议先正常退出桌面 NSH / OpenAlgo MiniApp，让 SQLite 不在写入状态。备份目标目录必须在 MiniApp 目录之外（例如 `E:\openlvpa-backup\2025xxxx-001\` 或独立备份盘）。

需要备份的项目（以 PowerShell 为例，假设已设置好 `$MiniRoot` 变量指向 `<MiniApp根>`，先核对路径再执行）：

```powershell
# 先确认变量指向的是 data\miniapps\openalgo，不要指向用户配置根！
$MiniRoot = Join-Path $env:APPDATA 'openbitfun\data\miniapps\openalgo'
if ((Split-Path $MiniRoot -Leaf) -ne 'openalgo') { throw 'MiniRoot 路径校验失败，停止备份' }

$Dest = Join-Path 'E:\openlvpa-backup' ("oa-backup-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path $Dest | Out-Null

# 1. 必背：.env（含 API_KEY_PEPPER / FERNET_SALT / APP_KEY）与整个 app\db 目录（密钥配对，缺一不可）
Copy-Item (Join-Path $MiniRoot 'app\.env') (Join-Path $Dest 'app.env') -Force
Copy-Item (Join-Path $MiniRoot 'app\db') (Join-Path $Dest 'db') -Recurse -Force

# 2. 容灾备份：自写策略、OpenScript 与策略配置（重释放已受守卫保护，此处防误删/重置；目录不存在时可忽略）
foreach ($rel in @('app\strategies\scripts', 'app\strategies\openscript', 'app\strategies\strategy_configs.json')) {
  $src = Join-Path $MiniRoot $rel
  if (Test-Path $src) {
    $target = Join-Path $Dest $rel
    New-Item -ItemType Directory -Force -Path (Split-Path $target -Parent) | Out-Null
    Copy-Item $src $target -Recurse -Force
  }
}

# 3. 自选保护：自写 JS 指标（防同名覆写或人工误操作）与重要配置参考
$IndSrc = Join-Path $MiniRoot 'app\strategies\indicators'
if (Test-Path $IndSrc) {
  New-Item -ItemType Directory -Force -Path (Join-Path $Dest 'app\strategies') | Out-Null
  Copy-Item $IndSrc (Join-Path $Dest 'app\strategies\indicators') -Recurse -Force
}

# 4. 可选：记录当前 MCP 配置（位于用户配置根 config\app.json，不在 MiniApp 内，但升级核对很有用）
$AppJson = Join-Path $env:APPDATA 'openbitfun\config\app.json'
if (Test-Path $AppJson) { Copy-Item $AppJson (Join-Path $Dest 'nsh-app.json.bak') -Force }

Write-Output "备份完成：$Dest"
```

> 说明：`app\db\` 内若包含很大的历史 1m 库与 `aggTrades` 归档，占用磁盘可能较大。上述命令会连历史库一起备份；若磁盘紧张且历史库可从公开行情源重新同步，可仅备份核心库文件（停止后端后复制 `openalgo.db`、`sandbox.db` 及对应 `-wal`/`-shm` 文件）并单独备份 `app\.env`——但**绝不能只备份 `openalgo.db` 而不备份 `app\.env`**。

### 5.2 备份前检查清单

- [ ] 已正常关闭 OpenAlgo 正在运行的实盘策略或让 Agent 暂停自动交易。
- [ ] `$MiniRoot` 结尾确认为 `openalgo`，没有写错成 `...\openbitfun` 用户配置根。
- [ ] 备份目录位于 `data\miniapps\openalgo` **之外**（重释放/重置 MiniApp 时外部备份不会被波及）。
- [ ] 备份后抽查 `$Dest\app.env` 存在且非空、`$Dest\db\openalgo.db` 大小合理；自写策略文件在 `$Dest\app\strategies\scripts\` 下能找到。

## 6. 升级、回滚与重置边界

### 6.1 正常升级（推荐方式）

1. 按第 5 节完成外部备份。
2. 关闭正在运行的旧版 OpenLVPA 桌面端（并确认没有遗留本 MiniApp 的 `python.exe` 进程占用文件）。
3. 下载新版 `OpenLVPA-Desktop-<新版本>-windows-x64.exe` 并用 `SHA256SUMS` 核验哈希后运行 Inno Setup 覆盖安装（或按本地构建流程重新安装）。**不建议使用未接入 OpenLVPA 自有签名更新源的默认应用内自动更新**。
4. 启动桌面端，宿主检测到新版内置资产 `version`/`hash` 与 `.builtin-manifest.json` 不同，自动重释放：已存在的 `app/.env` 原样保留（仅文件缺失时写入初始模板，不做键合并），守卫保护的数据库、`app/strategies/` 下的自写策略脚本、OpenScript、策略配置与自定义指标（内置 `sixiang.js`/`qiankun.js` 除外，二者强制更新）均原样保留。
5. 核对升级后运行状态：
   - 在 `/python` 与 Scripts 界面确认自写策略、`strategy_configs.json` 与 `.oscript` 仍在且运行正常（正常无需从备份拷回，外部备份仅用于异常丢失时的恢复）；
   - 若之前配置了 OpenAlgo MCP，预置 `args` 不含端口或明文 Key，无需手改 `args`；MCP 子进程的 `base_url` 固定为本次启动时读到的端口；后端重启导致端口变化后，需在 NSH MCP 设置手动重连 `openalgo` 以重新读取最新 `port`（见 [OpenAlgo MCP](../agent/openalgo-mcp.md)）。

### 6.2 回滚边界与风险

- **程序回滚可以，数据库与密钥回滚有风险**：用旧版本安装包覆盖安装可回退程序与内置 MiniApp 代码，但新版运行期间如果对 SQLite 做过 schema 迁移或写入了新格式数据，旧版代码可能不兼容新库表结构。
- **回滚前务必保留完整快照**：不要在回滚时把 `.env` 换成更老但密钥对不上的副本，导致数据库密文解不开。正确做法是回滚时恢复**同一时间点配对备份的 `app\.env` + `app\db\`**（一致性快照），使代码与数据库格式一起回到过去。
- 回滚前停止所有策略与后端进程，备份当前目录后再操作。

### 6.3 彻底重置单个 OpenAlgo MiniApp（安全做法）

只有当数据库损坏、密钥彻底丢失（既有密文无法解密）且用户决定清空重建，或者需要彻底重建干净环境时才执行重置。

**重置边界约束**：

- **只准删除 `<用户配置根>\data\miniapps\openalgo` 这一个目录**。
- **绝不动** 同一用户配置根下的 `agents\`（Agent 军团配置）、`config\`（模型与 MCP 配置）、`data\miniapps\` 下其他 MiniApp，且不得删除整个 `%APPDATA%\openbitfun` 或 `G:\C_Link`。
- **绝不用宽匹配清理磁盘**：该目录里的 `app\db\history_1m\` 可能有几十 GB（例如实测可达 50GB 量级）积累的行情历史，删除后不可恢复。删除前须确认目录大小并确认已完成备份。

安全重置步骤：

1. 关闭 OpenLVPA 桌面端，确认属于该 MiniApp 的 `python.exe` 进程已全部退出（辨认方法见 [故障排查](troubleshooting-and-faq.md)）。
2. 按第 5 节把想保留的数据备份到外部目录（尤其确认是否保留 1m 历史库 `app\db\history_1m\`）。
3. 用明确指向 `openalgo` 子目录的 PowerShell 删除（带路径尾部校验防止路径误配）：

   ```powershell
   $Target = Join-Path $env:APPDATA 'openbitfun\data\miniapps\openalgo'
   if ((Split-Path $Target -Parent) -notlike '*\data\miniapps' -or (Split-Path $Target -Leaf) -ne 'openalgo') {
     throw "拒绝执行：路径不是精确的 data\miniapps\openalgo"
   }
   if (Test-Path -LiteralPath $Target) {
     Remove-Item -LiteralPath $Target -Recurse -Force
   }
   ```

4. 重新启动桌面端并打开「空间」→ OpenAlgo 算法交易，宿主会从安装包资源重新释放一个全新的 MiniApp（自动生成新 `.env` 与 `openalgo.db`）。之后按 [首次运行](../getting-started/first-run-and-apikey.md) 重新 `/setup` 建号（自动生成平台 API Key）并配好券商，保持 MiniApp 后端处于运行状态；随后在 NSH 原生 MCP 设置界面重连 `openalgo` 即可。预置 MCP 配置的 `args`（`["<MiniApp根>/openalgo_start.py", "--mcp", "<MiniApp根>/app/mcp/mcpserver.py"]`）不含端口或 Key，但预置 `env.OPENALGO_API_KEY` 为 `""` 待填：重置数据库后原 Key 已失效，必须到新的 `/apikey` 页面复制新平台 API Key，填入 MCP 设置的 `mcpServers.openalgo.env.OPENALGO_API_KEY`（磁盘路径 `mcp_servers.mcpServers.openalgo.env.OPENALGO_API_KEY`）后再重连 `openalgo`；`openalgo_start.py` 的 `run_mcp` 每次启动会重新解析实际后端端口（runtime `port` 或 `.env` `FLASK_PORT`）并读取该 `env` 值（若此前自定义改过 `args` 覆盖了预置模板，先恢复预置模板再重连）。

## 常见问题与后续步骤

- 升级后发现策略脚本不见了：`seed_openalgo_runtime` 的 `openalgo_sync_tree` 不会删除用户目录多余文件，且 `app/strategies/` 整树跳过同步；文件丢失通常来自手工误删、外部清理或执行过第 6.3 节整目录重置（删除整个 MiniApp 落点），可从外部备份恢复。
- 重启后提示券商凭据或 API Key 失效、需要重新登录：若近期替换或重生成过 `app\.env` 中的 `API_KEY_PEPPER`/`FERNET_SALT`，旧密文已无法解密，恢复备份的 `app\.env` 或在 Broker Configuration 重新录入密钥。
- 下一步：遇到其他启动、端口、释放异常请查 [故障排查与 FAQ](troubleshooting-and-faq.md)。
