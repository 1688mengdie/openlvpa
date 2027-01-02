# 首次运行：OpenAlgo MiniApp、`/setup` 与 API Key

本篇说明从打开 OpenAlgo MiniApp、创建管理员账户、生成 API Key 到切换简体中文/繁体中文/英文的完整首启流程。

## 1. 打开 OpenAlgo MiniApp

### 1.1 从哪里打开

1. 启动 NSH 桌面端，在左侧主侧边栏点击「空间」（内置 MiniApp 列表）。
2. 在应用列表中找到 **OpenAlgo 算法交易**（英文：`OpenAlgo Algorithmic Trading`），点击卡片即可在内嵌视图打开；也可以通过卡片菜单在独立原生窗口中打开（便于多屏查看行情）。
3. 若需频繁查看行情，可在卡片菜单中选择固定/置顶或添加到系统启动器，之后从侧边栏快捷方式打开同一 MiniApp。

### 1.2 首次打开时的后台启动流程（无需手工干预）

1. 宿主加载 `<MiniApp根>\source\worker.js` 启动 JS worker，并执行释放后的 `ui.js` 引导壳。
2. 引导壳通过 `window.app.shell.exec(['python/python.exe', 'openalgo_start.py'])` 调用 MiniApp 自带的托管 Python 启动后端，工作目录设为 MiniApp 根目录（后端进程内部再切到 `app/`）。
3. 后端是 Flask-SocketIO 服务，通过 `free_port()` 向操作系统申请一个 **127.0.0.1 上的动态空闲端口**（每次启动由 OS 分配，**不是固定 `18741`，没有本地 HTTP 反向代理，也没有 `proxy_port`**）。实际端口记录在 `<MiniApp根>\openalgo-runtime.json` 的 **`port`** 字段中。
4. 前端界面的 `/api/v1/*`、XHR、SSE、WebSocket 与指标数据请求全部由 `entry.tsx` 桥转换为 `window.app.call('http', ...)`，交给桌面宿主机上的 `worker.js` 代为访问 `127.0.0.1:<port>`，`worker.js` 的 `sendNative`/`makeHeaders` 自动附带会话 Cookie，并对非 GET/HEAD/OPTIONS 请求附带 `X-CSRFToken`（遇到 403 或 CSRF 400 时刷新 CSRF Token 并重试一次）；桥本身不注入 `apikey`，上游 `apiClient` 请求拦截器也只透传 `config`。请求所需的 `apikey` 由各业务调用点从 `useAuthStore.apiKey`（经 `/auth/session-status` 同步）显式携带。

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

点击创建账户后登录进入 Dashboard（仪表盘）。妥善保管密码；不要将账户密码写入提示词或截图外发。

> 注意：OpenAlgo 的登录密码和 `/apikey` 生成的 API Key 是两回事，券商接口密钥又是第三套凭据。三者分别管理。

## 3. 选择并登录券商（快速指引）

1. 登录后进入 **Select Broker**（选择券商，内部路由 `/broker`），或打开顶栏/券商卡片的 **Broker Configuration**（`/broker/config`）先保存密钥。
2. 在搜索框输入券商名（如 `cntqsdk`、`cngm`、`binance` 或 `zerodha`），点卡片上的 **Configure** 填入该券商要求的字段并保存，再点 **Login with \<broker\>** 发起登录。
3. 登录必须在从 OpenAlgo 发起后 **10 分钟内**完成，且浏览器来源地址需一致；超时或链接被拦截需重新从 `/broker` 发起。
4. 登录成功后 Dashboard 能加载资金与合约主表即说明会话可用。一个 OpenAlgo 实例同一时间只连接**一个**券商交易会话，但可同时保存多个券商的密钥。

详细券商差异（掘金 `gmterm-serv`、天勤 `TqKq`/`TqAccount`、公共源与加密源）见 [券商与数据源全景](brokers-and-data.md)。

## 4. `/apikey` 查看与生成 OpenAlgo API Key

1. 在 `/setup` 创建管理员账户时，上游 `blueprints/core.py` `setup()` 已自动调用 `upsert_api_key` 为管理员生成平台 API Key（64 位十六进制字符串，由 32 字节安全随机数 hex 编码），无需额外手工生成即可使用。
2. 登录状态下打开个人资料菜单（Profile）中的 **API Key**，或直接导航到 `/apikey` 页面，即可查看当前 Key 并点击复制。
3. 如怀疑泄露需要轮换，在该页面点击重新生成按钮。

API Key 的两个主要用途：

- **REST `/api/v1/*` 调用**：多数公开接口在 JSON 请求体中携带 `"apikey": "<64位密钥>"` 字段（不是统一靠 `Authorization` 头）。在 MiniApp 页面内，前端原生 `apiClient` 从 `useAuthStore.apiKey` 显式携带 `apikey`（`AuthSync`/`syncBrokerSession` 会从 `/auth/session-status` 同步会话 `api_key`），`worker.js` 桥不额外注入 `apikey`。
- **MCP stdio 连接参数**：预置配置的 `args` 为 `["<MiniApp根>/openalgo_start.py", "--mcp", "<MiniApp根>/app/mcp/mcpserver.py"]`（不含明文 Key 或端口）。每次拉起 MCP 进程时，启动包装器 `openalgo_start.py` 的 `run_mcp` 会从 `<MiniApp根>/openalgo-runtime.json` 的 `port` 与 `.env` `FLASK_PORT` 候选中探活后端取首个在线端口，并从环境变量 `OPENALGO_API_KEY`（预置 MCP `env` 已预留该项为空字符串，需你在 `/apikey` 复制 Key 后填入 `mcpServers.openalgo.env.OPENALGO_API_KEY`）读取平台 API Key，设置好 `sys.argv` 后同进程运行 100% 未修改的原生 `mcpserver.py`（原生 `mcpserver.py` 要求 `sys.argv[1]` 为 Key、`sys.argv[2]` 为 host URL，本身不读 `API_KEY` 环境变量；平台 API Key 也不在 `app/.env` 里，`.env` 存的是 `API_KEY_PEPPER`/`FERNET_SALT` 等数据库加密密钥）。完整 MCP 模板与排错见 [OpenAlgo MCP 配置](../agent/openalgo-mcp.md)。

### 安全与覆盖规则

- **重新生成即作废旧 Key**：每个用户只有一条当前有效记录，重新生成后旧 Key 立即无法通过鉴权。预置 MCP 的 `env.OPENALGO_API_KEY` 默认为 `""` 待填，`run_mcp` 在每次 MCP 进程启动时读取该环境变量传入原生 `argv[1]`（不放进 `args` 命令行、不私解密钥库）；完成建号取 Key 或轮换 Key 后，需把新 Key 更新到 MCP 配置的 `mcpServers.openalgo.env.OPENALGO_API_KEY` 并在原生 MCP 设置界面重连 `openalgo` 才生效。
- **订单模式（Order Mode）**：API Key 页面还可设置 `auto` 或 `semi_auto`：
  - `auto`：符合条件的请求立即进入当前生效的模拟（Analyzer）或实盘链路执行。
  - `semi_auto`：符合条件的实盘下单请求进入 **Action Center（操作中心）** 等待人工审批后才发单；`semi_auto` 下 API 也不能切换 Analyzer 开关，必须在已登录 UI 顶部手动切换。
- **保密要求**：不得将 API Key 写进公开 Issue、仓库文件、截图或群聊；怀疑泄露立即到 `/apikey` 重新生成。

## 5. 切换简体中文 / 繁体中文 / 英文

OpenAlgo MiniApp 复用 OpenBitFun 内置 MiniApp 的**原生多语机制**（宿主桥 `window.app.locale`、`window.app.on('localeChange', cb)` / `window.app.off('localeChange', cb)` 与 `meta.json` `i18n.locales`），不注入运行时 DOM 翻译脚本：

1. 在 NSH 主窗口打开 **设置 → 通用**，找到 **界面语言**（`settings.language.title`）。
2. 选择：
   - `简体中文`（`zh-CN`）
   - `繁體中文`（`zh-TW`）
   - `English`（`en-US`）
3. 宿主 `src/nsh-ui/src/spaceFrame.ts` 的 `SpaceFrameSession` 通过模块级 `liveSpaceSessions` 集合与单一 `effect` 监听 `currentLocale()`，向所有存活 MiniApp 会话推送 `localeChange` 事件（`pageLoaded` 就绪与 `openbitfun/request-locale` 时也会回应当前 locale）。
4. MiniApp 壳层入口 `scripts/openalgo-miniapp-entry.tsx` 直接导入由种子 `locales.json` 生成的临时模块 `.miniapp-locales-data`（词表共 14,472 键，含 `en-US`/`zh-CN`/`zh-TW`），词表随单文件入口内联打包进 `ui.js`，运行期不读取独立的 `locales.json` 文件（用户释放目录根也不写入该文件）。壳层 `t(key, values?)` 先调用宿主原生 `window.app.t(ROWS[key], key)` 查词（传入 `values` 时用单次正则 `replace(/\{(\d+)\}/g, ...)` 一次性替换 `{0}`、`{1}`…，不做循环 `split`/`join` 二次替换），宿主 `window.app.t` 回退顺序为：当前 locale 精确命中 `table[_locale]` → `_locale` 以 `zh` 开头时回退 `zh-CN`（`zh-TW` 已在前一步精确命中）→ `en-US` → `zh-CN` → 词表行首个值 → `fallback`（壳层传入英文 key）。壳层根组件 `Host` 在挂载时用一次 `useEffect` 以 `window.app.on('localeChange', cb)` 订阅并在卸载时 `window.app.off('localeChange', cb)` 退订，语言变化时回调更新组件内 locale state 触发壳层原地重渲染（不重建根组件 key、不重建 iframe、不重启后端）。多语覆盖壳层（文档与免责声明入口、后端状态与连接提示横幅等）与构建期经 `miniappI18nPlugin` 转换的业务展示位：插件处理 `<frontend>/src` 下非测试 `.ts` 与 `.tsx` 文件（排除 `.test`/`.spec`/`.bench`），在函数组件归属内按展示属性名集合（`label`/`title`/`placeholder`/`aria-label`/`description` 等，JSX 属性含 `description`）转换 JSX 展示属性、JSX 子文本与表达式容器中的展示分支及 `{0}` 模板字符串（模板调 `t(key, [args])` 插值），并把 17 个对象展示键（`label`/`title`/`subtitle`/`caption`/`heading`/`hint`/`placeholder`/`sub`/`tooltip`/`footnote`/`text`/`content`/`body`/`message`/`header`/`emptyText`/`confirmText`）及满足 `descOk` 条件的 UI `description` 对象键（无 `params`/`properties`/`schema`/`name`/`prompt`/`systemPrompt`/`instructions` 兄弟键、非无 `label` 的 JSON-schema 节点、不在 `/src/lib/agent/` 或 `/src/components/agent/viz/`）改成读取时调普通 `t` 的 getter，另转换 `toast`/`alert` 首参。非组件归属的模块顶层 JSX（`JSXText`、子节点 `JSXExpressionContainer` 与展示属性）与 class 组件 `render` 内 JSX 不转换，保留上游原文。函数组件内 JSX 转换点注入一次 `useT()`（内部 `useContext(LocaleContext)`）触发组件随 `Host` 的 `<LocaleContext.Provider value={{ locale, t }}>` 原地重渲染，Context 更新穿透 `React.memo`，不卸载重挂 `<App />`、保留路由与局部 state；对象 getter 与非组件 `toast`/`alert` 用模块级普通 `t`（读取或触发时求值），不注入 hook。业务枚举与逻辑位置不改写（`'BUY'`/`'SELL'`/`'LIMIT'`/`'MARKET'`/`'NRML'`、`value`/`status`/`type`/`side` 等属性、比较表达式两侧、三元 `test`、`SwitchCase.test`、TS 类型等保持原样）；歧义词按精确语境消歧——`Open`/`Close` 仅在兄弟 `value`/`get` 引用精确 `open`/`close` 或兄弟 `id` 为 `'open'`/`'close'` 的 `label` 字段（及 `Open` 在同组含 `high`/`low`/`ltp` 的价格 `<SelectItem>`）翻译（未成交订单 `Open`、订单状态 `Open`、按钮/动作裸 `Open`/`Close` 保留英文），`Low`/`High` 在带 `hint` 或兄弟 `value` 为 `low`/`medium`/`high` 的推理档位项保留英文（OHLC 行情 `label` 正常翻译），`Day`/`Week`/`Month`/`Year` 仅在 `value` 为 `D`/`W`/`M`/`Y` 的 `label` 或 `<SelectItem>` 周期位翻译（日历、节假日、表头等其它位置保留英文）；按钮/链接内的裸 `Change`、与字符串比较字面量同值的对象标签值（如 `column.label === 'Chg'`）保持原样。

词表位置与扩充方法见 [多语与词表扩展](../remote-i18n-ops/i18n.md)。

## 6. 首启检查清单

按顺序逐项打勾，全部通过说明 MiniApp 运行链路正常：

- [ ] **MiniApp 卡片可见**：在「空间」中看到 OpenAlgo 算法交易并能正常打开。
- [ ] **后端健康启动**：首次进入显示创建账户或登录页，而不是启动失败错误；`<MiniApp根>\openalgo-runtime.json` 已生成且含 `port`。
- [ ] **建号与登录成功**：已在 `/setup` 创建符合复杂度要求的管理员账户并成功登录 Dashboard。
- [ ] **API Key 已生成**：在 `/apikey` 看到 64 位十六进制 Key，并已安全保存（未截进公开截图）。
- [ ] **三语切换生效**：在 NSH「设置 → 通用 → 界面语言」切换繁体或英文后，MiniApp 标题、卡片与界面主要文案随之切换。
- [ ] **行情握手可用**：选择一个免密公共源（如 `cnhistory` 或 `binance`）完成券商登录，合约搜索能返回结果。
- [ ] **确认处于安全模式**：开始任何下单尝试前先开启 Analyzer 模拟模式并核对 `Analyze` 徽标，Agent 侧 MCP 默认配置 `OPENALGO_MCP_READ_ONLY=1`。

## 常见问题与后续步骤

- `/setup` 密码提示不符合要求：检查长度是否满 8 位，是否同时包含大小写字母、数字和 `!@#$%^&*` 中的符号（不要用全角符号）。
- 页面一直停在加载或启动报错：查看 `<MiniApp根>\logs\server.log` 与 `<MiniApp根>\logs\supervisor.log`，对照 [故障排查与 FAQ](../remote-i18n-ops/troubleshooting-and-faq.md)。
- 下一步：
  - 配置行情与券商：[券商与数据源全景](brokers-and-data.md)
  - 连接 MCP 给 Agent 用：[OpenAlgo MCP 配置](../agent/openalgo-mcp.md)

- [免责声明](../../DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
