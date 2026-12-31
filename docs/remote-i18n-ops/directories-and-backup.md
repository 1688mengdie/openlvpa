# 用户配置目录、文件契约、保留规则与备份恢复

本篇详细说明 OpenAlgo MiniApp 在用户配置目录里的真实文件落点、数据库与密钥绑定关系、内置重释放时的保留与清理规则（精确到 `openalgo_user_path` 守卫），以及安全的备份、升级、回滚与重置步骤。

> **防丢提醒**：
> 你自写的 **Python 策略脚本（`app/strategies/scripts/`）**、**策略配置（任意层级 `strategy_configs.json`）** 和 **OpenScript 源码与运行配置（`app/strategies/openscript/`、`app/strategies/openscript_*.json`）** 已被重释放守卫保护，**不会被同步覆盖也不会被 `prune` 清理**。不过定期把重要策略与配置备份到 MiniApp 目录之外的本地文件夹，仍是防范误删、磁盘故障或手动重置目录的稳妥习惯。

## 1. 用户配置根与 MiniApp 根

### 1.1 用户配置根（`user_config_root`）

默认情况下（未设置隔离环境变量 `OPENBITFUN_USER_ROOT` 时），Windows 用户配置根为：

```text
%APPDATA%\openbitfun
```

例如 `C:\Users\<你的用户名>\AppData\Roaming\openbitfun`。如果这台机器做了目录联接（例如 `C:\Users\Administrator\AppData\Roaming\openbitfun` 指向 `G:\C_Link\Users\Administrator\AppData\Roaming\openbitfun`），两者是**同一个物理目录**。

用户配置根下的其他兄弟目录（如 `agents\`、`config\app.json`、其他内置 MiniApp 目录）与 OpenAlgo 无关，任何清理操作都**不能碰它们**。

### 1.2 OpenAlgo MiniApp 根

OpenAlgo MiniApp 的释放落点是所有 OpenBitFun / NSH 2.0 版本共享的用户配置目录，不是某个前端实例私有目录：

```text
<用户配置根>\data\miniapps\openalgo\
```

下文记为 **`<MiniApp根>`**。因为 `dataNamespace` 保持原生 `"openbitfun"`，无论你从哪个 OpenLVPA 安装实例启动，释放位置都是这里；「我们这次构建释放出来的 MiniApp」天然是该共享目录里的新版。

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
            ├── locales.json                  # 三语词表（约 14389 键，随释放写入）
            ├── openalgo-runtime.json         # 运行状态：instance_id, child_pid, supervisor_pid, port, job_name
            ├── python-path.txt               # 固定内容 python/python.exe
            ├── python\                       # 托管 Python 3.12 解释器与全部已装依赖（重释放全量同步）
            │   └── python.exe                # MCP stdio command 与启停脚本共用的解释器
            ├── logs\                         # 后端与 supervisor 日志（位于 MiniApp 根下，不在 app/ 内）
            │   ├── server.log                # Flask-SocketIO 后端子进程 stdout/stderr
            │   └── supervisor.log            # 后端 supervisor 进程日志
            └── source\                       # 宿主内置播种器写入的 ui.js / worker.js / style.css 等源文件
                ├── ui.js                     # 启动壳 + 内联 React bundle（远控与桌面同源）
                └── worker.js                 # 宿主 Node worker：http / ws / locales RPC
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

### 2.1 纠正旧文档最容易写错的五个路径事实

1. **主数据库是 `app\db\openalgo.db`，不是 `data\openalgo.db`**：
   `app\.env` 默认 `DATABASE_URL = 'sqlite:///db/openalgo.db'`，后端 cwd 为 `<MiniApp根>\app`，`_resolve_sqlite_path` 把相对 sqlite 路径解析到 `app/.env` 同级下的 `db/openalgo.db`。
2. **没有 `data\.env` 镜像/双保险机制，也没有 `data/openalgo.db` 迁移**：
   现行源码里没有「把 `app/db/openalgo.db` 迁移到 `data/openalgo.db`」或「`app/.env` 丢失后从 `data/.env` 自动恢复」的逻辑。`.env` 的真实位置是 **`<MiniApp根>\app\.env`**（不是 MiniApp 根下的 `.env`，也不是 `data\.env`）。它的安全性来自重释放时的合并保留（见第 3 节），而不是 `data/.env` 副本。升级/备份时请直接备份真实的 `app\.env`。
3. **`openalgo-runtime.json` 只有 `port`，没有 `proxy_port`**：
   文件字段精确为 `instance_id`、`child_pid`、`supervisor_pid`、`port`、`job_name` 五个。不存在 `proxy_port`，也没有 `18741` 首选端口或本地反向代理进程。
4. **1m 库在 `app\db\history_1m\`，不在 `data\history_1m\`**：
   `store.py` 与 `delta_est.py` 都由 `DATABASE_URL` 的 `db/openalgo.db` 推导出 `db/history_1m`（可用环境变量 `OPENALGO_1M_DIR` 覆盖）。因为默认落在 `app/db/` 内，正好受守卫保护保留。
5. **日志有两处位置，别混淆**：
   - 进程 stdout/stderr 日志：`<MiniApp根>\logs\server.log` 与 `<MiniApp根>\logs\supervisor.log`（MiniApp 根下，不在 `app/` 同步清理范围）；
   - OpenAlgo 业务与 Python 策略日志：`<MiniApp根>\app\log\` 与 `<MiniApp根>\app\log\strategies\`（`log` 在 `openalgo_user_path` 守卫保护目录清单内，重释放不覆盖也不清理；诊断日志仍建议按需导出留存）。

## 3. `.env` 密钥与数据库的绑定关系

### 3.1 三个关键密钥各管什么

`openalgo_start.py` 的 `ensure_keys()` 在启动时用 `load_dotenv(dotenv_path=app_dir / ".env", override=True)` 加载 `app\.env`，首次运行生成并写回以下密钥，随后注入进程环境变量：

| 键名 | 作用 |
|:--|:--|
| `APP_KEY` | Flask/应用签名与加密用途的应用主密钥（影响会话签名等） |
| `API_KEY_PEPPER` | API Key 哈希计算 pepper 与派生加密密钥的盐材料之一 |
| `FERNET_SALT` | 与 `API_KEY_PEPPER` 一起经 PBKDF2 派生 **Fernet 对称加密 key** 的盐 |

OpenAlgo 用由 `API_KEY_PEPPER` + `FERNET_SALT` 派生出的 Fernet key 加密 SQLite 数据库里的敏感密文列：**券商凭据（broker keys）、用户 API Key 加密副本、TOTP 等**。

### 3.2 为什么必须配对备份、绝不能单独换 `.env`

- 数据库 `app\db\openalgo.db` 里存的不是明文券商密钥，而是用上述 `app\.env` 中的 `API_KEY_PEPPER` 和 `FERNET_SALT` 派生密钥加密后的密文。
- **如果你只复制了 `openalgo.db` 却换了一个新的 `.env`（或重装了系统/重置目录导致首次启动生成了新的 `APP_KEY`/`API_KEY_PEPPER`/`FERNET_SALT`），数据库里原有的券商密钥、API Key 和 TOTP 密文将全部无法解密！**
- 同理，**绝不要手工修改 `app\.env` 里已有的 `API_KEY_PEPPER` 或 `FERNET_SALT` 值**去「修问题」。一旦改坏导致密文解不开，只能把 `app\.env` 恢复为备份原件（或重新到 Broker Configuration 和 `/apikey` 手工重录全部券商密钥与 API Key）。
- 正确做法：**把 `app\.env` 与整个 `app\db\` 目录作为一个不可分割的整体一起备份**。备份属于高度敏感材料，请放在本地安全位置或加密压缩保存，不要上传网盘公开分享或提交 Git。

## 4. 重释放机制与精确保留/清理清单（源码级）

### 4.1 什么时候触发重释放

内置 MiniApp 播种器（`builtin.rs` `should_seed_builtin_app`）比较两处值：

- 已落点 `<MiniApp根>\.builtin-manifest.json` 中记录的 `version` 和 `hash`；
- 当前安装包内置 OpenAlgo 资产的 `version` 与 `builtin_content_hash`。

只有两者都一致才返回 `Skip` 跳过释放；任一不一致就执行释放更新（重写 `source/`、`python/` 同步、`app/` 同步清理、`.env` 合并、内置指标覆写，并更新 `.builtin-manifest.json`）。

若用户或工具对 MiniApp 设置了 `local_override`（本地定制覆盖标记），播种器返回 `PreservedLocalOverride` 而**保留你的本地修改不覆盖**，只记录有可更新版本。如果你发现「装了新版但界面没变」，除了 hash 未变被 Skip，也要检查是否被 `local_override` 保护（排查见 [故障排查](troubleshooting-and-faq.md)）。

计入 `builtin_content_hash` 的内容除原生 `meta.json`/html/css/`ui.js`/`worker.js` 外，种子补丁还额外计入 `openalgo_start.py`、`openalgo_stop.py`、`locales.json`、`sixiang.js`、`qiankun.js`。改种子前端 `entry.tsx` 会改变 `ui.js`，改词表会改变 `locales.json`，都会使 hash 改变。

### 4.2 `openalgo_user_path` 守卫与清理规则

`seed_openalgo_runtime` 对 `app/` 与 `python/` 的同步（`openalgo_sync_tree`）和清理（`openalgo_prune_stale`）共用同一个 `openalgo_user_path` 守卫：凡命中守卫的相对路径在两个函数中**同时直接跳过**，既不写入覆盖也不删除。相对 `app/` 的守卫规则精确为：

1. **保护目录前缀（按路径组件匹配，含其下全部内容）**：`db`、`data`、`log`、`logs`、`keys`、`strategies/scripts`、`strategies/openscript`、`strategies/indicators`。
2. **精确相对路径**：`saved_keys`、`storage.json`（位于 `app/` 第一层）。
3. **按文件名保护（转小写后比较，不限层级）**：`strategy_configs.json` 与 `.env`。
4. **`app/` 根级环境文件**：文件名以 `.env.` 或 `.env-` 开头（如 `.env.local`、`.env-prod`）。
5. **OpenScript 运行与调度配置**：位于 `app/strategies/` 下、文件名以 `openscript_` 开头且以 `.json` 结尾（含 `openscript_run_configs.json` 与 `openscript_runner_schedules.json`）。
6. **数据与日志后缀（任意层级，不区分大小写）**：`.db`、`.duckdb`、`.sqlite`、`.sqlite3`、`-wal`、`-shm`、`-journal`、`.log`。

未命中守卫的条目在重释放时按新版源正常同步覆盖，旧目录中新版源没有对应同名文件的条目会被 `prune` 删除（目录递归清空后也会被移除）。此外 `.env` 在同步后仍按下表做行级合并，`strategies/indicators/` 下的内置 `sixiang.js` 与 `qiankun.js` 每次强制覆写。

### 4.3 逐项去留对照表

| 相对 `<MiniApp根>` 的路径 | 重释放时的真实结果 | 你需要做什么 |
|:--|:--|:--|
| `app\.env` | **保留并合并**：同步与清理均跳过 `.env`；随后行级合并保留原有行，`API_KEY_PEPPER`/`FERNET_SALT`/`APP_KEY` 和自定义券商配置不变，删除旧 `FLASK_PORT` 行，替换/追加种子 `VALID_BROKERS`。若旧文件不存在则写入新 `.env` | 无需担心升级丢密钥；但仍须外部备份防误删目录 |
| `app\db\`（含 `openalgo.db`、`sandbox.db`、`history_1m\`） | **整目录保留**（守卫保护 `db`） | 1m 库与数据库升级不丢；仍需定期配对 `app\.env` 备份 |
| `app\data\` | **整目录保留**（守卫保护 `data`） | 用户数据与策略母本安全保留；也可作长期归档目录 |
| `app\keys\` | **整目录保留**（守卫保护 `keys`） | 证书/密钥文件安全 |
| `app\storage.json` 与 MiniApp 根 `storage.json` | **保留**（`app\storage.json` 命中守卫；根 `storage.json` 不在 `app/` 同步清理范围） | 前端状态不丢 |
| `app\strategies\indicators\` | **整个目录豁免同步与清理**，自写其它 `.js` 指标不删；**但同名 `sixiang.js` 与 `qiankun.js` 每次强制覆写为种子内置版** | 自写指标留在该目录安全，但不要直接改内置同名文件而不留外部母本 |
| `app\strategies\scripts\`（自写 `.py` 策略） | **保留**（守卫保护 `strategies/scripts`），重释放既不覆盖也不清理自写脚本 | 留在原目录即可，仍建议定期备份到外部目录 |
| `app\strategies\strategy_configs.json`（Python 策略配置） | **保留**（守卫按文件名保护任意层级 `strategy_configs.json`） | 配置重释放不丢，重要配置建议外部备份 |
| `app\strategies\openscript\` 与 `app\strategies\openscript_*.json` | **保留**（守卫保护 `strategies/openscript` 目录及 `strategies/` 下 `openscript_*.json`） | 源码与运行/调度配置均保留，重要配置建议备份 |
| `app\log\`、`app\logs\` 与其他未命中守卫的 `app\` 自定义文件/目录 | `app\log\`、`app\logs\` **受守卫保护保留**；其他未命中守卫的条目若新版源没有同名文件或需更新，会被同步覆盖或 `prune` 删除 | 自定义非保护文件请放 `app\data\` 等保护目录或外部 |
| `python\`（托管 Python） | 不在守卫保护目录内，与新版源全量同步并清理旧目录多余文件 | 不要往 `python\` 里手装临时包指望永久保留（升级会被清理）；额外需求请自建外部 venv 或放 `app\data` |
| MiniApp 根 `logs\` | 不在 `app/` 内，不受 `app/` prune 清理 | 后端运行崩溃日志在升级后仍可查 |
| 旧版残留私有旁路文件（如根下旧 `lvpa_data_server.py`） | 由 `seed_openalgo_runtime` 显式删除清理 | 正常清理，勿恢复私有旁路 |

## 5. 可操作的备份清单与步骤

### 5.1 升级/覆盖安装前必做备份

备份时建议先正常退出桌面 NSH / OpenAlgo MiniApp，让 SQLite 不在写入状态。备份目标目录必须在 MiniApp 目录之外（例如 `E:\openlvpa-backup\2025xxxx-001\` 或你自己的备份盘）。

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

> 说明：`app\db\` 内若包含很大的历史 1m 库与 `aggTrades` 归档，占用磁盘可能较大。上述命令会连历史库一起备份；若磁盘紧张且历史库可从公开行情源重新同步，你可以只备份核心库文件（停止后端后复制 `openalgo.db`、`sandbox.db` 及对应 `-wal`/`-shm` 文件）并单独备份 `app\.env`——但**绝不能只备份 `openalgo.db` 而不备份 `app\.env`**。

### 5.2 备份前检查清单

- [ ] 已正常关闭 OpenAlgo 正在运行的实盘策略或让 Agent 暂停自动交易。
- [ ] `$MiniRoot` 结尾确认为 `openalgo`，没有写错成 `...\openbitfun` 用户配置根。
- [ ] 备份目录位于 `data\miniapps\openalgo` **之外**（重释放/重置 MiniApp 时外部备份不会被波及）。
- [ ] 备份后抽查 `$Dest\app.env` 存在且非空、`$Dest\db\openalgo.db` 大小合理；自写策略文件在 `$Dest\app\strategies\scripts\` 下能找到。

## 6. 升级、回滚与重置边界

### 6.1 正常升级（推荐方式）

1. 按第 5 节完成外部备份。
2. 关闭正在运行的旧版 OpenLVPA 桌面端（并确认没有遗留本 MiniApp 的 `python.exe` 进程占用文件）。
3. 下载新版 `OpenLVPA-Desktop-<新版本>-windows-x64.exe` 并用 `SHA256SUMS` 核验哈希后运行 Inno Setup 覆盖安装（或按你自己的本地构建流程重新安装）。**不建议使用未接入 OpenLVPA 自有签名更新源的默认应用内自动更新**。
4. 启动桌面端，宿主检测到新版内置资产 `version`/`hash` 与 `.builtin-manifest.json` 不同，自动重释放：`.env` 自动合并保留密钥，守卫保护的数据库、自写策略脚本、OpenScript、策略配置与自定义指标均原样保留。
5. 核对升级后运行状态：
   - 在 `/python` 与 Scripts 界面确认自写策略、`strategy_configs.json` 与 `.oscript` 仍在且运行正常（正常无需从备份拷回，外部备份仅在异常丢失时兜底）；
   - 若之前配置了 OpenAlgo MCP，预置 `args` 不含端口或明文 Key，无需手改 `args`；后端端口变化会在 MiniApp 后端自启/重启完成后自动重连对齐，也可按 [OpenAlgo MCP](../agent/openalgo-mcp.md) 手动在 NSH MCP 设置重连 `openalgo`。

### 6.2 回滚边界与风险

- **程序回滚可以，数据库与密钥回滚有风险**：用旧版本安装包覆盖安装可回退程序与内置 MiniApp 代码，但新版运行期间如果对 SQLite 做过 schema 迁移或写入了新格式数据，旧版代码可能不兼容新库表结构。
- **回滚前务必保留完整快照**：不要在回滚时把 `.env` 换成更老但密钥对不上的副本，导致数据库密文解不开。正确做法是回滚时恢复**同一时间点配对备份的 `app\.env` + `app\db\`**（一致性快照），使代码与数据库格式一起回到过去。
- 回滚前停止所有策略与后端进程，备份当前目录后再操作。

### 6.3 彻底重置单个 OpenAlgo MiniApp（安全做法）

只有当数据库损坏、密钥彻底丢失（既有密文无法解密）且你决定清空重来，或者需要彻底重建干净环境时才执行重置。

**重置边界铁律**：

- **只准删除 `<用户配置根>\data\miniapps\openalgo` 这一个目录**。
- **绝不动** 同一用户配置根下的 `agents\`（你的 Agent 军团配置）、`config\`（模型与 MCP 配置）、`data\miniapps\` 下其他 MiniApp，更不要顺手删整个 `%APPDATA%\openbitfun` 或 `G:\C_Link`。
- **绝不用宽匹配清理磁盘**：该目录里的 `app\db\history_1m\` 可能有几十 GB（例如实测可达 50GB 量级）辛苦积累的行情历史，一旦删除不可恢复。删之前先看清楚大小并确认已备份！

安全重置步骤：

1. 关闭 OpenLVPA 桌面端，确认属于该 MiniApp 的 `python.exe` 进程已全部退出（辨认方法见 [故障排查](troubleshooting-and-faq.md)）。
2. 按第 5 节把想保留的数据备份到外部目录（尤其确认是否保留 1m 历史库 `app\db\history_1m\`）。
3. 用明确指向 `openalgo` 子目录的 PowerShell 删除（带路径尾部校验防手滑）：

   ```powershell
   $Target = Join-Path $env:APPDATA 'openbitfun\data\miniapps\openalgo'
   if ((Split-Path $Target -Parent) -notlike '*\data\miniapps' -or (Split-Path $Target -Leaf) -ne 'openalgo') {
     throw "拒绝执行：路径不是精确的 data\miniapps\openalgo"
   }
   if (Test-Path -LiteralPath $Target) {
     Remove-Item -LiteralPath $Target -Recurse -Force
   }
   ```

4. 重新启动桌面端并打开「空间」→ OpenAlgo 算法交易，宿主会从安装包资源重新释放一个全新的干净 MiniApp（自动生成新 `.env` 与 `openalgo.db`）。之后按 [首次运行](../getting-started/first-run-and-apikey.md) 重新 `/setup` 建号、配券商、生成 API Key，并更新 MCP 配置里的 API Key 与端口。

## 常见卡点与下一步

- 升级后发现策略脚本不见了：守卫保护目录内的自写策略不会被重释放清理，请按第 4.3 节核对该文件是否位于保护路径（只有未命中守卫且新版源无同名文件的条目才可能被 `prune` 清理），或是否被手工误删/执行过整目录重置；可从外部备份恢复。
- 重启后提示券商凭据或 API Key 失效、需要重新登录：若近期替换或重生成过 `app\.env` 中的 `API_KEY_PEPPER`/`FERNET_SALT`，旧密文已无法解密，恢复备份的 `app\.env` 或在 Broker Configuration 重新录入密钥。
- 下一步：遇到其他启动、端口、释放异常请查 [故障排查与 FAQ](troubleshooting-and-faq.md)。
