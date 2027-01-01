# 图表终端、内置指标与四象/乾坤加载

本篇说明 OpenAlgo 图表终端 `/charts` 的真实入口、K 线周期切换、内置指标与原生自定义指标（含内置的四象 `sixiang.js` 和乾坤 `qiankun.js`）加载步骤，以及 OpenScript 编辑器快速入口。

## 1. 打开图表终端 `/charts`

1. 打开 OpenAlgo MiniApp 并登录账户（若尚未生成 API Key，图表会提示前往 `/apikey` 生成，因为加载历史需要有效 `apikey`）。
2. 确保已在 `/broker` 完成券商或行情源登录（国内期货建议已登录 `cngm` 或 `cntqsdk`；纯看历史也可登录 `cnhistory`/`cnquotes`）。
3. 进入图表终端：
   - 在 OpenAlgo 侧边导航栏找到 **Terminals（终端）** 分组下的 **Charts**，点击即打开 **`/charts`**；
   - 也可以在界面内直接导航到 `/charts`（例如点击 Dashboard 或菜单中的图表入口）。旧的 `/trading` 地址在上游只是兼容重定向路由（`FormerChartsAddress`），会自动跳到 `/charts`，新文档与书签统一使用 **`/charts`**。

### 布局速览（以真实源码界面为准）

| 区域 | 包含的真实控件 |
|:--|:--|
| 顶部工具栏 | Symbol（合约）、Interval（周期）、Chart type（K 线/图表类型）、Product（产品类型）、Quantity（数量）、Indicators（指标）、Compare（叠加对比）、Layout（多窗格布局）、Replay（回放）、全屏等；保留 Dashboard、**Live/Analyze 模式开关**与主题/个人菜单 |
| 左侧栏 | 绘图工具（趋势线、斐波那契等 11 组工具）、磁铁吸附、撤销重做、删除 |
| 中央图表区 | 单图或最多 8 窗格预设网格（导入工作区可更多），各窗格可独立设置合约与指标 |
| 右侧面板 | Watchlist（自选）、Option chain（期权链）、Objects（对象）、Alerts（提醒）、Data window（数据窗口）、**Scripts（OpenScript 脚本）**、Backtest（回测）、Strategies（策略）与 Assistant |
| 右侧竖条图标 | 打开/收起上述右侧面板 |
| 底部 Dock | 订单、持仓、成交与 GTT 列表 |

## 2. 加载 K 线与切换周期

1. 在顶部工具栏点击当前合约名，输入合约代码搜索并选择正确交易所（国内期货如 `SHFE`、`DCE`、`CZCE`、`INE`、`GFEX`、`CFFEX`；股票如 `SH`、`SZ`、`BJ`；加密如 `CRYPTO`）。
2. 点击工具栏的 **Interval（周期）** 菜单选择周期：菜单按秒、分钟、小时、日历周期分组。
3. 需要非标准周期（如 7 分钟）时，选择菜单中的 **Add custom interval**，选单位并输入整数；点星标可收藏为常用周期。
4. 注意周期映射：自定义周期依赖底层可用历史数据（例如 7 分钟 K 线可由 1 分钟线合成，2 小时可用小时线合成）；天勤估算 `delta` 原生桶粒度以 `1m` 等分钟周期为主（`delta_est.py` 支持 `1m`/`2m`/`3m`/`5m`/`15m`/`30m`/`1h`/`1d` 等桶）。日线 `'1d'` 在部分脚本中映射为 `'D'`。

## 3. 加载内置指标

### 3.1 指标选择器位置与操作

1. 点击 `/charts` 顶部工具栏的 **Indicators（指标）** 按钮，打开右侧/弹出的 **Indicator Picker（指标选择器）**。
2. 在搜索框输入指标名（如 `Open Interest`、均线、MACD 等），点击对应行即可加到当前选中的图表窗格上。
3. `openalgo-charts` 原生内置 **113 个内置指标**与 19 种图表类型；在 Indicator Picker 中也能找到自定义指标（自定义 JS 指标在列表中单独归类，见第 4 节）。

### 3.2 原生 OI（持仓量）指标与读数

Indicator Picker 内包含三个原生持仓量指标：

- **Open Interest**：画出报告的真实持仓量水平线；
- **Open Interest Change**：画出相邻可用读数之间的变化；
- **Open Interest Buildup**：按价格与 OI 四种组合给 K 线着色。

使用时注意源码真实语义：

- 缺读数的位置留作 **gap（缺口）**，不跨缺口连线伪造数值；数据源报告的 `0` 被视为真实读数，而缺数据的 `null` 是缺口。
- 顶部菜单 **Chart settings → Readout → Open interest** 可让十字光标读数与导出图带上选中 K 线的 OI（默认关闭）。
- 现金股票、指数与加密现货会抑制占位 OI 历史；期货、期权与永续合约保留所提供的 OI。当前实时报价流（quote stream）本身不携带 OI 字段时，forming bar 的 OI 读数会留空，**不会把上一根历史 OI 当作当前实时观测值平推**。

## 4. 添加四象 `sixiang.js` 与乾坤 `qiankun.js`

### 4.1 机制与落点

四象与乾坤是作为 OpenAlgo **原生自定义 JS 指标**收入种子的，走官方 `/custom-indicators/` 加载链与 `strategies/indicators/` 目录，**没有自建私有取数接口，也不经过沙箱执行**：

- 重释放落点：每次释放内置 MiniApp 时，宿主把种子内置的 `sixiang.js`、`qiankun.js` 强制写入 `<MiniApp根>\app\strategies\indicators\`。
- 后端清单接口：登录会话下 `GET /custom-indicators/index.json` 按文件 `mtime` 生成缓存版本号列出该目录下符合命名规范的 `.js` 文件；`GET /custom-indicators/<filename>` 以 `text/javascript` 返回，由前端动态 `import()` 加载。
- 因此**不需要重启 OpenAlgo 后端**就能加载或更新指标文件；若指标列表已打开且缓存未刷新，**重新打开 Indicator Picker 或刷新 MiniApp 页面**即可看到。

### 4.2 添加步骤

1. 打开 `/charts` 并确认已选好支持持仓量/主动买卖数据的期货或永续合约，以及合适周期（如 `1m`、`5m`）。
2. 点击顶部 **Indicators** 打开 Indicator Picker，切到自定义指标分类（Custom indicators）或直接搜索：
   - 搜索 `sixiang`（四象）：点击添加后出现在 **副图 pane**（源码 `placement: 'pane'`，非主图 K 线替换），画四象区间棒与 `JD`/`JK` 读数。
   - 搜索 `qiankun`（乾坤）：点击添加后作用于 **主图**（源码 `placement: 'onchart'`），用高低线与实体框**替换原 K 线绘制八色 K 线**（含空心/实心区分）。
3. 两个指标可一起加载：主图由乾坤替换显示八色 K 线，副图由四象显示量价持仓象限棒。

### 4.3 固定参数与量价背离公式口径

两指标参数在源码顶部固定，不在 UI 暴露可改输入框：

- **四象 `sixiang.js`**：`SZ = 0, DL = 1`（`DL` 用于 `STICKS` 过滤）。其中 `+0.01/+0.02` 仅为防止除零的微小偏移，可忽略。
- **乾坤 `qiankun.js`**：固定周期常量 **`T = 1`**（代码里没有 `SZ`/`DL` 变量名，`0.2` 提到的固定参数口径对应其固定周期 `T=1`），同样忽略防除零偏移。
- **统一计算逻辑**（两指标一致，均已列入保护面）：
  - `P` = 持仓量变化（OI 差分，`qiankun` 按 `T=1` 周期）；
  - `N` = 主动买卖净量 `delta`；
  - 仅当 `P !== null && N !== null` 时计算 **`JD = P + N`、`JK = P - N`**。
  - 乾坤按 `JD`/`JK`（D 系看 JD 环比、K 系看 JK 环比）相对上一根 `prevVal` 的**环比增减**决定实心或空心（源码 `code = 1 + 2*k + (val > prevVal ? 0 : 1)`，增对应实心编码、减对应空心编码，平盘特判 `code = 0`），映射到 8 种象限颜色；副图四象给出 8 象限落点。

### 4.4 数据来源提示：缺 `oi` / `delta` 时绝不补零

四象和乾坤在 `attach` 时先 `GET /auth/session-status` 取会话 `api_key`，再直接 `POST /api/v1/history` 拉取 `symbol, exchange, interval, start_date, end_date` 历史（每 30 秒定时刷新一次）。**不请求任何 `orderflow` 接口**。 `/api/v1/history` 的 `interval` 仅接受上游原生 `SUPPORTED_INTERVALS` 周期（`1s`～`4h` 及 `D`/`W`/`M`/`Q`/`Y`，不含 `aggTrades`）；两指标使用常规 K 线周期配合 `oi` 与 `delta` 计算。逐笔成交归档数据存于本地 SQLite `agg_trades` 表，如需经接口读取，可在 `POST /api/v1/history` 请求体中传 `apikey`（同样从 `/auth/session-status` 的 `api_key` 取得并显式携带）、`symbol`、`exchange`、`interval`（如 `"5m"` 的合法 K 线周期，逐笔查询不作分桶）、`start_date`、`end_date` 及 `"data_type": "aggTrades"`（或由本地 Python 函数 `get_agg_trades`/`query_agg_trades` 读取），不要把 `aggTrades` 填进 `interval`。

当合约或时段缺少真实 `oi` 或 `delta` 时：

- 指标 `calc` 将 `P`/`N`/`JD`/`JK` 置为 **`null`**（乾坤 `qkState` 除平盘特判外返回 `null`，不画假 K 线颜色）；
- 四象副图表格显式提示「无主动买卖量数据」「—（无真实持仓）」等缺数据文案；
- OpenAlgo 原生 `null` 语义代表 **gap（缺口）** 而不是 `0`（`0` 会被当成真实数值）。

不同数据源的实际表现：

- **掘金 `cngm`（登录掘金终端）**：普通与主连合约历史带真实 `oi`；`delta` 能否取得取决于当前历史/行情返回的主动买卖字段，若后端历史响应不含非空 `delta`，指标对应点显示缺口而不是补零。
- **天勤 `cntqsdk`**：`delta` 来自实时盘口价差法在 `cn_delta_est.db` 中的在线累积（成交价 ≥ 卖一归主动买、≤ 买一归主动卖）。**天勤未在线累积过的历史时段没有估算 `delta`**，因此刚登录天勤就看数小时前历史时四象/乾坤可能出现 `null` 缺口，需要保持会话在线让数据真实累积。
- **跨源切换或换所**：不要把币安 OI 和国内期货 OI 混接，或把不同交易所 OI 序列做差分，否则会产生假 `P` 跳变。

四象与乾坤的详细公式、配色与边界说明见 [四象与乾坤指标专篇](../strategy/sixiang-qiankun.md)。

## 5. OpenScript 编辑器快速入口（深链）

OpenScript 与上面的 JS 自定义指标是**两套不同系统**：

1. 在 `/charts` 右侧竖条点击 **Scripts**（或在右侧面板选 **Scripts**）打开 OpenScript 编辑器。
2. 点 **New script**，选择 **Study（研究指标）** 或 **Strategy（策略）**，在编辑器中编写代码并保存。
3. 保存时后端编译 OpenScript 指令集并显示编译诊断信息（编译产物为 `.program.json` 数据结构，由 Python runner 解释执行，不在页面 `eval` JS）。
4. 运行边界需区分：
   - **Study** 点 **Add to chart**：把研究指标画到当前图表上，不下单。
   - **Strategy** 点 **Run on chart**：在当前已加载的历史 K 线上做回测，在 **Backtest** 面板显示 plots/fills 与回测指标，**不向券商发任何真实或模拟订单，也不启动常驻服务**。
   - 只有显式 `deploy` 后再点 **Start live** 或 **Start in sandbox** 才会启动服务端持续执行器（`product` 支持 `CNC`、`NRML`、`MIS`）；`Start in sandbox` 需配合 Analyzer 模拟模式使用。`Pause` 只暂停并结束 runner 进程但保留持仓，`Close and stop` 才会平仓并停止。

OpenScript 源码文件保存在 `<MiniApp根>\app\strategies\openscript\`（`strategies/openscript` 在 `openalgo_user_path` 守卫保护目录清单内，**重释放不覆盖也不清理**；重要配置仍建议外部备份，见 [目录与备份](../remote-i18n-ops/directories-and-backup.md)）。OpenScript 沙箱内无网络、文件系统与 DOM 权限；完整语法与部署边界见 [OpenScript 指南](../strategy/openscript.md)。

## 6. 自定义 JS 指标目录与非沙箱风险提示

自定义 JS 指标目录为：

```text
<MiniApp根>\app\strategies\indicators\
```

- 文件名需匹配 `^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\.js$`（字母数字开头、`.js` 结尾），模块默认导出函数：

  ```js
  export default function ({ registerIndicator, sourceValues }) {
    registerIndicator({
      // id, name, category, placement: 'pane' | 'onchart', inputs, plots, calc / draws
    });
  }
  ```

- `calc` 对每个 plot key 返回**与 `bars` 等长**的数组，预热期或无效点用 **`null`** 占位（不要返回 `0` 代替缺失值）。
- **非沙箱风险（重要）**：自定义 JS 指标在 `/charts` 页面内以普通 ES module 运行，**拥有与页面同等的 DOM、网络与本地存储访问权限，没有任何沙箱隔离**。仅将可信来源的 `.js` 文件放入 `strategies/indicators/`。另外重释放时该目录虽被豁免清理，但**同名 `sixiang.js` 与 `qiankun.js` 会被种子内置版强制覆写**——修改内置指标前应保留外部母本，不要直接修改这两个内置同名文件。

完整指标编写契约见 [自定义指标开发](../strategy/custom-indicators.md)。

## 常见问题与后续步骤

- 在 Indicator Picker 搜不到 `sixiang`/`qiankun`：确认目录 `<MiniApp根>\app\strategies\indicators\` 存在这两个文件；关闭并重新打开指标选择器或刷新页面；若刚从旧版升级，检查 `.builtin-manifest.json` 是否被跳过（见 [故障排查](../remote-i18n-ops/troubleshooting-and-faq.md)）。
- 四象/乾坤出现「无主动买卖量数据」或大片空白：检查当前合约与数据源是否真实提供 `oi` 和 `delta`（特别是天勤刚上线时的历史 `delta`），详见 [四象与乾坤专篇](../strategy/sixiang-qiankun.md)。
- 下一步：了解模拟下单流程，阅读 [模拟盘与 Analyzer](paper-trading-and-analyzer.md)；遇到数据/显示异常查看 [故障排查与 FAQ](../remote-i18n-ops/troubleshooting-and-faq.md)。

- [免责声明](../../DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
