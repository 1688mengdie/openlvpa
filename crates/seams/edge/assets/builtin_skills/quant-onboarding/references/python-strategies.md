# Python 策略托管指南：`/python` 目录契约、调度、环境变量与生命周期

> - 来源：`docs/userguide/20-python-strategies/README.md`（并参考已核对的官方在线页 `https://docs.openalgo.in/new-features/python-strategy-hosting.md`）
> - 来源 URL：`https://github.com/marketcalls/openalgo/blob/59a10bb488eda1c590c1013a6da795e5a1c4a957/docs/userguide/20-python-strategies/README.md`、`https://docs.openalgo.in/new-features/python-strategy-hosting.md`
> - 上游仓库：`https://github.com/marketcalls/openalgo`
> - 整理入库日期：2026-12-31
> - 上游版本：59a10bb488eda1c590c1013a6da795e5a1c4a957（源文件日期 2026-12-31）
> - 许可：`AGPL-3.0-only`
> - 声明：本文为 OpenLVPA 中文翻译整理稿，非 OpenAlgo 官方原版。

## 1. 外部跑 Python 与内置 `/python` 托管的区别

OpenAlgo 支持两种用 Python 的方式，底层调用的是**同一套 OpenAlgo `/api/v1/*` 接口**：

1. **外部 Python 客户端**：在你自己的电脑或服务器里写脚本，通过 `openalgo` Python SDK 或直接 HTTP 请求连 OpenAlgo 实例，进程由你自己管。
2. **内置 Python 策略托管（`/python`）**：平台帮你存脚本、拉起子进程、按交易日历定时启停，并在网页里看每个策略的运行日志。

- SDK 常见方法：`placeorder`、`placesmartorder`、`basketorder` 等（注意官方 SDK 方法名**不带下划线**，如 `placeorder` 而非 `place_order`；具体方法名以 `openalgo` Python SDK 参考为准）。
- Python 里算指标用的是 **`openalgo.ta`** 库；它和网页 `/charts` 的 JavaScript 自定义指标、OpenScript 是**三套相互独立的体系**，函数签名与参数不要互相照搬。

## 2. 目录、文件与大小限制

在 OpenLVPA MiniApp 内（对应上游相对路径）：

- **托管脚本存放目录**：`strategies/scripts/`（即 `<MiniApp根>\app\strategies\scripts\`）。
- **托管配置文件**：`strategies/strategy_configs.json`（同目录下，记录各策略调度与参数配置）。
- 平台还自带可一键复制改写的 **Example Strategy Template（示例策略模板）**，新手第一次不要从零写框架，用模板改最稳。
- 上传限制：在 `/python` 页面点 **Add Strategy**，填策略名并上传 `.py` 文件，**单个文件不能超过 1 MB**。
- Docker 部署时 `strategies` 目录挂为命名卷，容器重建后脚本与配置仍在。

> **安全提醒**：通过托管上传的 `.py` 是作为**你服务器上的普通 Python 程序直接执行**的，没有任何沙箱！它能访问文件、网络、环境变量，也能通过 API 下单。绝不从陌生人手里下载一个 `.py` 不看内容就点 Start——上传前逐行审阅代码。

## 3. 新建与调度设置（5 步）

1. 先在 `/broker` 连接好目标券商/数据源，并在 `/apikey` 生成 API Key。
2. 从侧边栏打开 **Python Strategies**，或直接进 `/python`。
3. 点 **Add Strategy**，填策略名，上传 `.py` 文件（≤1MB）或复制模板改写。
4. **选择交易所（Exchange）**：下拉框只列出当前券商插件支持的交易所（初始为券商默认项）。这个选择决定平台用**哪个交易所的交易日历和交易时段窗口**来调度你的脚本——但它不会替你改代码里的请求参数，**你的脚本在每次 API 请求里仍然必须自己传正确的 `symbol` 和 `exchange`**。
5. **必须设置调度时间（必填项，不能禁用成「永不调度」）**，然后点上传保存。启动前先核对策略卡片上显示的调度信息是否符合预期。

### 调度规则细节（时区与国内环境差异）

- 上游原文规定**所有调度时间为 IST（印度标准时间，24 小时制）**，跟随交易日历数据库（含节假日、半天交易与特殊交易日）。在某交易所日历下运行时，进程会停在「配置的停止时间」与「该交易所收盘时间」两者中**更早**的那个时刻。
  - **OpenLVPA 国内使用提示**：如果你交易国内期货或 A 股，务必先在 Analyzer 下实测一次调度触发时间，确认你的发行环境日历/时区配置与你的预期一致（不要想当然以为页面显示的 09:00 就是北京时间 09:00）；不要假设所有交易所都按 NSE 的交易时段运行。
- **Start 按钮的两种结果**：
  - 当前在可交易窗口内 → **立即启动进程**；
  - 当前不在可交易窗口内 → 把策略标记为 **Scheduled（已排程）**，等调度时间到了再自动启动。
  - **关键提醒**：卡片显示 `Scheduled` **不是「进程已经在运行」的证明**！要看清 Start 接口返回的提示消息和卡片状态。`Cancel` 取消的是「Scheduled 待启动」计划；`Stop` 结束的是「正在运行的进程」。调度时间是必配项，只能修改不能关掉。

### Master Contract 前置门槛

- **合约主表必须处于 Ready 状态，策略才允许启动**！如果策略都在等主表下载，策略列表页会提供检查/触发下载的操作按钮。
- 启动后去看日志：点 Start 返回成功不代表脚本之后没崩，也不代表它成功发出了订单。看日志里真实的 `ping()`、查资金或信号打印输出确认。

## 4. 加密 24/7（Run 24/7）运行模式

对于 `CRYPTO` 交易所的策略，界面提供 **Run 24/7** 开关（新建策略和 Edit Schedule 里都有）：

- 开启后：**一周 7 天连续运行**，不受每日停止时间限制，也不查印度交易所节假日休市表，卡片上会显示 **24/7** 标识。
- 关掉它则可以自选具体运行星期和起止小时。加密定时窗口允许**跨午夜**（例如 22:00 到次日 02:00）；但**开始时间与停止时间完全相等会被拒绝**（平台无法判断你是想跑 0 小时还是 24 小时，真要全天连轴跑请用 Run 24/7）。
- **24/7 不等于永动机**：平台托管的 24/7 调度只负责拉起/保持进程，**不会替你自动续期过期的券商凭据**，也不会关闭你脚本自己写的「非交易时段不下单」判断；持续运行能否成立还取决于券商连接与你的策略逻辑本身。

## 5. 编辑器与运行控制（卡片 Editor）

点策略卡片的编辑进入 `/python/<strategyId>/edit`：

| 控件/快捷键 | 行为 |
|---|---|
| Save / `Ctrl+S`（Mac `Cmd+S`） | 把当前编辑器内容保存到文件，**下一次启动的进程**会读到这份文件（不会热改正在跑的进程内存） |
| Reset | 放弃未保存的修改，回退到上一次保存的内容 |
| Start | 启动**已保存**的文件（若有未保存改动，先保存或放弃再 Start） |
| Stop | 结束正在运行的策略进程 |
| Cancel | 取消排程中的定时自动启动 |
| View Logs | 打开日志查看器；离开编辑器前先保存或放弃未保存修改 |
| Fullscreen / `F11` | 进入全屏编辑；按 `Esc` 退出全屏（Start/Stop/Cancel 和日志在全屏下依然可用） |
| Export | 下载已保存版本或服务端当前内容版本到本地备份 |

- **正在运行的策略在编辑器里自动变为只读（read-only）**：想改代码先 Stop 停止进程再改、保存。`Edit Schedule` 在策略运行中同样拒绝修改。
- **停止 Python 进程 ≠ 平掉持仓！** 这句话官方用加粗强调：点 Stop 只是把 Python 子进程终止了，它在券商账户里已经开出来的持仓**还留在那里**。平仓逻辑必须由你策略代码自己实现并验证，或者在 Stop 之后你亲自去持仓页/券商终端核对订单与持仓并手动处理。
- **登出网页不会停止托管策略**：关掉浏览器、登出 OpenAlgo，托管的 Python 进程照样在后台跑。
- **切换券商限制**：如果当前有绑定该券商的实盘自动化策略还在运行，平台会拒绝切换券商；先把相关实盘策略停掉并处理好敞口再切。

## 6. 脚本怎么拿到 API Key 和连接地址（环境变量）

不要把自己的 API Key 硬编码写进上传的 `.py` 源文件里！托管父进程启动子进程时会自动注入以下环境变量：

| 环境变量 | 内容 |
|---|---|
| `STRATEGY_ID` | 该托管策略的唯一 ID |
| `STRATEGY_NAME` | 策略名称 |
| `OPENALGO_STRATEGY_EXCHANGE` | 你在卡片上选择的 Exchange（如 `SHFE` 或 `CRYPTO`） |
| `OPENALGO_HOST` | 当前 OpenAlgo 后端真实访问地址（`http://127.0.0.1:<实际port>`） |
| `OPENALGO_API_KEY` | 当前用户的 API Key（在可用时注入） |

标准连接写法（用官方 SDK）：

```python
import os
from openalgo import api

client = api(
    api_key=os.environ['OPENALGO_API_KEY'],
    host=os.environ['OPENALGO_HOST'],
)
print(client.ping())
```

如果你的脚本不装官方 `openalgo` 包，直接用环境变量里的两个值发 HTTP POST 到 `f"{os.environ['OPENALGO_HOST']}/api/v1/history"` 等接口即可，同样无需手写端口。

### 依赖包安装边界

- 策略子进程运行在 **OpenAlgo 后端所用的同一个 Python 环境**里（OpenLVPA 中即 MiniApp 内置的 `python/python.exe` 环境），**平台不会给每个策略单独创建虚拟环境（venv）**。
- 如果你的脚本需要第三方库（如 numpy、pandas 或特定指标库），该包必须已安装在 OpenAlgo 使用的 Python 环境里。缺包时报 `ModuleNotFoundError`，去策略日志里看具体缺哪个包。
- 策略专属的环境变量配置可在策略列表对应入口设置（覆盖/补充该策略子进程环境）。

## 7. 隔离、沙箱与 Analyzer 的边界（重要安全认知）

- 托管器负责**子进程生命周期管理**（启动、停止、定时调度、stdout/stderr 收集与单实例运行归属），但它**不是安全沙箱**：Python 代码以运行 OpenAlgo 的系统用户权限在本机执行。
- **Analyzer 模拟模式限制的是「走 OpenAlgo 下单接口的单子」**！如果你的 Python 脚本绕过 OpenAlgo，自己在代码里直接 `import` 券商官方 SDK 去连券商真实接口，那 Analyzer 根本管不着它——这种直连行为完全脱离模拟保护。因此托管脚本必须规范地走 `OPENALGO_HOST` 与 `OPENALGO_API_KEY` 调 OpenAlgo 原生接口，才能在 Analyzer 下被正确纳入模拟账本保护。
- 同理，OpenLVPA 建议配合 `semi_auto` 订单模式或 MCP 只读保护使用；但记住 Python 子进程如果拿到有效 API Key，在 `auto` 模式下就有直接下单权限，务必先在 Analyzer 下充分验证。

## 8. 日志位置、重启恢复与实盘前彩排清单

### 日志查看

- 点卡片 **View Logs** 打开 `/python/<strategyId>/logs` 页面。
- 每次运行的标准输出（`print`）与报错堆栈（stderr）写入 `log/strategies/` 目录下按次生成的文件，上游日志时间戳使用 IST。
- 常见看日志排错点：启动即报缺包、API Key 鉴权失败、合约代码错误、你自己打印的行情/条件诊断信息。
- 清理日志前**先 Stop 策略**（进程正在写文件时清理容易导致查看器状态不一致）。

### 服务重启后的恢复

OpenAlgo 服务重启后，托管器会**恢复各策略的调度计划**，并对账恢复数据库里记录为「运行中」的策略进程。

**但这只是「进程拉起来」的恢复，不代表你的脚本记得重启前的持仓状态！** 如果你的脚本内部用内存变量记「我是否已经开仓」，重启后变量清零了，它可能会重复开仓！所以：
- 策略状态应尽量能从券商持仓/订单查询中重建（或用持久化状态文件 + 启动时核对）；
- 重启恢复后，先查券商订单和持仓，确认状态对得上，再放心让它发新的入场单。

### 实盘前 5 步彩排流程（照做不踩坑）

1. 打开 **Analyze** 并核对顶栏 Analyze 徽标亮起，再启动托管脚本。
2. 检查模拟账本（`/sandbox`、订单簿、成交簿、持仓、资金）与脚本日志是否一致。
3. 在模拟下完整演练一遍：入场 → 出场 → 跨调度边界（开盘/收盘自动起停）→ **中途手动重启一次进程验证脚本的持仓恢复逻辑**。
4. 结束演练并人工核对无遗留测试仓位后，再考虑切换模式。
5. 真要上 Live 时：再次核对券商账户、合约代码（`symbol`+`exchange`）、产品类型（`product`）和下单手数（`quantity`），最小手数起步，并打开券商官方终端在旁边盯着。

### 最后一条铁律：超时绝不自动重发

网络超时、连接断开或响应里没拿到 `orderid`，订单在券商那边的真实状态就是**未知**——可能已经成交了。**绝不自动重发同一笔入场单**：先去查订单簿（order book）、成交簿（trade book）和持仓（positions）。如果收到篮子单响应，可能存在部分成交（逐腿核对）；如果处于 `semi_auto` 模式，返回成功只是进了 Action Center 待审批队列，**同样不是成交**。
