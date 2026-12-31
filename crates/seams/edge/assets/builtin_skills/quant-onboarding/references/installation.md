# 安装、更新与运行目录：上游方式与 OpenLVPA MiniApp 形态对照

> - 来源：`docs/userguide/04-installation/README.md` 与上游根目录 `INSTALL.md`
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/04-installation/README.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。文中「上游独立安装」仅供理解原理；OpenLVPA 用户日常使用不需要手动跑这些命令。

## 一、在 OpenLVPA 里你不需要手动安装 OpenAlgo

在 OpenLVPA 整合包中，OpenAlgo 作为内置 MiniApp 随安装包释放到用户配置目录，由 MiniApp 自己启动后端、NSH 2.0.0 前端启停界面：

- 默认释放目录（MiniApp 根）：`%APPDATA%\openbitfun\data\miniapps\openalgo\`
- 内置 Python 解释器：`<MiniApp根>\python\python.exe`（绿色内置运行时，不依赖系统全局 Python）
- 后端代码目录：`<MiniApp根>\app\`
- 数据库与运行状态：`<MiniApp根>\app\db\openalgo.db`、`<MiniApp根>\openalgo-runtime.json`
- 环境密钥文件：`<MiniApp根>\app\.env`（没有根目录 `.env` 或 `data\.env`）
- 实际 HTTP 端口：读 `<MiniApp根>\openalgo-runtime.json` 的 **`port`** 字段（默认基准可能冲突顺延，不要写死 `5000` 或任何固定端口）。

**首次使用步骤**：在 OpenBitFun 中打开 OpenAlgo MiniApp → 等后端自启并加载界面 → 进入 `/setup` 建管理员 → `/apikey` 取 Key → 配置券商或数据源。

## 二、上游独立安装方式（背景知识，供对照）

上游官方面向独立部署提供了以下方式（在整合包内已由 MiniApp 托管取代，切勿在 `.lvpa` 或释放目录里随手执行这些脚本去「重装」覆盖现有数据）：

| 平台 | 上游一键命令（在目标父目录执行） |
|---|---|
| Windows 10+ | `irm https://openalgo.in/install.ps1 \| iex`（PowerShell） |
| macOS / Linux 桌面 | `curl -fsSL https://openalgo.in/install.sh \| bash` |
| Linux 服务器（自带域名） | `curl -fsSL https://openalgo.in/server.sh \| sudo bash` |

上游一键脚本做的事：自动装 Git 和 `uv`（Python 包/环境管理器）→ 克隆代码到 `openalgo` 目录 → `uv sync` 安装依赖 → 启动并打开 `http://127.0.0.1:5000`。上游独立版默认端口是 `5000`，而 OpenLVPA 整合包使用 `openalgo-runtime.json` 中的 `port`。

### 手动安装（上游开发/自托管参考）

```bash
git clone --filter=blob:none https://github.com/marketcalls/openalgo.git
cd openalgo
pip install uv
cp .sample.env .env   # Windows 用 copy .sample.env .env
uv run app.py
```

- 上游要求 Python **3.12 或更新**。
- `git clone --filter=blob:none` 是部分克隆（只按需拉取历史文件内容），完整历史约 280MB 可缩减到约 20MB 首拉体积；对升级、切 tag、回滚无影响。
- 首次启动会从 `.sample.env` 生成 `.env` 并随机生成安全密钥（`APP_KEY`、`API_KEY_PEPPER`、`FERNET_SALT`），把 `.env` 权限收紧为仅当前用户可读，且未设置券商时写入空占位。
- 如果数据库 `openalgo.db` 已存在而 `.env` 被删或换了新密钥，旧的加密券商 token/密码将无法解密——这就是为什么**备份必须连同 `.env` 与数据库一起备份**。

## 三、升级、备份与数据安全（重点）

上游独立安装脚本再次运行时会执行升级：把数据库备份到 `db/backup_<date>_<time>`、用 `git stash` 暂存本地改动、拉最新代码、更新依赖并迁移数据库；**不覆盖 `.env` 和数据库**。

在 OpenLVPA 中的日常运维纪律：

1. **绝不拆改密钥三件套与数据库的配对**：`app/.env` 中的 `API_KEY_PEPPER`、`FERNET_SALT`（以及 `APP_KEY`）与 `app/db/openalgo.db` 是一体的。密钥轮换或丢失会导致已保存的券商凭据无法解密。
2. **重释放保留边界**：重新释放 MiniApp 时，`app/strategies/` 整树、`app/db/`、`app/data/` 与 `app/.env` 均被同步守卫跳过保留（仅内置 `sixiang.js`、`qiankun.js` 会被覆写），重要脚本与配置仍建议外部备份防误删。
3. **不要在 MiniApp 目录里手动执行 `git pull` 或改上游源码**：MiniApp 释放后与种子源码解耦、可热更新，界面/指标类调整按内置 MiniApp 自定义机制进行；升级由整合包发行版统一承载。
4. **官方周边配套（上游生态说明）**：上游另有 OpenAlgo Desktop、FastScalper Desktop、Chrome 插件、Excel 加载项（通过实例地址 + API Key 连接已有实例）。注意 Excel 公式重算即可能触发下单，启用真实下单前务必确认计算设置。OpenLVPA 用户优先使用内置 MiniApp 界面。
