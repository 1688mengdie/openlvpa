# 四象 `sixiang.js` 与乾坤 `qiankun.js` 指标指南

四象与乾坤是本整合包作为定制增强、随内置 OpenAlgo MiniApp 一起释放的两个内置自定义指标，走 OpenAlgo 原生自定义指标机制与原生 `/api/v1/history` 行情链，**不自建私有取数接口、不开旁路端口**。

源码位置（种子内只读保护面）：`crates/seams/edge/assets/openalgo/indicators/sixiang.js`与 `qiankun.js`。释放落点为 `<MiniApp根>/app/strategies/indicators/`（默认 `%APPDATA%\openbitfun\data\miniapps\openalgo\app\strategies\indicators\`），每次重释放强制同步覆写（`builtin/mod.rs` 的强制内置指标同步列表）。

## 1. 定位与放置方式对比

| 项 | 四象 Taiji Sixiang | 乾坤 Taiji Qiankun |
|:--|:--|:--|
| 文件 | `sixiang.js` | `qiankun.js` |
| 注册 `id` | `taiji-sixiang` | `taiji-qiankun` |
| 显示 `name` | `四象 Taiji Sixiang` | `乾坤 Taiji Qiankun` |
| `placement` | `'pane'`（**副图**指标，`sixiang.js` `placement` 字段） | `'onchart'`（**主图叠加**绘制，`qiankun.js` `placement` 字段） |
| 视觉形态 | 画四象区间色棒（`kind: 'box'`）+ `JD`/`JK` 两条细线 + 右上状态表 | 主图 K 线替换视觉：原生蜡烛整体染色 + 重画 H-L 线及 O-C 实体盒（空心实体用底色填充遮住原实体），呈现八色空心/实心 K 线 |
| 固定参数常量 | `const SZ = 0, DL = 1`（`sixiang.js` 顶部常量 `SZ, DL`） | `const T = 1`（`qiankun.js` 顶部常量 `T`，代码里没有 `SZ`/`DL` 变量，对应固定周期口径 1） |
| 暴露给用户的 `inputs` | 仅 `symbol`（`text`，默认 `''` 留空用图表当前标的，`sixiang.js` `inputs` 数组） | `symbol`（默认 `''`）与 `bg`（空心底色，默认 `#0d0e12`） |

参数口径说明：0.2 规格中的固定参数「`SZ=0, DL=1`」是四象源码顶部的固定常量（不暴露给用户改）；乾坤源码固定常量名为 `T = 1`（OI 差分周期为 1 根）。规格提到的 `+0.01/+0.02` 是早期麦语言/文华公式里防除零或平盘的修饰偏移量，在这两份 JS 实现中**已去除**，计算直接做 `P+N` / `P-N` 并做空值判空，不存在需要配置的偏移参数。

## 2. 原生取数链与请求字段

两者取数机制一致（四象 `attach(ctx)` 与乾坤 `attach(ctx)` 函数体）：

1. 首次挂载先 `GET /auth/session-status` 取当前登录会话的 `api_key` 并缓存。
2. 用同源相对路径 `fetch` 发起 **`POST /api/v1/history`**（不带 `127.0.0.1` 写死地址，由 MiniApp `window.app` 原生桥链转发到本实例后端），请求体字段：
   - `apikey`（取到会话 api_key 时带上）；
   - `symbol`（`settings.symbol` 非空优先，否则取图表当前标的）；
   - `exchange`（优先取图表 `dataContext.exchange`；留空且标的以 `USDT/USDC/BTC/ETH/PERP` 结尾时推断为 `CRYPTO`；两者都拿不到时**不发请求**，国内期货若 `dataContext` 无交易所可在 `symbol` 正常从合约页选入标的使 `dataContext` 带交易所）；
   - `interval`（归一化周期：日线 `'1d'`/`d`/`day` 映射为 `'D'`，`'60'`/`'60m'` 归 `'1h'`，其它按周期支持传 `'1m'`/`'15m'` 等）；
   - `start_date` / `end_date`（`YYYY-MM-DD` 格式，窗口取当前 bars 首根前 3600 秒至末根后 3600 秒，覆盖指标显示范围与差分预热）。
3. 只有响应 `body.status === 'success'` 且 `body.data` 为数组时才更新内部 `oi`/`delta` 映射；挂载后立即拉取一次并**每 30 秒定时刷新**（`attach` 中的 `setInterval(refresh, 30000)`），组件卸载时 `AbortController.abort()` 中止未完成请求并清定时器。
4. 计算同时结合图表原生 `bars`（K 线的 `open/high/low/close/volume` 与图表 bar 上可能带的 `oi`）和 `/api/v1/history` 返回序列。指标调用**完全走同源原生接口**，远控端也经原生桥可用（见 [远程访问](../remote-i18n-ops/remote-access.md)）。

## 3. 数据口径：OI、delta 与缺数据 `null` 纪律

- **OI（持仓量）**：`OPI` 优先取图表 bar 自带非零有限 `oi`，否则回退 `/api/v1/history` 同时间 bar 的非零 `oi`（`calc` 中 `barOi`/`extOi` 回退逻辑）。**`0` 一律当缺失处理**。OI 必须来自券商/交易所同源连续序列，严禁跨所差分制造假持仓跳变。持仓变化 `P = OPI[i] - OPI[i-1]`（首根或前根缺失则 `P = null`）。
- **`delta`（主动买卖净量）`N`**：
  - 加密合约：来自本地 1m 落库数据 `taker_buy_volume` 推算（`2 * taker_buy_volume - volume`），库中该字段为 NULL 时 `delta` 返回 `null`。
  - 天勤 `cntqsdk`：上游 `tqsdk` 原生不提供全市场主动买卖 `delta`/`side` 统计，本成品采用**实时盘口价差法**估算（成交价 ≥ 卖一归主动买、≤ 买一归主动卖），在独立 WAL 库真实累积并保证买卖量与成交量守恒，**标注为估算来源**（非上游原生全市场主动买卖统计），**不伪造启动会话之前的历史 `delta`**。需天勤有效会话；无会话/未订阅无盘口时无估算值。
  - 掘金 `cngm`：依赖本机掘金终端 `gmterm-serv` 运行与有效登录会话；有真实会话时行情与持仓量链才可用。详见 [券商与数据源](../getting-started/brokers-and-data.md)。
- **缺数据不补零、不伪造**：只有当 `P` 与 `N` 同时非 `null` 时才计算 `JD = P + N` 与 `JK = P - N`；否则 `JD`、`JK` 及各象限判定值均为 `null`，原生机制对 `null` 不画伪线、不伪造 K 线颜色。四象右上表格在缺 `N` 时显式显示「无主动买卖量数据」、缺 `OPI` 显示「—（无真实持仓）」，其它缺值显示 `—`（`sixiang.js` 右上 `table` 文案渲染分支）。

## 4. 四象 `sixiang.js`：八象限公式与柱线语义

### 公式定义

源码里基本量为 `P = ΔOI`（持仓增减）、`N = delta`（主动买卖净量）、`V = volume`：

- **`JD = P + N`**（净多/多空力量一，红细线 `#FF5252`，图例 `净多 JD`）
- **`JK = P - N`**（净空力量二，蓝细线 `#40C4FF`，图例 `净空 JK`）
- 其它内部量 `BO/SO/SC/BC` 在 `V` 非空时按 `P`、`N`、`V` 关系辅助计算，仅在相关分支内部使用，不额外发明公式。

### 八象限 `Q` 精确判定（严格不等号）

源码按条件依次判定，全部用**严格不等号**（无 `=`），因此 `P = N`、`N = -P` 等边界或 `P=0`/`N=0` 落在严格不等式外的情况都归为 `Q = null`：

| 象限 | 源码精确条件 | 标签（源码语义） | 量价背离含义解读（描述性口径） |
|:--|:--|:--|:--|
| D1 | `N > 0 && P < 0 && N < -P` | 上涨初期·空头止盈 | 主动买 `N>0` 推升价格，但总持仓减少 `P<0`，且减仓绝对值 `-P` 大于买力 `N`（空头平仓主导） |
| D2 | `N > 0 && P < 0 && N > -P` | 上涨中期·空损增加 | 主动买强且仍伴随减仓，但买力已超过减仓幅度，价格上行获增量资金接力 |
| D3 | `P > N && N > 0` | 上涨后期·新多入场 | 持仓明显增加（`P>N`）且主动买为正，新多开仓推升持仓与价格 |
| D4 | `N > P && P > 0` | 上涨末期·极度乐观 | 持仓增加但主动买 `N` 超过增仓 `P`（含空平/换手放大买力），情绪亢奋偏过热 |
| K1 | `N < 0 && P < N` | 下跌初期·多盈转空 | 主动卖（`N<0`）且减仓幅度超过卖压（`P<N`），多头止盈离场 |
| K2 | `P < 0 && N < P` | 下跌中期·多损增加 | 主动卖压超过持仓减少幅度（`N<P<0`），多损与卖压共同施压 |
| K3 | `P > 0 && N < 0 && P > -N` | 下跌后期·新空入场 | 持仓增加但价格受压、主动卖为负，且增仓幅度大于主动卖绝对值，新空入场 |
| K4 | `P > 0 && N < 0 && P < -N` | 下跌末期·极度悲观 | 持仓仍增而主动卖 `N` 绝对值超过增仓（含多平/止损踩踏），恐慌释放 |

表格说明：左两列「象限 / 条件」为源码直接判定式；最右列「量价背离含义解读」是按源码条件的中文名做的描述性解释，公式本身以上两列代码条件为准，不要自行改写阈值。

### 棒线与 `DL=1` 的过滤作用

`DL = 1` 传给内部 `STICKS` 过滤（`sixiang.js` `STICKS` 初始化循环），只保留 `le`/`eq`（对应回落/持平类关系）条件的柱段，`DL < 1` 分支不画。画出的 `draws` 元素为 `kind: 'box'` 区间棒（坐标基于 `0`、`JD`、`-JK`、`(JD - JK)` 编码，见 `draws({ bars, values })`）：

- 颜色使用**青 `#00FFFF`、品红 `#FF00FF`、红 `#FF0000`、绿 `#00FF00`** 四色区分棒类别；
- `flag = 1` 透明度 0.85 模拟实心效果，`flag = 0` 透明度 0.35 勾勒空心效果。
- 副图上另有 `JD`/`JK` 两条 1px 细线供缩放读数，右上角 `table` 显示 `JD/JK/OPI/VOL/N/象限状态`。

## 5. 乾坤 `qiankun.js`：八色 K 线、D 系 JD 环比与 K 系 JK 环比

乾坤 `placement: 'onchart'`，用于把主图 K 线视觉替换为八色量价背离 K 线。

### 8 色与判定指标映射（`QUADRANTS` 数组顺序，`qiankun.js` `QUADRANTS` 常量）

注意：乾坤数组从 D4 起排（红→粉→品红→黄），后 4 色从 K4 起排（绿→蓝→青→白），**不要按四象 D1→D4 的颜色顺序去猜乾坤颜色**：

| 索引 `k` | K 线颜色（色值） | 环比观察序列 | 源码精确判定条件 | 量价含义（描述） |
|:--|:--|:--|:--|:--|
| 0 | 红 `#FF0000` | **`JD`** | `n > 0 && p > 0 && n > p`（对应 D4） | 主动买强区（多开/买力大于持仓净增，含空平助涨） |
| 1 | 粉 `#FF8080` | **`JD`** | `n > 0 && p > n`（对应 D3） | 新多入场（增仓大于主动买净量，多开主导） |
| 2 | 品红 `#FF00FF` | **`JD`** | `n > 0 && p < 0 && n > -p`（对应 D2） | 空平延续但买力占优 |
| 3 | 黄 `#FFFF00` | **`JD`** | `n > 0 && p < 0 && n < -p`（对应 D1） | 空头止盈主导（减仓幅度大于买力） |
| 4 | 绿 `#00FF00` | **`JK`** | `p > 0 && n < 0 && p < -n`（对应 K4） | 卖压强区（恐慌/多平踩踏释放） |
| 5 | 蓝 `#0080FF` | **`JK`** | `p > 0 && n < 0 && p > -n`（对应 K3） | 新空入场（增仓大于主动卖绝对值） |
| 6 | 青 `#80FFFF` | **`JK`** | `p < 0 && n < p`（对应 K2） | 多损增加（卖压超过减仓幅度） |
| 7 | 白 `#FFFFFF` | **`JK`** | `n < 0 && p < n`（对应 K1） | 多盈转空/多头止盈离场（减仓幅度大于卖压） |

### 空心 / 实心判定与绘制规则（`qiankun.js` `calc(bars, _settings, store, _ctx)`）

- 前 4 色（`k = 0..3`，红/粉/品红/黄）取 `val = JD[i]`，与**前一根 `prevVal = JD[i-1]`** 比较；后 4 色（`k = 4..7`，绿/蓝/青/白）取 `val = JK[i]` 与前一根 `JK[i-1]` 比较。
- 源码编码式：`code = 1 + 2 * k + (val > prevVal ? 0 : 1)`（`calc` 中 `q.metric === 'JD'` 赋值行）：
  - **环比上升（`val > prevVal`）→ 实心**（`code` 为 `1 + 2k`）；
  - **环比下降或持平（`val <= prevVal`）→ 空心**（`code` 为 `2 + 2k`）。
  - 若 `val` 或 `prevVal` 任一为 `null`（例如首根无前值或缺数据），该象限分支**不设 code**。
- **平盘特判 `flat`**（`C === O` 或 `C === prevClose`）：先给 `code = 0`（空心白 K，`calc` 中 `const flat` 判定分支）；但随后的象限循环若命中某象限会**覆盖 `code`**。因此优先级是：**象限色 > 平盘白 K**；只有在未命中任何象限时，`flat` 才保留为空心白 K。
- **绘制实现**：不是重写底层图表渲染器，而是两步叠加——`barColors` 把原生蜡烛整体染成对应颜色（未命中时返回 `null` 保留原生蜡烛色），`draws` 画同色 H-L 高低 `line` 与 O-C 实体 `box`；空心实体用 `settings.bg`（默认 `#0d0e12`，若图表为浅色背景可在指标参数把 `bg` 改成 `#ffffff`）不透明填充以遮住底层原生实体。

## 6. 在界面中添加与使用步骤

四象与乾坤已随内置 MiniApp 释放自动放入 `app/strategies/indicators/`，**不需要手工下载或运行任何安装脚本**（种子内附带的 `sixiang.md`/`qiankun.md` 中提到的旧 `<U>/data/taiji/indicators` 母本路径与 `validate.mjs --install` 手装命令属于旧环境说明，不适用于本成品的内置 MiniApp 释放链）。

操作步骤：

1. 先在 OpenAlgo 中登录好你的券商/行情源会话（需要真实 OI/delta 时确保数据源在线，如天勤账号登录、掘金 `gmterm-serv` 运行）。
2. 打开 `/charts` 图表页，搜索并选中你要看的合约（国内期货从合约搜索页点入，确保图表 `dataContext.exchange` 正确，例如 `SHFE`）。
3. 打开右侧指标选择器（Indicator Picker）→ **`Custom`** 分类：
   - 添加 **`四象 Taiji Sixiang`** → 出现在独立副图面板；
   - 添加 **`乾坤 Taiji Qiankun`** → 叠加在主图，主图 K 线呈现八色空心/实心效果（与原生蜡烛同图，仅改视觉呈现）。
4. 参数设置：一般保持默认（`symbol` 留空跟随当前图表标的）。乾坤在浅色主题下若空心蜡烛遮挡色不协调，把 `bg` 设为图表背景色（如 `#ffffff`）。日线周期正常映射 `'D'`，分钟级别直接随图表周期刷新，指标自身每 30 秒拉一次历史补充数据。

## 7. 重释放覆写与保护面声明

- **每次重释放会强制覆写**：即使你在本地把 `app/strategies/indicators/` 里其它自写 `.js` 指标保住了，同名 `sixiang.js` 与 `qiankun.js` 仍会被种子内置新版覆盖（`builtin/mod.rs` 的强制内置指标同步列表，且文件名已计入 `builtin_content_hash` 触发重释放）。所以**手改用户配置目录里的这两个文件不会永久生效**。
- **保护面声明**：四象 `sixiang.js`、乾坤 `qiankun.js` 及相关公式语义已列入项目保护面（测试通过，不准改坏）。用户与 Agent 都不应修改这两份公式文件；如需个人实验性指标，请复制为其它文件名、换独立 `id` 另存，避免影响内置保护面。
- 缺真实 `oi` 或 `delta` 时看到线断、色棒不出现或主图保留原生蜡烛色，是指标按原生机制的**正常诚实表现**，不是故障；请先排查券商会话、`gmterm-serv` 与天勤登录状态，而不是修改公式补零。相关风险与合规说明见 [免责声明](../../DISCLAIMER.md)。

## 相关文档

- [自定义 JS 指标机制](./custom-indicators.md)
- [券商与数据源说明](../getting-started/brokers-and-data.md)
- [多 Agent 量化交易全链路实操](../agent/multi-agent-trading-workflow.md)
- [远程访问与多端打开](../remote-i18n-ops/remote-access.md)
