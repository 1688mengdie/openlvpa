# 首次运行：OpenAlgo MiniApp、`/setup` 与 API Key

本篇带你完成从打开 OpenAlgo MiniApp、创建管理员账户、生成 API Key 到切换简体中文/繁体中文/英文的完整首启流程。

## 1. 打开 OpenAlgo MiniApp

### 1.1 从哪里打开

1. 启动 NSH 桌面端，在左侧主侧边栏点击「空间」（内置 MiniApp 列表）。
2. 在应用列表中找到 **OpenAlgo 算法交易**（英文：`OpenAlgo Algorithmic Trading`），点击卡片即可在内嵌视图打开；也可以通过卡片菜单在独立原生窗口中打开（方便多屏看盘）。
3. 若你经常看盘，可在卡片菜单中选择固定/置顶，或添加到系统启动器；以后从侧边栏快捷方式直接打开同一个 MiniApp。

### 1.2 首次打开时后台发生了什么（无需手工干预）

1. 宿主加载 `<MiniApp根>\source\worker.js` 启动 JS worker，并执行释放后的 `ui.js` 引导壳。
2. 引导壳通过 `window.app.shell.exec(['python/python.exe', 'openalgo_start.py'])` 调用 MiniApp 自带的托管 Python 启动后端，工作目录设为 MiniApp 根目录（后端进程内部再切到 `app/`）。
3. 后端是 Flask-SocketIO 服务，通过 `free_port()` 向操作系统申请一个 **127.0.0.1 上的动态空闲端口**（每次启动由 OS 分配，**不是固定 `18741`，没有本地 HTTP 反向代理，也没有 `proxy_port`**）。实际端口记录在 `<MiniApp根>\openalgo-runtime.json` 的 **`port`** 字段中。
4. 前端界面的 `/api/v1/*`、XHR、SSE、WebSocket 与指标数据请求全部由 `entry.tsx` 桥转换为 `window.app.call('http', ...)`，交给桌面宿主机上的 `worker.js` 代为访问 `127.0.0.1:<port>`，自动附带会话 Cookie 与 CSRF Token，并给未带 `apikey` 的 `POST /api/v1/*` 自动补当前会话的 `api_key`。

因此：
- **没有悬浮控制窗**：界面不会浮出「启动 OpenAlgo」「停止后端」悬浮窗，也不提供私开端口或私有 HTTP 服务。
- **窗口按钮原生唯一**：最小化、最大化、关闭均用 NSH 原生窗口按钮。
- **不要用固定端口访问**：不要照抄旧教程里的 `http://127.0.0.1:5000` 或 `http://127.0.0.1:18741`。在 MiniApp 界面内直接点击菜单与链接即可到达 `/setup`、`/broker`、`/apikey`、`/charts` 等页面。

## 2. `/setup` 创建管理员账户

全新释放的数据库没有账户，首次进入界面会自动显示创建账户页（对应上游路由 `/setup`，界面按钮通常为 **Create Account / 创建账户**）。若已建过账户则显示登录页。

按页面表单填写：

| 字段 | 要求 |
|:--|:--|
| Username（用户名） | 管理员登录名；OpenAlgo 是单用户部署，该账户控制整个实例与唯一活跃的券商会话 |
| Email（邮箱） | 管理员邮箱，按页面校验填写有效格式即可（本地实例不上传邮箱） |
| Password（密码） | **至少 8 个字符**，且必须同时包含**大写字母、小写字母、数字**，以及 `!@#$%^&*` 中的一个**特殊字符** |
| Confirm password（确认密码） | 与密码完全一致 |

点击创建账户后登录进入 Dashboard（仪表盘）。请妥善记住密码；不要把账户密码写进提示词或截图发给别人。

> 注意：OpenAlgo 的登录密码和 `/apikey` 生成的 API Key 是两回事，券商接口密钥又是第三套凭据。三者分别管理。

## 3. 选择并登录券商（快速指引）

1. 登录后进入 **Select Broker**（选择券商，内部路由 `/broker`），或打开顶栏/券商卡片的 **Broker Configuration**（`/broker/config`）先保存密钥。
2. 在搜索框输入券商名（如 `cntqsdk`、`cngm`、`binance` 或 `zerodha`），点卡片上的 **Configure** 填入该券商要求的字段并保存，再点 **Login with \<broker\>** 发起登录。
3. 登录必须在从 OpenAlgo 发起后 **10 分钟内**完成，且浏览器来源地址需一致；超时或链接被拦截需重新从 `/broker` 发起。
4. 登录成功后 Dashboard 能加载资金与合约主表即说明会话可用。一个 OpenAlgo 实例同一时间只连接**一个**券商交易会话，但可同时保存多个券商的密钥。

详细券商差异（掘金 `gmterm-serv`、天勤 `TqKq`/`TqAccount`、公共源与加密源）见 [券商与数据源全景](brokers-and-data.md)。

## 4. `/apikey` 生成 OpenAlgo API Key

1. 登录状态下打开个人资料菜单（Profile）中的 **API Key**，或直接点击界面内导航到 `/apikey`。
2. 若尚未生成过密钥，点击生成按钮；已生成则页面显示当前 64 位十六进制 API Key（由服务器生成 32 字节随机数并 hex 编码）。
3. 复制并保存到密码管理器或安全的本地笔记中。

API Key 的两个主要用途：

- **REST `/api/v1/*` 调用**：多数公开接口在 JSON 请求体中携带 `"apikey": "<64位密钥>"` 字段（不是统一靠 `Authorization` 头）。在 MiniApp 页面内调用时，`worker.js` 会自动补会话 `api_key`。
- **MCP stdio 连接参数**：预置配置的 `args` 只写 `mcpserver.py` 脚本路径（不传 Key 与 URL）。`mcpserver.py` 的无参启动补丁从 `<MiniApp根>/openalgo-runtime.json` 读取合法 `port` 拼出 `http://127.0.0.1:<port>`，并用 `app/.env` 密钥派生 Fernet 解密本地 sqlite 库中的真实 API Key；若显式传入完整 `sys.argv[1]`（Key）与 `sys.argv[2]`（`http://127.0.0.1:<port>`）两个位置参数则直接使用。完整 MCP 模板与排错见 [OpenAlgo MCP 配置](../agent/openalgo-mcp.md)。

### 安全与覆盖规则

- **重新生成即作废旧 Key**：每个用户只有一条当前有效记录，重新生成后旧 Key 立即无法通过鉴权。预置 MCP 不写明文 Key，由 `mcpserver.py` 无参启动补丁在每次进程启动时自动从本地数据库解密读取；轮换 Key 或完成建号取 Key 后，在原生 MCP 设置界面重连 `openalgo`（或重启宿主）即生效，无需手改 `args`。
- **订单模式（Order Mode）**：API Key 页面还可设置 `auto` 或 `semi_auto`：
  - `auto`：符合条件的请求立即进入当前生效的模拟（Analyzer）或实盘链路执行。
  - `semi_auto`：符合条件的实盘下单请求进入 **Action Center（操作中心）** 等待人工审批后才发单；`semi_auto` 下 API 也不能切换 Analyzer 开关，必须在已登录 UI 顶部手动切换。
- **永不外泄**：不要把 API Key 写进公开 Issue、仓库文件、截图或群聊；怀疑泄露立即到 `/apikey` 重新生成。

## 5. 切换简体中文 / 繁体中文 / 英文

OpenAlgo MiniApp 复用 OpenBitFun 内置 MiniApp 的**原生多语机制**，不注入第三方翻译脚本：

1. 在 NSH 主窗口打开 **设置 → 通用**，找到 **界面语言**（`settings.language.title`）。
2. 选择：
   - `简体中文`（`zh-CN`）
   - `繁體中文`（`zh-TW`）
   - `English`（`en-US`）
3. 宿主会把新的 locale 通过 `localeChange` 事件实时推入 MiniApp 窗口：MiniApp 侧通过 `window.app.onLocaleChange` 通知订阅者，`Host` 等组件以 `useSyncExternalStore` 订阅语言变化并触发重渲染（原地重渲染，**不重建根组件**，也不重启后端）。界面 JSX 显示文本在构建期经 Babel 插件 `miniappI18nPlugin` 编译为 `window.app.t(词条行对象, "<英文原文>")`，三语词条已内联在 `ui.js` 中，无需在运行时读取 `locales.json`。

词表位置与扩充方法见 [多语与词表扩展](../remote-i18n-ops/i18n.md)。

## 6. 黄金 5 分钟首启检查清单

按顺序逐项打勾，全部通过说明 MiniApp 运行链路正常：

- [ ] **MiniApp 卡片可见**：在「空间」中看到 OpenAlgo 算法交易并能正常打开。
- [ ] **后端健康启动**：首次进入显示创建账户或登录页，而不是启动失败错误；`<MiniApp根>\openalgo-runtime.json` 已生成且含 `port`。
- [ ] **建号与登录成功**：已在 `/setup` 创建符合复杂度要求的管理员账户并成功登录 Dashboard。
- [ ] **API Key 已生成**：在 `/apikey` 看到 64 位十六进制 Key，并已安全保存（未截进公开截图）。
- [ ] **三语切换生效**：在 NSH「设置 → 通用 → 界面语言」切换繁体或英文后，MiniApp 标题、卡片与界面主要文案随之切换。
- [ ] **行情握手可用**：选择一个免密公共源（如 `cnhistory` 或 `binance`）完成券商登录，合约搜索能返回结果。
- [ ] **确认处于安全模式**：开始任何下单尝试前先开启 Analyzer 模拟模式并核对 `Analyze` 徽标，Agent 侧 MCP 默认配置 `OPENALGO_MCP_READ_ONLY=1`。

## 常见卡点与下一步

- `/setup` 密码总提示不符合要求：检查长度是否满 8 位，是否同时包含大小写字母、数字和 `!@#$%^&*` 中的符号（不要用全角符号）。
- 页面一直停在加载或启动报错：查看 `<MiniApp根>\logs\server.log` 与 `<MiniApp根>\logs\supervisor.log`，对照 [故障排查与 FAQ](../remote-i18n-ops/troubleshooting-and-faq.md)。
- 下一步：
  - 配置行情与券商：[券商与数据源全景](brokers-and-data.md)
  - 连接 MCP 给 Agent 用：[OpenAlgo MCP 配置](../agent/openalgo-mcp.md)

- [免责声明](../../DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
