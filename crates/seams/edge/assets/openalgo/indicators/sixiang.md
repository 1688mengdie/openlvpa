# 四象 Taiji Sixiang（OpenAlgo `/charts` 自定义指标）

- 指标 `id`：`taiji-sixiang`，显示名 `四象 Taiji Sixiang`，`placement: 'pane'`，分类 `Custom`。
- 持久权威源：`<U>/data/taiji/indicators/sixiang.js`（`<U>` = `C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo`，与 `G:\C_Link\Users\Administrator\AppData\Roaming\openbitfun\data\miniapps\openalgo` 同一落点）。
- 正式安装位置：`<U>/app/strategies/indicators/sixiang.js`（只通过官方 `validate.mjs --install` 写入，不手工拷贝）。
- 参数：`SZ = 0`、`DL = 1` 为模块内固定常量，不进 `inputs`。`inputs` 仅有一项可选文本 `symbol`（默认 `''`，留空用图表自身标的，填非空则覆盖取数标的）。

## 1. 基础公式（去除麦语言 `+0.01`/`+0.02` 防零偏移）

- `OPI`：当根真实持仓量（`bars[i].oi` 为有限非零值时优先采用，缺失处查 history 非零 `oi`；全无则 `null`）。
- `P = OPI - REF(OPI, 1)`：当根或紧邻前一根 `OPI` 任一缺失、或为第一根时，`P = null`。
- `V`：当根 `volume`（非有限数视为 `null`）。
- `N`：真实量差 Delta（`2*taker_buy_volume - volume` 或接口返回的 `delta`）；无真实主动买卖量数据时 `N = null`，绝不按 0 处理，也不用价格涨跌伪造。
- 仅当 `V`、`P`、`N` 均为有限数值时计算：
  `BO = (V+P+N)/2`、`SO = (V+P-N)/2`、`SC = (V-P-N)/2`、`BC = (V-P+N)/2`。
- 仅当 `P`、`N` 均有限时计算：`JD = P+N`（净多）、`JK = P-N`（净空），且 `JD - JK = 2*N`。任一输入缺失则对应结果为 `null`。

## 2. 八象限原式与含义

仅当 `P`、`N` 均有限时判定（严格保留原式 `>`/`<`，等号边界不归入相邻象限）：

| 象限 | 条件 | 含义 |
| --- | --- | --- |
| D1 | `N>0 && P<0 && N<-P` | 上涨初期，空头止盈 |
| D2 | `N>0 && P<0 && N>-P` | 上涨中期，空损增加 |
| D3 | `P>N && N>0` | 上涨后期，新多入场 |
| D4 | `N>P && P>0` | 上涨末期，极度乐观 |
| K1 | `N<0 && P<N` | 下跌初期，多盈转空 |
| K2 | `P<0 && N<P` | 下跌中期，多损增加 |
| K3 | `P>0 && N<0 && P>-N` | 下跌后期，新空入场 |
| K4 | `P>0 && N<0 && P<-N` | 下跌末期，极度悲观 |

边界说明：`N=P`（如 `P=N=5` 或 `P=N=-5`）、`N=-P`（如 `P=-10,N=10` 或 `P=10,N=-10`）、`P=0` 均严格按原式求值，八象限全不命中，`Q = null`。

## 3. 麦语言真值表与 STICKLINE 分支

`DL = 1` 固定时：
- `DL <= 1` → 真；`DL = 1` → 真；`DL < 1` → 假。
- 当 `DL<=1` 与 `DL=1` 分支同时成立时，两者都会执行，后行覆盖/叠加前行（按源文件行 58–104 原顺序输出 box，数组靠后的先绘制在下层、靠后的覆盖在上层）。
- `SZ = 0` 固定时：`DRAWICON(SZ=2 AND ...)` 与 `DRAWNUMBER(SZ=1 AND ...)` 全为假，因此不画任何 markers、图标与 DRAWNUMBER 数字。

生效柱段表（坐标码 `0`、`JD`、`-JK`、`JD-JK` 按表达式计算；`JD-JK` 数值等于 `2*N`；第 5 参为麦语言 `STICKLINE` 第 5 个参数）：

| 象限 | 源行 | 起价 p1 | 止价 p2 | 颜色 | 第5参 flag | 绘制顺序与覆盖 |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | 58 | `0` | `JD` | 青 `#00FFFF` | 1 | ① 先画 |
| D1 | 60 | `0` | `-JK` | 品红 `#FF00FF` | 1 | ② 后画（行59 `DL<1` 不触发） |
| D2 | 66 | `0` | `JD` | 红 `#FF0000` | 0 | ① 先画 |
| D2 | 67 | `JD` | `JD-JK` | 品红 `#FF00FF` | 1 | ② 后画（行64/65 `DL<1` 不触发） |
| D3 | 71 | `0` | `JD` | 红 `#FF0000` | 0 | ① 先画 |
| D3 | 73 | `0` | `-JK` | 绿 `#00FF00` | 0 | ② 后画，覆盖①重叠区（行72 `DL<1` 不触发） |
| D4 | 77 | `0` | `JD` | 红 `#FF0000` | 0 | ① 先画 |
| D4 | 78 | `JD` | `JD-JK` | 品红 `#FF00FF` | 1 | ② 后画 |
| K1 | 83 | `0` | `-JK` | 品红 `#FF00FF` | 1 | ① 先画 |
| K1 | 84 | `0` | `JD` | 青 `#00FFFF` | 1 | ② 后画，覆盖①重叠区（行82 `DL<1` 不触发） |
| K2 | 90 | `-JK` | `JD-JK` | 青 `#00FFFF` | 1 | ① 先画 |
| K2 | 91 | `0` | `-JK` | 绿 `#00FF00` | 0 | ② 后画（行88/89 `DL<1` 不触发） |
| K3 | 96 | `0` | `-JK` | 绿 `#00FF00` | 0 | ① 先画 |
| K3 | 97 | `0` | `JD` | 红 `#FF0000` | 0 | ② 后画，覆盖①重叠区（行95 `DL<1` 不触发） |
| K4 | 101 | `0` | `-JK` | 绿 `#00FF00` | 0 | ① 先画 |
| K4 | 102 | `-JK` | `JD-JK` | 青 `#00FFFF` | 1 | ② 后画 |

### 柱段在 `draws` 的映射与第 5 参说明

- 每条生效 `STICKLINE` 映射为一个 `{ kind: 'box', from: { time: t1, price: p1 }, to: { time: t2, price: p2 }, fillColor, color, lineWidth, opacity }`。
- 已核对 `openalgo-charts@2.7.5` 绘制源码：box 的横坐标经 `timeScale.indexToX(dataLayer.timeToIndexFloat(time))` 换算，矩形取 `Math.min/Math.abs` 包住两端，因此 `p1`/`p2` 直接给原式端点即可，`from.time = t - 0.38*step`、`to.time = t + 0.38*step`（`step` 为相邻 K 线时间间隔，最小兜底 60 秒）恰好框住当前这根 K 线（约 76% 柱距宽），非零宽、不与相邻柱重叠；纵轴 `from.price`/`to.price` 给原式起止端点。
- `box` 边框色取字段 `color`，填充色取 `fillColor`。
- 第 5 参映射：`flag = 1`（实心）映射为 `opacity: 0.85` 高不透明填充 + 同色实线边框；`flag = 0`（空心）映射为 `opacity: 0.35` 半透明填充 + 同色边框勾勒（`box` 契约无独立填充开关，以低透明填充模拟空心感、保留轮廓）。

## 4. NODRAW 数值与右上角面板

- `calc` 返回列：`JD`（净多）、`JK`（净空）、`OPI`（持仓）、`VOL`（成交）、`N`（量差），另含辅助列 `BO/SO/SC/BC` 与象限码 `Q`（`1..8`，未命中为 `null`）。所有数组长度严格等于 `bars.length`，元素只含有限 `number` 或 `null`。
- `plots` 声明 `JD`（细红线）与 `JK`（细青线）两个参考 plot，使 pane 自动缩放到柱段所在数值区间，主视觉为 `draws` 的彩色柱段。
- 右上角 `table`（`top-right`）显示最新一根 bar 的 `净多 JD`、`净空 JK`、`持仓 OPI`、`成交 VOL`、`量差 N` 与 `象限状态`。
  - 当 `N === null` 时：`量差 N` 栏与 `象限状态` 均明确显示「无主动买卖量数据」（绝不显示 0）。
  - 当 `OPI === null` 时：持仓栏显示 `—（无真实持仓）`，不显示假 0；`JD/JK` 缺失时显示 `—`。

## 5. OI 与 Delta 运行时来源、刷新与诚实口径

- 取数全部走同源相对路径 `fetch(url, { credentials: 'same-origin' })`（不写死端口），在 `attach(ctx)` 内异步执行，完成后写 `store.sxDelta` / `store.sxOi` 并调用 `ctx.requestRecompute()`；`calc` 本身同步纯函数。
- Delta：`GET /api/v1/orderflow?symbol=<sym>&interval=<iv>&start=<秒>&end=<秒>&limit=5000`（有明确 `exchange` 时附带 `exchange`）。`interval` 取自 `ctx.interval?.()`，映射到支持集合 `1m,2m,3m,5m,10m,15m,20m,30m,1h,2h,3h,4h,1d`（`60/60m→1h`、`d/day→1d`，不在集合退回 `1m`）；`start/end` 覆盖当前 `ctx.bars()` 首尾各多 3600 秒。Map 键为精确 UTC 秒 `b.ts / 1000`，值 `{ volume: b.volume, delta: 有限数 ? b.delta : null }`。
  - 加密标的（如 `BTCUSDT`）本地库有 `taker_buy_volume` 时 `delta` 非空；若某行 `taker_buy_volume` 为 NULL，接口返回 `delta: null`，指标记 `N = null`。
  - 国内期货（如 `A0`）源数据无 `taker_buy_volume`，接口 `delta` 恒为 `null` → `N = null`，柱段不画，面板显示「无主动买卖量数据」，即使 `OPI` 与 `P` 真实存在也绝不推出 `JD/JK`。
- OI：优先用图表自身 `bars[i].oi`（有限且非 0）；缺失处用 `POST /api/v1/history`（body 含 `apikey, symbol, exchange, interval, start_date, end_date`）补充，`apikey` 依次从同源 `GET /api/websocket/apikey` 或 `localStorage['openalgo-auth'].state.apiKey` 获取（拿不到即跳过，不报错不阻塞），`exchange` 取 `ctx.dataContext?.()?.exchange`（加密推断兜底 `'CRYPTO'`，拿不到有效 exchange 不发 history 请求）。**防补零造假**：history 本地库分支会把 NULL `open_interest` 转成 `0`，因此 `oi === 0` 一律丢弃。
  - 已核实加密 `BTCUSDT/BINANCE` 本地库 `open_interest` 全为 NULL，故本地库没有真实 OI 时 `OPI = null` → `P = null` → `JD/JK = null` 且无柱段（诚实空缺，不拿 0 冒充）。
- 刷新与清理：实例挂载立即拉取一次，此后每 30 秒定时刷新；teardown 清理 `clearInterval` 定时器并用 `AbortController.abort()` 取消未完成请求。
- 后端当前未启动时（本机验收时 `8545`/`18741` 均未监听），指标安全空跑，待后端启动并打开 `/charts` 后自动拉取。

## 6. 校验与热重释放恢复安装命令

在 PowerShell 中执行（工作目录切到 `<U>/app`）：

```powershell
$U = "C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo"
Set-Location "$U/app"
node "$U/app/.claude/skills/chart-indicator/validate.mjs" "$U/data/taiji/indicators/sixiang.js"
node "$U/app/.claude/skills/chart-indicator/validate.mjs" "$U/data/taiji/indicators/sixiang.js" --install
```

或单条（cmd / PowerShell 通用，指定工作目录 `$U/app`）：
`node "C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo/app/.claude/skills/chart-indicator/validate.mjs" "C:/Users/Administrator/AppData/Roaming/openbitfun/data/miniapps/openalgo/data/taiji/indicators/sixiang.js" --install`

MiniApp 热重释放会用新版本覆盖 `U/app/`（含 `app/strategies/indicators/`），但保留 `U/data/` 下的持久源。热重释放完成后，只需重跑上面的 `--install` 命令即可恢复正式安装；重新打开 `/charts` 指标选择器（`Custom` 分类下 `四象 Taiji Sixiang`）即生效，无需改种子或重启桌面端。
