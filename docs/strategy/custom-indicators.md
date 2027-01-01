# 自定义 JS 指标机制

OpenAlgo 的自定义指标机制允许把 JavaScript ES module 文件放进指定目录，由原生 `/charts` 图表动态加载并渲染指标。四象 `sixiang.js` 与乾坤 `qiankun.js` 正是通过这套官方机制加载的内置指标（详见 [四象与乾坤指南](./sixiang-qiankun.md)）。

## 1. 原生目录与加载链

后端蓝图：`<MiniApp根>/app/blueprints/custom_indicators.py`（cwd 为 `app/`）：

- 指标目录：`INDICATORS_DIR = Path("strategies") / "indicators"`（`blueprints/custom_indicators.py` 模块常量 `INDICATORS_DIR`），即 **`<MiniApp根>/app/strategies/indicators/`**（相对 `app/` 为 `strategies/indicators/`，`<MiniApp根>` = `%APPDATA%\openbitfun\data\miniapps\openalgo`）。
- 清单接口：`GET /custom-indicators/index.json`（需登录 session，`blueprints/custom_indicators.py` `index()` 路由；按文件 `mtime` 生成缓存版本号穿透前端缓存，`index()` 响应构造）。
- 文件接口：`GET /custom-indicators/<filename>`：文件名严格匹配白名单正则 `^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\.js$`（`blueprints/custom_indicators.py` `_SAFE_NAME` 正则常量），以 `text/javascript` MIME 返回供浏览器动态 `import()`（`blueprints/custom_indicators.py` `module(filename)` 路由函数）。只加载 `.js` 文件，同名说明 `.md` 不会作为指标执行。

### 加载与刷新方法

1. 把符合命名规则的 `.js` 文件放入 `<MiniApp根>/app/strategies/indicators/`。
2. 打开 OpenAlgo **`/charts`** 图表页（旧地址 `/trading` 只是重定向兼容路由，`App.tsx` 中 `/trading` 重定向路由声明）。
3. 打开右侧指标选择器（Indicator Picker）的 **`Custom`** 分类，找到指标的 `name` 并添加。
4. **刷新规则**：指标选择器每次打开都会重新读取目录，并按 `mtime` 破缓存重新 `import()`（上游 `docs/custom-indicators.md` 的缓存与刷新说明章节），**无需重启后端**。若刚放进去的文件在已展开的选择器里没出现，重新打开指标选择器即可；仍异常时刷新一下 `/charts` 页面。

### 重释放保留规则

- `app/strategies/` 第一层目录整体在 `openalgo_user_path` 守卫内，`seed_openalgo_runtime` 的 `openalgo_sync_tree` 同步跳过它（且同步本身不删除目标多余文件），你自己放在 `app/strategies/indicators/` 的其它 `.js` 指标文件不会被覆盖。
- **例外**：内置的 `sixiang.js` 与 `qiankun.js` 在每次重释放时会**强制覆写**为种子内置版本（`builtin/mod.rs` 的强制内置指标同步列表）。不要手改用户目录里这两个文件来定制公式（属保护面，且会被覆写丢失）。若要改自己的指标副本，请换一个新的文件名和 `id`。

## 2. 非沙箱权限风险（重要安全提示）

自定义 JS 指标与 OpenScript 有本质区别：

| 对比项 | 自定义 JS 指标（本文） | OpenScript（见 [openscript.md](./openscript.md)） |
|:--|:--|:--|
| 执行位置 | 浏览器页面上下文直接执行 ES module | 编译成指令数据 JSON，由服务端 Python runner 解释 |
| 权限 | **无沙箱、全权限**：可读 DOM、读本地存储、带当前登录 session 直接调用 `/api/v1/*`（包括下单写接口）与任意同源/跨源请求 | **沙箱**：无网络、无文件、无 DOM 权限，只能发内建指令 |
| 安全要求 | **只安装可信来源的代码**；安装前通读源码 | 语言级隔离，但仍需自行核对交易逻辑风险 |

`custom_indicators.py` 只是原样以 `text/javascript` 提供文件，不做代码审查也不做权限隔离。第三方 `.js` 指标如果夹带恶意代码，可能利用你的已登录会话发起下单或读取敏感数据。

## 3. 指标元数据与导出契约

文件必须 **default-export 一个函数**，参数对象里取 `registerIndicator`（需要源序列取值时还有 `sourceValues`）。参考上游官方 `docs/custom-indicators.md` 的最小示例章节 最小示例：

```js
export default function ({ registerIndicator, sourceValues }) {
  registerIndicator({
    id: 'my-sma',
    name: 'My SMA',
    category: 'Custom',
    placement: 'onchart',
    inputs: [
      { key: 'length', type: 'number', label: 'Length', default: 20, min: 1, step: 1 },
      { key: 'source', type: 'source', label: 'Source', default: 'close' },
    ],
    plots: [
      { key: 'ma', type: 'line', title: 'MA', style: { color: '#4f8cff', lineWidth: 2 } },
    ],
    calc(bars, settings) {
      const src = sourceValues(bars, settings.source)
      const n = Number(settings.length)
      const ma = new Array(bars.length).fill(null)
      let sum = 0
      for (let i = 0; i < src.length; i++) {
        sum += src[i]
        if (i >= n) sum -= src[i - n]
        if (i >= n - 1) ma[i] = sum / n
      }
      return { ma }
    },
  })
}
```

### 字段逐项说明

- 顶层字段：
  - `id`（字符串）：指标唯一标识，建议与文件名主题对应且不撞内置 id。
  - `name`（字符串）：选择器与图例显示名。
  - `category`：填 `'Custom'`。
  - `placement`：`'onchart'`（主图叠加，如 K 线染色/均线）或 `'pane'`（独立副图面板，如四象副图）。
- `inputs`（设置项数组）：每项 `{ key, type, label, default, ... }`。支持类型有 `number`、`boolean`、`color`、`text`、`select`（配选项列表）、`source`（K 线价格源如 `'close'`）。**每个 input 必须提供 `default`**，图表会用 `settings[key]` 传入当前生效值。四象只暴露一个 `symbol`（`text`）覆盖项，`SZ`/`DL` 写死在常量里不暴露。
- `plots`（绘图序列声明数组）：如 `{ key: 'ma', type: 'line', title: 'MA', style: { color, lineWidth } }`。`calc` 返回对象的键必须与每个 plot 的 `key` 对应。
- `calc(bars, settings, store)`：
  - `bars` 元素形如 `{ time, open, high, low, close, volume, ... }`（`time` 为 UTC 秒时间戳；宿主提供时还可能带 `oi`/`delta`）。
  - 返回值：对每个 plot key 返回一个与 `bars.length` **严格相等长度**的数组。
  - **缺失与预热期用 `null`**，不要用 `0` 冒充缺失：`0` 在原生渲染里是有效数值（会画在 0 轴上），`null` 才会按缺口跳过不画。
- 进阶可选成员（四象/乾坤有使用，普通指标按需选用）：`attach(ctx)`（挂载时启动异步取数、定时刷新与事件清理，用 `AbortController` 在清理时中止请求；`ctx.store` 存实例私有状态，`ctx.settings()` 读参数，`ctx.bars()` 读当前 bars，`ctx.interval()`/`ctx.dataContext?.()` 读当前图表周期与交易所标的）、`draws`（自定义画布图形如 `box`/`line`）、`table`（右上角状态表）、`barColors`（主图 K 线着色）。需要走行情接口时可参考四象用同源 `fetch('/api/v1/history', ...)`（POST 带 `symbol, exchange, interval, start_date, end_date`），不写死任何本地端口。

## 4. 添加后在哪里设置与移除

在 `/charts` 图表上已添加的指标标签处打开设置（齿轮/参数），即可修改 `inputs` 里暴露的参数（修改后立即按新 `settings` 调 `calc` 重算）；移除指标不会删除目录里的 `.js` 文件。若要卸载自写指标，删掉 `app/strategies/indicators/` 里对应的 `.js` 文件后重开指标选择器即可。

## 相关文档

- [四象与乾坤内置指标指南](./sixiang-qiankun.md)
- [OpenScript 脚本指南](./openscript.md)
- [Python 策略托管指南](./python-strategies.md)
- [SECURITY.md（安全政策）](../../SECURITY.md)

- [免责声明](../../DISCLAIMER.md)（非官方整合与商标声明、金融与 AI 风险揭示、许可分层与源码义务）
