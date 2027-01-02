# 远控与多端访问：桌面 WebView、手机 App 与浏览器

本篇说明 OpenAlgo MiniApp 在 NSH 桌面 WebView 和手机/浏览器远控中打开同一实例且无需远端直连 `127.0.0.1`，并给出开启远控、跨端接力查看、外链打开与远控下单纪律的操作说明。

## 1. 核心机制：远端浏览器不直连 `http://127.0.0.1` 的原因

### 1.1 手机直连回环地址失败的原因

OpenAlgo 后端是一个跑在**桌面电脑**上的 Flask-SocketIO 服务（`openalgo_start.py` 用 `free_port()` 在桌面机 OS 上申请 `127.0.0.1` 动态空闲端口，默认监听 `127.0.0.1`，真实端口写入 `<MiniApp根>\openalgo-runtime.json` 的 `port` 字段）。

若远端手机浏览器直接请求 `http://127.0.0.1:<port>`，这个 `127.0.0.1` 指向**手机自身的回环网卡**，而不是桌面电脑——手机本机并没有监听该端口的 OpenAlgo 服务，连接必然被拒绝。同理，若为 MiniApp 编写固定端口的私有桥或本地代理，端口顺延或更换设备后也会失效，且不符合原生 MiniApp 机制。

### 1.2 本整合包继承上游的原生 `srcdoc` + `window.app` 桥链路

OpenAlgo MiniApp 完全使用 OpenBitFun 原生内置 MiniApp 的桥机制，没有私有 HTTP 服务、没有私有反向代理，也没有写死端口的私有窄桥：

```text
[桌面 WebView srcdoc 或 手机/浏览器远控页面]
        │  window.fetch('/api/v1/...') / XHR / EventSource / WebSocket
        ▼  被 entry.tsx 覆写拦截（回环/相对路径/ about: 请求）
window.app.call('http', params)   ← 宿主原生 RPC 桥（bridge_builder.rs）
        │  通过 NSH 会话/远控通道送到桌面宿主进程
        ▼
桌面宿主 Node worker（加载 <MiniApp根>/source/worker.js）
        │  rawFetch: fetch('http://127.0.0.1:<动态port>/api/v1/...')
        │  自动维护 Cookie jar、CSRF Token (X-CSRFToken) 重试、同源跳转
        │  apikey 由前端 apiClient 显式传 useAuthStore.apiKey（桥不注入 apikey）
        ▼
桌面机本机 Flask-SocketIO 后端（openalgo_start.py，监听 127.0.0.1:port）
```

关键源码事实（均经正读核实）：

- **请求拦截在 `entry.tsx`**：合成后内联进 `ui.js` 的前端 React bundle 覆写了 `window.fetch`（及 `BridgeXHR`、`BridgeEventSource`、`BridgeWebSocket`）。凡以 `/` 开头的相对路径、`about:` 或回环 host（`localhost`、`127.0.0.1` 等）的请求，全部改走 `window.app.call('http', params)`。非回环的外部网络请求才走原生 `fetch`。
- **认证参数显式传递**：前端 `apiClient` 与业务请求按上游原生方式从 `useAuthStore.apiKey` 显式带 `apikey`；`AuthSync`/`syncBrokerSession` 从 `/auth/session-status` 同步会话 `api_key` 到 store。`worker.js` 只负责维护会话 Cookie jar、`/auth/csrf-token` 与 `X-CSRFToken` 头（CSRF 失败自动重试 1 次）以及最多 3 跳的同源 30x 跟随（`redirect: 'manual'`，跨源 302 不跟随而是把 `location` 返回前端），不修改请求体里的 `apikey`。
- **代连在宿主 `worker.js`**：`worker.js` 的 `flaskPort()` 只读取 `<MiniApp根>/openalgo-runtime.json`，要求 `status === 'ready'`、`port` 为 `1..65535` 合法端口、`supervisor_pid` 与 `child_pid` 两个进程均存活且互不相同、系统 TCP 监听表中监听该端口的 PID 等于 `child_pid`，并请求 `http://127.0.0.1:<port>/health/status` 确认 HTTP 状态码为 `200` 或 `503` 且返回 JSON 的 `serviceId === 'openalgo'`（上游业务健康 `fail` 时也返回带 `serviceId` 的 503，仍属本实例存活）。全部通过后缓存 2000ms 并在回环代连，不回退 `.env` 的 `FLASK_PORT` 或默认端口，确保连的是本释放目录这个后端实例而不是其它独立安装或占端口的程序。
- **端口归桌面宿主解析**：远端页面从不读取或拼接桌面回环端口去自己连接，所以即便后端端口每次重启都变、或者端口顺延，桌面 `srcdoc` 与远端浏览器都照常工作。

## 2. 在 NSH 桌面与远控客户端中打开同一个 OpenAlgo MiniApp

### 2.1 桌面本机打开

1. 在桌面启动安装好的 OpenLVPA（主程序 `openbitfun-desktop.exe`，窗口标题继承原生 `OpenBitFun`）。
2. 在左侧主侧边栏点「空间」，点击 **OpenAlgo 算法交易** 卡片：
   - 默认在 NSH 内嵌 Space 视图打开（底层为原生 `srcdoc`/WebView 文档加 `window.app` 桥）；
   - 也可通过卡片菜单在独立原生次级窗口打开（由 `miniAppWindows.tsx` 承载，同样用原生窗口按钮，不重复注入最小化/最大化）。

### 2.2 开启手机 App 或浏览器远控

OpenLVPA `0.0.1` 继承 NSH 2.0 的舰队（fleet）设备模型与 OBP 浏览器/设备配对机制（上游 1.x 的旧 Peer Device Mode 界面在 NSH 2.0 已退役，旧 1.x 教程中的「Peer 模式」开关不适用）：

1. 确保运行 OpenLVPA 的桌面电脑保持开机、宿主前端正在运行，且 OpenAlgo MiniApp 后端已在桌面启动（首次释放后端自启在打开 MiniApp 时完成）。
2. 在桌面 NSH 打开 **设置 → 设备与聊天应用**（侧边栏也有「设备」入口 `nav.devices`）：
   - 若需允许其他设备控制本机，在设备页确认本机访问/控制权限处于开启状态（设备页「消息通道」等区域受「允许其他设备控制本机」开关控制）；
   - 在设备页下方的 **「浏览器与已配对设备」**（`devices.obp.title`）卡片中，可以查看局域网 WebUI / 本机回环地址（`loopbackUrl`），点击 **「在浏览器中打开」** 在本机浏览器验证 WebUI 是否可用。
3. **用手机 App 或远端浏览器连接**：
   - 若使用 NSH 配套手机客户端：在登录同一账号/同一设备网络环境下，在设备列表（「设备」或账号设备页）选择这台桌面电脑作为目标设备；或按桌面端「手机」连接入口显示的二维码/配对地址扫码连接。
   - 若使用远端浏览器：通过桌面端「浏览器与已配对设备」卡片提供或确认的局域网 WebUI 地址（同一局域网内）打开 NSH Web 界面并完成配对授权；非同一局域网访问需自行保证网络可达与安全通道（如自建加密组网或 VPN），**不要把未鉴权的 WebUI 端口直接暴露到公网**。
4. **打开同一个 OpenAlgo MiniApp 并接力查看**：
   - 在远控客户端的界面中同样进入「空间」→ **OpenAlgo 算法交易**（注意确认当前设备上下文选中的是**这台桌面电脑**，而不是手机本地或另一台离线设备）；
   - 远控打开的 MiniApp 连接的是桌面宿主上的同一个 `worker.js`、同一个后端端口和同一个 OpenAlgo 数据库会话（单用户实例）。桌面端已登录的券商会话、`/setup` 管理员账户、持仓与图表请求，在手机端进入同一 MiniApp 后读取的是同一后端状态。
   - 若在远控端要求登录 OpenAlgo，输入在 `/setup` 创建的管理员用户名与密码；Cookie 与 CSRF 处理由该远控连接对应的宿主 `worker.js` 会话维护。

## 3. 外链打开：`system.openExternal` 原生行为

OpenAlgo 原生界面里有官方论坛、GitHub 仓库等外部链接；OpenLVPA 还在界面右下角常驻「完整源码 (AGPL-3.0)」链接。外链处理统一走宿主原生接口：

- `entry.tsx` 提供 `openExternalUrl(raw)`，内部调用 **`window.app.system.openExternal(raw)`**（原生桥定义见 `bridge_builder.rs` 的 `window.app.system.openExternal`）。
- 前端同时覆写了 `window.open`，并在 `document` 上注册了**捕获阶段**的 `<a href>` 点击监听：遇到 `http(s)` 外链一律拦截默认跳转并交给 `openExternalUrl`。
- 具体表现：
  - **桌面 WebView / 独立 MiniApp 窗口**：外链通过宿主在操作系统的默认浏览器中打开，不会在 `srcdoc` 沙箱里被导航卡死。
  - **远控（手机 App / 远端浏览器）**：`openExternal` 属于控制端本地窗口/系统行为，由当前控制端设备尝试调起系统浏览器打开对应 URL（若客户端或浏览器安全策略限制自动弹窗，请允许当前页面打开新窗口/外链）。
- 链接指向约定：
  - 「完整源码 (AGPL-3.0)」→ `https://github.com/1688mengdie/openlvpa`（本仓库含合成补丁、MiniApp 定制源码与构建脚本，满足 AGPL 对应源码提供义务）。
  - 上游 OpenAlgo 官方论坛、GitHub（`https://github.com/marketcalls/openalgo`）等外链保持上游原样，不改写、不劫持到私有页。

### 3.1 外部 OAuth 在桌面与远控下的物理网络边界（重要）

部分外部券商使用 OAuth 跳转（浏览器跳券商授权页再回调 OpenAlgo `/callback`）。在 MiniApp `srcdoc` 沙箱里，第三方授权页与 OpenAlgo 回调可能分属不同源和 Cookie 容器，且 OpenAlgo 原生回调处理 `blueprints/brlogin.py` `_broker_callback` 严格校验当前会话的 `"user" in session` 与 pending `broker_login` nonce。为保证这两个校验在同一个 Cookie 容器内闭环，MiniApp 采用以下原生链路：

1. 在 `/broker` 点外部 OAuth 券商登录时，前端 `BrokerSelect.tsx` 的跳转被 `locationRewrites` 转为调用 `globalThis.__openalgoBrokerLoginUrl(started.url)` → `entry.tsx` `__openalgoOpenBrokerLogin`：相对路径或回环请求经桥 `fetch` 承接；一旦返回跨源外部 OAuth `Location`，`entry.tsx` 通过桥调用 `worker.js` 导出的 `backendInfo()` 取得 `{ baseUrl: "http://127.0.0.1:<port>" }`，再用 `window.app.system.openExternal(baseUrl + "/broker")` 在**系统浏览器顶层**打开后端原生 React `/broker` 页面（路由 `blueprints/react_app.py` `react_broker`）。
2. 在**系统浏览器**内登录 OpenAlgo（若该浏览器还没有 OpenAlgo 登录 session，先输入 `/setup` 创建的管理员用户名与密码登录）并再次点该券商的登录按钮：此时 OpenAlgo session、OAuth `state`/`broker_login` nonce 与回调 `/callback` 都在**同一个系统浏览器 Cookie 容器**内完成，券商 token 由上游 `handle_auth_success`/`upsert_auth` 加密写入数据库，不会遇到跨容器 403。
3. 回到 MiniApp 窗口后，会话同步由 `entry.tsx` 的 `bindActivateOnce`（监听宿主桥 `app.onActivate`）加窗口 `focus`/`visibilitychange`（≥30 秒节流，无后台 `setInterval` 轮询）触发 `resumeBrokerAfterReturn`：
   - 先 `GET /auth/session-status`：worker session 已登录则直接 `syncBrokerSession()` 更新 `useAuthStore`；
   - 若 worker session 未登录（`!authenticated`），**不盲目调用 `resume`**（避免触发接口限流），而是弹出可关闭轻提示，引导用户点击「登录以同步」在 MiniApp 内 `/login` 原生登录一次（上游 `blueprints/auth.py` `login()` 成功时会自动调用 `_try_resume_broker_session(username)` 把数据库中的券商 token 恢复到 session）；
   - 已认证但未绑定券商时，轻提示可在 MiniApp 内 `/broker` 页面或重新 `/login`（上游登录链 `_try_resume_broker_session`）完成同步；壳层不再自动 POST `/auth/broker/resume`、不维护 `externalLoginPending`。

**`system.openExternal` 的客户端执行位置决定了 loopback 可达性**：

- **桌面 WebView / 独立 MiniApp 窗口**：客户端就是运行后端的这台 Windows 电脑。`system.openExternal` 打开的 `http://127.0.0.1:<port>/broker` 指向本机后端，回环地址闭环成立。
- **手机 App / 远端浏览器远控**：`openExternal` 在**当前控制端（手机或远端电脑）**本机执行。手机系统浏览器打开 `http://127.0.0.1:<port>/broker` 时，`127.0.0.1` 指向的是**手机自身**，物理上访问不到桌面电脑上的后端端口；同样，券商 OAuth 授权完成后若回调地址配的是 `http://127.0.0.1:<port>/...`，浏览器回调也会回不到桌面电脑。这不是界面桥能跨网络改写的。

因此在远控端做外部 OAuth 有两种可行方式：

- **方式 A（推荐，免改网络配置，在宿主本机浏览器完成 OAuth 回调）**：外部券商 OAuth 回调（`blueprints/brlogin.py`）要求回调落在券商后台登记且后端可达的地址，并校验发起浏览器 session 中的 `"user"` 与 pending nonce。原生桥没有 `isRemote` 字段，`system.openExternal` 在远控下只会在控制端本机打开 `http://127.0.0.1:<port>/broker`，因此**不要**在远控手机/远端电脑浏览器里强点该链接走 OAuth（那会指向控制端自身 loopback）。正确操作：在**运行后端的宿主 Windows 电脑**上打开 OpenAlgo MiniApp 点券商登录（或直接在宿主本机默认浏览器访问 `http://127.0.0.1:<port>/broker`），由 `system.openExternal` 调起的宿主本机系统浏览器完成 OpenAlgo 登录、券商授权与 `127.0.0.1` OAuth 回调，券商 token 加密入库；随后回到手机/远端 MiniApp 界面点一次窗口或切回前台触发 `resumeBrokerAfterReturn`（若提示「登录以同步」则在 MiniApp `/login` 登录一次），由 `resumeBrokerAfterReturn` 检查 `/auth/session-status` 并调 `syncBrokerSession()`（或在 MiniApp 内 `/login` 登录，触发上游原生 `_try_resume_broker_session`）把已入库的券商 token 同步到当前会话，也可在 MiniApp 内路由跳 `/broker` 进入原生券商页；壳层不自动 POST `/auth/broker/resume`、不通过 `openExternal` 打开 loopback 地址，不伪造跨机跳转、不搬运 session cookie。
- **方式 B（需要在手机端直接走通 OAuth 跳转）**：让后端与回调地址都对手机网络可达——把 OpenAlgo 后端监听地址（`.env` 的 `FLASK_HOST_IP`，注意防火墙放行）和 `app/.env` 的 `HOST_SERVER` 配置为手机可达的局域网 IP 或域名（例如 `http://192.168.x.x:<port>`；修改 `app/.env` 后重启 OpenAlgo 后端生效，`align_host_env(port)` 在后端启动时会原子写回修正端口并保留非 loopback 的自定义 hostname（若显式设置 `REDIRECT_URL`，须为非 loopback 且端口与真实 `port` 匹配才会保留，否则由 `default_redirect_url(broker)` 按 `HOST_SERVER` 推导）。同时确保券商后台登记的回调 URL 与该可达地址一致，并从**能访问该局域网地址的那一侧系统浏览器**完成 OpenAlgo 登录与券商授权。切勿把未加反向代理鉴权与 HTTPS 的后端端口直接暴露到公网。

若当前环境仅具备 loopback 可达条件，建议直接使用不依赖外部浏览器跳转的站内直连券商方式（如 `cngm` 本机终端 token、`cntqsdk` 已保存账号密码、5 个免 key 公共源），同样完整可用。更多券商登录细节见 [券商与数据源说明](../getting-started/brokers-and-data.md)。

## 4. 实时行情与刷新在远控下的表现

- **行情轮询/历史刷新**：走 `window.app.call('http')` → 桌面 `worker.js` → 本机 Flask。实时性主要取决于两层：桌面后端与券商行情源之间的速度，以及手机/浏览器到桌面宿主的远控链路延迟。正常 Wi-Fi/局域网或稳定组网下，K 线、盘口和指标（四象/乾坤每 30 秒自动刷新一次）在手机端与桌面端看到同一后端数据。
- **WebSocket 与推送**：`worker.js` 支持 WebSocket 代理（仅允许回环地址，端口取 `WEBSOCKET_PORT`，默认 `8765`），由 worker 代为连接桌面本机 WebSocket 服务并通过 `rpcEmit('ws', ...)` 推送给页面。`BridgeEventSource` 同样通过桥转发事件流。如果手机切到后台被系统挂起浏览器/WebView，回到前台时页面会自动恢复轮询或重连；长时间挂起后报价未刷新时手动下拉/刷新 MiniApp 视图即可。
- **大图表与多窗格**：手机窄屏下 `/charts` 顶部工具栏可横向滚动，次要控件折叠为图标；底部栏和侧边栏自动适配移动端。远控流量消耗比纯文字会话高，移动网络下建议单图或少量指标看盘。

## 5. 远控下单安全纪律（手机/浏览器）

手机端屏幕较小、误触风险较高，且远控网络链路更长。在远控客户端进行与交易相关的操作时，须遵守以下纪律：

1. **默认只读 MCP**：桌面 `app.json` 的 MCP 配置默认写 `"OPENALGO_MCP_READ_ONLY": "1"`。这样在远控会话里指挥 Agent 分析行情时，Agent 根本看不到下单工具（仅 37 个只读工具）。不应为简化操作在远控会话中临时关闭只读。
2. **默认 Analyzer 模拟验证**：在手机上点击下单前，先确认顶部模式开关是 **`Analyze`** 徽标，并通过会话让 Agent 调用只读的 `analyzer_status` 复核一次。`analyzer_toggle` 是写工具，只读 MCP 模式下不可调用；切换模拟/实盘由用户本人在已登录 UI 上操作。
3. **实盘下单四要素逐项核对**：在手机上按 **Place Order** 前，逐一核对：
   - 合约代码与交易所（避免误选相似合约代码）；
   - 方向 `BUY` / `SELL`（期货开仓、平仓方向避免方向错误）；
   - 数量（手数，检查是否多输零位）与价格类型（`MARKET` 市价滑点 vs `LIMIT` 限价）；
   - 当前账户模式（`Analyze` 还是 `Live`、`TqKq simulation` 还是 `TqAccount live`、`auto` 还是 `semi_auto`）。
   能开 `semi_auto`（人工审批）时，让实盘请求先进入 Action Center 二次确认。
4. **超时 `retry_safe: false` 绝不重发**：在弱网远控下超时概率更高。一旦下单返回 `retry_safe: false`（或界面提示超时/网络错误但状态不明），**绝不再点第二次下单**。先查 Orderbook、Positions，或调 `get_order_book`、`get_trade_book`、`get_position_book` 核实真实挂单与成交后再人工处理。
5. **不在公共网络与公共设备保存密钥**：不要在公共 Wi-Fi 下登录券商或操作远控下单；不要在公用电脑浏览器保存 NSH 配对凭据、OpenAlgo 密码或 API Key。用完在桌面 **设置 → 设备与聊天应用 → 浏览器与已配对设备** 卡片中对不再使用的客户端点 **撤销（Revoke）** 解除配对。

## 常见问题与后续步骤

- 手机浏览器打开后页面白屏或所有接口报网络错误：确认通过 NSH 远控 WebUI 内的 MiniApp 入口打开，而不是直接访问某个旧的 `http://127.0.0.1:5000` 或收藏的旧端口链接；排查见 [故障排查与 FAQ](troubleshooting-and-faq.md)。
- 外链点击无响应：检查浏览器是否拦截弹窗，并确认在桌面原生 MiniApp 中对比测试；更多见 [故障排查与 FAQ](troubleshooting-and-faq.md)。
- 下一步：配置多语显示看 [多语与词表扩展](i18n.md)；了解目录、升级保留与备份看 [目录与备份](directories-and-backup.md)。
