# 安装与首次启动导览

本指南说明 OpenLVPA `0.0.1` Windows 桌面版的系统要求、下载核验、安装与 NSH 主界面导览。OpenLVPA 是社区/第三方维护的多 Agent 协同量化交易开源软件汉化整合包（基于 OpenBitFun（NSH 2.0.0 内核）与 OpenAlgo 的开源汉化与整合发行包），不是上游官方发行版；桌面宿主与会话能力继承自 OpenBitFun，量化接口与策略能力继承自 OpenAlgo，安装包内已自带托管 Python 运行时与 OpenAlgo 全部依赖，用户不需要预装 Python、Node.js 或 uv。

## 1. 系统要求

| 项目 | 最低要求 | 推荐配置与说明 |
|:--|:--|:--|
| 操作系统 | Windows 10 64 位（x64） | Windows 11 64 位（x64）；首版仅发布 Windows x64 安装包 |
| WebView 运行时 | Microsoft Edge WebView2 Runtime | Windows 10/11 通常已内置；若启动报缺少 WebView2，从微软官方 Evergreen Bootstrapper 安装即可 |
| CPU / 内存 | 4 核 CPU / 8 GB 内存 | 8 核 CPU / 16 GB 及以上（多 Agent 会话、前端 WebView 与 OpenAlgo 后端并行） |
| 磁盘空间 | 系统盘与数据盘合计预留 30 GB 可用空间 | 长期积累 1m 历史、OI 与逐笔 `aggTrades` 建议预留 100 GB 以上 SSD 空间 |
| 网络 | 可访问券商/行情源与模型 API | 使用掘金需本机运行掘金终端；部分海外行情源需网络可达 |
| 代码签名 | 安装包未做 Authenticode 代码签名 | 必须先核对 `SHA256SUMS` 再运行（见下文与核验专篇） |

注意：本地 1m 同步线程带有磁盘安全闸（环境变量 `OPENALGO_MIN_FREE_GB`，默认 `20` GiB）。当目标盘剩余空间低于该阈值时，同步会自动暂停并在日志中告警，不会把磁盘写满。

## 2. 下载与 SHA256 核验

1. 从 OpenLVPA 整合包发布仓（社区维护）`https://github.com/1688mengdie/openlvpa` 的 Releases 页面，下载 `v0.0.1` 对应的两个文件：
   - 安装包：`OpenLVPA-Desktop-0.0.1-windows-x64.exe`（Inno Setup 安装程序）
   - 校验清单：`SHA256SUMS`
2. 将两个文件放在同一个本地目录，在该目录打开 Windows PowerShell，执行：

   ```powershell
   Get-FileHash .\OpenLVPA-Desktop-0.0.1-windows-x64.exe -Algorithm SHA256
   Get-Content .\SHA256SUMS
   ```

3. 确认 `Get-FileHash` 输出的 `Hash` 与 `SHA256SUMS` 中 `OpenLVPA-Desktop-0.0.1-windows-x64.exe` 对应的 64 位十六进制值完全一致（不区分大小写）。**不一致时绝不要运行安装包**，删除后从官方 Release 重新下载。

完整的格式说明、自动比对命令与英文版步骤见 [下载文件核验（中文）](../releasing/verify-downloads.zh-CN.md)。

## 3. SmartScreen 提示与安装步骤

本发行安装包**未做 Authenticode 代码签名**，Windows SmartScreen 可能弹出「Windows 已保护你的电脑 / 未知发布者」提示。这只代表缺少代码签名信誉，不代表文件被篡改；前提是第 2 步 SHA256 已与官方 `SHA256SUMS` 核对一致。

在哈希匹配的前提下继续安装：

1. 在 SmartScreen 页面点击「更多信息」，确认显示的当前文件名为 `OpenLVPA-Desktop-0.0.1-windows-x64.exe`。
2. 点击「仍要运行」。
3. 在 Inno Setup 安装向导中按提示选择安装目录。默认安装位置为 `%LOCALAPPDATA%\Programs\OpenLVPA\`（若向导显示自定义目录则以向导为准）。
4. 安装向导可创建桌面快捷方式，完成后直接启动，或从桌面/开始菜单启动。

**快捷方式图标与名称说明**：本版桌面与开始菜单快捷方式名为 `OpenLVPA`（`OpenLVPA.lnk`），图标取自安装目录 `nsh\icon.ico`；主程序 `openbitfun-desktop.exe` 本身不内嵌 `.ico` 资源，手动指向 exe 创建的快捷方式或指向 exe 的卸载项显示默认图标属上游原生行为。若曾安装/卸载旧目录（如旧测试隔离目录或旧路径）后桌面图标变空白或打开报错，是残留 `.lnk` 指向已删除目录或 `IconLocation` 失效，删除该残留快捷方式后用当前版本开始菜单项重新创建即可；任务栏已固定图标不会被安装器自动刷新，换路径重装后先取消任务栏固定再重新固定。

安装目录内的主可执行文件名为 `openbitfun-desktop.exe`（继承原生二进制标识，不改名）。安装包旁边的 `resources\miniapps\openalgo\` 目录包含托管 `python\python.exe`、OpenAlgo 运行代码与前端资源，首次释放时由宿主拷入用户配置目录。

> 安全提醒：如果 SmartScreen 提示的文件名与预期不符、或者你下载的是他人转发的压缩包/修改版 exe，即使界面允许继续运行也不要安装。

## 4. 版本号说明：OpenLVPA `0.0.1` 与 NSH `2.0.0`

- **OpenLVPA `0.0.1`** 是 OpenLVPA 汉化整合包的首个 beta 预发布版本（GitHub Release 以 `--prerelease` 发布，不设为 Latest 正式版）（区别于上游 OpenBitFun 的 NSH `2.0.0` 与 OpenAlgo 自身版本），GitHub tag 为 `v0.0.1`，安装包名、发行版本字段（`package.json`、Cargo workspace `version`、`nsh.json` `version`）与文档统一为 `0.0.1`。
- **NSH `2.0.0`** 是宿主桌面框架（OpenBitFun NSH 原生桌面内核）的基线版本。OpenLVPA `0.0.1` 建立在 NSH `2.0.0` 内核之上，并在其上合成 CodeBuddy/Qoder 适配、派发枚举扩展与 OpenAlgo 内置 MiniApp 定制。
- 为避免破坏原生引用与共享用户配置目录，窗口标题、内部 crate 名、二进制名（`openbitfun-desktop`）、NSH app id（`com.openbitfun.desktop`）与 `dataNamespace`（`openbitfun`）保持原生继承不变。因此窗口标题或系统应用信息里看到 `OpenBitFun` 属于预期现象，发行版本号以 `0.0.1` 为准。

**共享 AppId 卸载项与任务栏混组说明**：本安装包继承上游 Inno `AppId`（`com.openbitfun.desktop`），Windows「应用和功能 / 卸载」注册项 `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\{com.openbitfun.desktop}_is1` 与上游 OpenBitFun 2.x 桌面安装版为同一个。不建议与上游安装版同时混装在同一台机器后交叉卸载：后安装的一方会接管该 AppId 登记的卸载入口与卸载图标指向，卸载时会运行当前登记的卸载器并执行原生远控服务撤销/移除步骤（`openbitfun-rd-service.exe --revoke` / `--remove`）。本版快捷方式 `OpenLVPA.lnk` 与上游 `OpenBitFun.lnk` 文件名不同、互不覆盖，但两者运行时窗口 AppUserModelID 同为 `com.openbitfun.desktop`（快捷方式本身不写 AUMID），若同时运行会在任务栏归入同一组。用户配置目录始终固定共享 `%APPDATA%\openbitfun`（`path_manager.rs` 由 `data_namespace()` 决定，与 `bundleId`/AppId 无关，MiniApp 释放落点也共用此根）。卸载器本身不删用户数据目录，卸载或清理残留时请妥善备份，勿在清理时误删该目录（其中含个人数据库、`.env` 与密钥）。

## 5. 安装与启动后首次落地位置

启动 NSH 桌面端后，宿主会把内置 OpenAlgo MiniApp 释放到用户配置根下的固定目录：

- 默认用户配置根：`%APPDATA%\openbitfun`（本机若做了目录联接，如 `G:\C_Link\...`，仍是同一个物理落点）
- OpenAlgo MiniApp 落点：`%APPDATA%\openbitfun\data\miniapps\openalgo\`

释放完成后该目录内有独立的 `python\`、`app\`、`openalgo_start.py`、`openalgo_stop.py`、`seed-stamp.json` 等，之后运行不依赖安装包源码目录，也不依赖系统 Python。词表已在构建期内联进 `ui.js`，用户释放目录根没有 `locales.json`（旧版残留的根级 `locales.json` 会在运行时同步时被清理）。

## 6. NSH 首启界面导览（真实界面名称）

NSH 桌面端采用原生窗口与侧边导航栏结构，常用入口如下（以简体中文界面为例）：

| 界面位置 | 真实名称 | 用途 |
|:--|:--|:--|
| 主侧边导航 | 会话 | 打开与管理 Agent 会话，选择工作区、模型和会话模式（如 Standard、Ultimate、Creative、Minimal） |
| 主侧边导航 | 空间 | 内置与已安装 MiniApp 的入口（对应 `nav.spaces`「空间」，内部含应用 Apps 与市场 Market 视图） |
| 空间卡片列表 | OpenAlgo 算法交易 | OpenAlgo MiniApp 卡片（繁体显示「OpenAlgo 演算法交易」，英文显示「OpenAlgo Algorithmic Trading」） |
| 设置 → 通用 | 通用 → 界面语言 | 切换 `zh-CN`（简体中文）、`zh-TW`（繁體中文）、`en-US`（English），实时生效 |
| 设置 → 模型与模型池 | 模型 | 配置模型供应商 API Key、基础 URL、模型列表与默认模型 |
| 设置 → MCP | MCP 服务器 | 查看、编辑与启动/重连 MCP 服务器，支持表单与 JSON 视图编辑 |
| 设置 → 账号 / 设备与聊天应用 | 设备与聊天应用 | 查看已连接设备、「浏览器与已配对设备」卡片与手机/浏览器远控入口 |

OpenAlgo 界面本身没有悬浮的「启动 OpenAlgo」「停止后端」控制窗，窗口右上角最小化、最大化与关闭按钮均使用 NSH 原生窗口按钮，不会重复注入第二套。

## 7. 关于应用内自动更新

本首版本地默认构建未接入 OpenLVPA 自有更新服务器与签名密钥，编译默认的更新检查端点仍指向上游 OpenBitFun 发布源。**不建议依赖应用内自动更新覆盖安装 OpenLVPA**；升级时请手动从 OpenLVPA GitHub Release 下载新版安装包、核对 `SHA256SUMS` 后覆盖安装。覆盖安装不会删除你的用户配置目录，重释放保留规则见 [目录与备份](../remote-i18n-ops/directories-and-backup.md)。

## 常见卡点与下一步

- SmartScreen 拦截或哈希不一致：先看 [下载核验说明](../releasing/verify-downloads.zh-CN.md)；若官方 `SHA256SUMS` 与你的计算值不同，停止安装并到仓库 Issue 反馈（不要附安装包之外的敏感信息）。
- 打开空间后看不到 OpenAlgo 卡片或显示旧版：检查 `%APPDATA%\openbitfun\data\miniapps\openalgo` 是否被其它版本占用或 `local_override` 标记保留，详见 [故障排查与 FAQ](../remote-i18n-ops/troubleshooting-and-faq.md)。
- 下一步：阅读 [首次运行、建号与 API Key](first-run-and-apikey.md)，完成 `/setup` 建管理员、`/apikey` 生成 API Key 与三语切换。

- [免责声明](../../DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
