# 远控与多端访问：桌面 WebView、手机 App 与浏览器

本篇解释 OpenAlgo MiniApp 为什么能在 NSH 桌面 WebView 和手机/浏览器远控中打开同一个实例而不要求远端直连 `127.0.0.1`，并给出开启远控、跨端接力查看、外链打开与远控下单纪律的操作说明。

## 1. 核心机制：为什么远端浏览器绝不直连 `http://127.0.0.1`

### 1.1 直连回环在手机上为什么必失败

OpenAlgo 后端是一个跑在**桌面电脑**上的 Flask-SocketIO 服务（`openalgo_start.py` 用 `free_port()` 在桌面机 OS 上申请 `127.0.0.1` 动态空闲端口，默认监听 `127.0.0.1`，真实端口写入 `<MiniApp根>\openalgo-runtime.json` 的 `port` 字段）。

如果远端手机的浏览器直接请求 `http://127.0.0.1:<port>`，这个 `127.0.0.1` 指向的是**手机自己的回环网卡**，而不是桌面电脑——手机本机并没有监听该端口的 OpenAlgo 服务，连接必然被拒绝。同理，如果给 MiniApp 写一个固定死端口的私有桥或本地代理，端口顺延/换机后也会失效，而且违背原生 MiniApp 机制。

### 1.2 OpenLVPA 的原生 `srcdoc` + `window.app` 桥链路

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
        │  POST /api/v1/* 缺 apikey 时自动补当前会话 api_key
        ▼
桌面机本机 Flask-SocketIO 后端（openalgo_start.py，监听 127.0.0.1:port）
```

关键源码事实（均经正读核实）：

- **请求拦截在 `entry.tsx`**：合成后内联进 `ui.js` 的前端 React bundle 覆写了 `window.fetch`（及 `BridgeXHR`、`BridgeEventSource`、`BridgeWebSocket`）。凡以 `/` 开头的相对路径、`about:` 或回环 host（`localhost`、`127.0.0.1` 等）的请求，全部改走 `window.app.call('http', params)`。非回环的外部网络请求才走原生 `fetch`。
- **代连在宿主 `worker.js`**：`worker.js` 的 `flaskPort()` 依次检查 `openalgo-runtime.json` 的 `port`、`.env` 的 `FLASK_PORT` 与候选端口，并 GET `/health/status` 校验返回 JSON 的 `serviceId === 'openalgo'`，确保连的是本机这个 OpenAlgo 实例而不是其它程序占用的端口。找到后由桌面机上的 Node worker 在回环内访问它，把结果通过 RPC 原路返回给前端。
- **端口归桌面宿主解析**：远端页面从不读取或拼接桌面回环端口去自己连接，所以即便后端端口每次重启都变、或者端口顺延，桌面 `srcdoc` 与远端浏览器都照常工作。

## 2. 在 NSH 桌面与远控客户端中打开同一个 OpenAlgo MiniApp

### 2.1 桌面本机打开

1. 在桌面启动安装好的 OpenLVPA（主程序 `openbitfun-desktop.exe`，窗口标题继承原生 `OpenBitFun`）。
2. 在左侧主侧边栏点「空间」，点击 **OpenAlgo 算法交易** 卡片：
   - 默认在 NSH 内嵌 Space 视图打开（底层为原生 `srcdoc`/WebView 文档加 `window.app` 桥）；
   - 也可通过卡片菜单在独立原生次级窗口打开（由 `miniAppWindows.tsx` 承载，同样用原生窗口按钮，不重复注入最小化/最大化）。

### 2.2 开启手机 App 或浏览器远控

OpenLVPA `1.0.0` 继承 NSH 2.0 的舰队（fleet）设备模型与 OBP 浏览器/设备配对机制（上游 1.x 的旧 Peer Device Mode 界面在 NSH 2.0 已退役，不再按旧 1.x 教程找「Peer 模式」开关）：

1. 确保运行 OpenLVPA 的桌面电脑保持开机、宿主前端正在运行，且 OpenAlgo MiniApp 后端已在桌面启动（首次释放后端自启在打开 MiniApp 时完成）。
2. 在桌面 NSH 打开 **设置 → 设备与聊天应用**（侧边栏也有「设备」入口 `nav.devices`）：
   - 若需允许其他设备控制本机，在设备页确认本机访问/控制权限处于开启状态（设备页「消息通道」等区域受「允许其他设备控制本机」开关控制）；
   - 在设备页下方的 **「浏览器与已配对设备」**（`devices.obp.title`）卡片中，可以查看局域网 WebUI / 本机回环地址（`loopbackUrl`），点击 **「在浏览器中打开」** 在本机浏览器验证 WebUI 是否可用。
3. **用手机 App 或远端浏览器连接**：
   - 若使用 NSH 配套手机客户端：在登录同一账号/同一设备网络环境下，在设备列表（「设备」或账号设备页）选择这台桌面电脑作为目标设备；或按桌面端「手机」连接入口显示的二维码/配对地址扫码连接。
   - 若使用远端浏览器：通过桌面端「浏览器与已配对设备」卡片提供或确认的局域网 WebUI 地址（同一局域网内）打开 NSH Web 界面并完成配对授权；非同一局域网访问需自行保证网络可达与安全通道（如你自己的加密组网/VPN），**不要把未鉴权的 WebUI 端口直接暴露到公网**。
4. **打开同一个 OpenAlgo MiniApp 并接力查看**：
   - 在远控客户端的界面中同样进入「空间」→ **OpenAlgo 算法交易**（注意确认当前设备上下文选中的是**这台桌面电脑**，而不是手机本地或另一台离线设备）；
   - 远控打开的 MiniApp 连接的是桌面宿主上的同一个 `worker.js`、同一个后端端口和同一个 OpenAlgo 数据库会话（单用户实例）。你在桌面登录好的券商会话、`/setup` 管理员账户、持仓与图表请求，在手机端进入同一 MiniApp 后看到的是同一个后端状态。
   - 若在远控端要求登录 OpenAlgo，输入的是你在 `/setup` 创建的管理员用户名与密码；Cookie 与 CSRF 处理由该远控连接对应的宿主 `worker.js` 会话维护。

## 3. 外链打开：`system.openExternal` 原生行为

OpenAlgo 原生界面里有官方论坛、GitHub 仓库等外部链接；OpenLVPA 还在界面右下角常驻「完整源码 (AGPL-3.0)」链接。外链处理统一走宿主原生接口：

- `entry.tsx` 提供 `openExternalUrl(raw)`，内部调用 **`window.app.system.openExternal(raw)`**（原生桥定义见 `bridge_builder.rs` 的 `window.app.system.openExternal`）。
- 前端同时覆写了 `window.open`，并在 `document` 上注册了**捕获阶段**的 `<a href>` 点击监听：遇到 `http(s)` 外链一律拦截默认跳转并交给 `openExternalUrl`。
- 具体表现：
  - **桌面 WebView / 独立 MiniApp 窗口**：外链通过宿主在操作系统的默认浏览器中打开，不会在 `srcdoc` 沙箱里被导航卡死。
  - **远控（手机 App / 远端浏览器）**：`openExternal` 属于控制端本地窗口/系统行为，由你当前手持的控制端尝试调起系统浏览器打开对应 URL（若客户端或浏览器安全策略限制自动弹窗，请允许当前页面打开新窗口/外链）。
- 链接指向约定：
  - 「完整源码 (AGPL-3.0)」→ `https://github.com/1688mengdie/openlvpa`（本仓库含合成补丁、MiniApp 定制源码与构建脚本，满足 AGPL 对应源码提供义务）。
  - 上游 OpenAlgo 官方论坛、GitHub（`https://github.com/marketcalls/openalgo`）等外链保持上游原样，不改写、不劫持到私有页。

## 4. 实时行情与刷新在远控下的表现

- **行情轮询/历史刷新**：走 `window.app.call('http')` → 桌面 `worker.js` → 本机 Flask。实时性主要取决于两层：桌面后端与券商行情源之间的速度，以及手机/浏览器到桌面宿主的远控链路延迟。正常 Wi-Fi/局域网或稳定组网下，K 线、盘口和指标（四象/乾坤每 30 秒自动刷新一次）在手机端与桌面端看到同一后端数据。
- **WebSocket 与推送**：`worker.js` 支持 WebSocket 代理（仅允许回环地址，端口取 `WEBSOCKET_PORT`，默认 `8765`），由 worker 代为连接桌面本机 WebSocket 服务并通过 `rpcEmit('ws', ...)` 推送给页面。`BridgeEventSource` 同样通过桥转发事件流。如果手机切到后台被系统挂起浏览器/WebView，回到前台时页面会自动恢复轮询或重连；长时间挂起后报价未刷新时手动下拉/刷新 MiniApp 视图即可。
- **大图表与多窗格**：手机窄屏下 `/charts` 顶部工具栏可横向滚动，次要控件折叠为图标；底部栏和侧边栏自动适配移动端。远控流量消耗比纯文字会话高，移动网络下建议单图或少量指标看盘。

## 5. 远控下单安全纪律（手机/浏览器必读）

手机屏幕小、容易误触，且远控网络链更长。在远控客户端上做任何与交易相关的操作，必须遵守以下纪律：

1. **默认只读 MCP**：桌面 `app.json` 的 MCP 配置默认写 `"OPENALGO_MCP_READ_ONLY": "1"`。这样在远控会话里指挥 Agent 分析行情时，Agent 根本看不到下单工具（仅 37 个只读工具）。不要图省事在远控会话里临时关掉只读。
2. **默认 Analyzer 模拟验证**：在手机上点击下单前，先确认顶部模式开关是 **`Analyze`** 徽标，并顺手在对话里让 Agent 调只读的 `analyzer_status` 复核一次。`analyzer_toggle` 是写工具，只读 MCP 下本来就调不动，切换模拟/实盘由你本人在已登录 UI 上明确操作。
3. **实盘下单四要素逐项核对**：在手机上按 **Place Order** 前，逐一核对：
   - 合约代码与交易所（别把相似合约代码下错）；
   - 方向 `BUY` / `SELL`（期货开仓、平仓方向不要弄反）；
   - 数量（手数，注意是否误输多个 0）与价格类型（`MARKET` 市价滑点 vs `LIMIT` 限价）；
   - 当前账户模式（`Analyze` 还是 `Live`、`TqKq simulation` 还是 `TqAccount live`、`auto` 还是 `semi_auto`）。
   能开 `semi_auto`（人工审批）时，让实盘请求先进入 Action Center 二次确认。
4. **超时 `retry_safe: false` 绝不重发**：在弱网远控下超时概率更高。一旦下单返回 `retry_safe: false`（或界面提示超时/网络错误但状态不明），**绝不再点第二次下单**。先查 Orderbook、Positions，或调 `get_order_book`、`get_trade_book`、`get_position_book` 核实真实挂单与成交后再人工处理。
5. **不在公共网络与公共设备保存密钥**：不要在公共 Wi-Fi 下登录券商或操作远控下单；不要在公用电脑浏览器保存 NSH 配对凭据、OpenAlgo 密码或 API Key。用完在桌面 **设置 → 设备与聊天应用 → 浏览器与已配对设备** 卡片中对不再使用的客户端点 **撤销（Revoke）** 解除配对。

## 常见卡点与下一步

- 手机浏览器打开后页面白屏或所有接口报网络错误：确认你是通过 NSH 远控 WebUI 内的 MiniApp 入口打开，而不是直接访问某个旧的 `http://127.0.0.1:5000` 或收藏的旧端口链接；排查见 [故障排查与 FAQ](troubleshooting-and-faq.md)。
- 外链点了没反应：检查浏览器是否拦截弹窗，并确认在桌面原生 MiniApp 中对比测试；更多见 [故障排查与 FAQ](troubleshooting-and-faq.md)。
- 下一步：配置多语显示看 [多语与词表扩展](i18n.md)；了解目录、升级保留与备份看 [目录与备份](directories-and-backup.md)。
