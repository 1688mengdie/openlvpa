const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const APP_DIR = process.cwd();
const BACKEND_DIR = path.join(APP_DIR, 'backend');
const PYTHON_EXE = path.join(APP_DIR, 'runtime', process.platform === 'win32' ? 'python.exe' : path.join('bin', 'python3'));

const I18N = {
  'zh-CN': {
    'Dashboard': '仪表盘', 'Positions': '持仓', 'Orderbook': '订单簿', 'Order Book': '订单簿', 'Tradebook': '成交簿', 'Trade Book': '成交簿',
    'Trading': '交易', 'Agent': '智能体', 'Platforms': '平台', 'Strategies': '策略',
    'Logs': '日志', 'Tools': '工具', 'Holdings': '持仓', 'Alerts': '告警',
    'Settings': '设置', 'Search': '搜索', 'Admin': '管理', 'Profile': '个人资料',
    'Orders': '订单', 'Positions & Holdings': '持仓与库存', 'Sandbox': '沙盒', 'Analytics': '分析',
    'Analyzer': '分析器', 'Python Strategies': 'Python 策略', 'Flow Editor': '流程编辑器',
    'PnL Tracker': '盈亏追踪', 'Master Contract': '合约主表', 'Connected devices': '已连接设备',
    'Leverage': '杠杆', 'Historify': '历史数据', 'Scalping': '短线交易', 'Action Center': '操作中心',
    'Home': '首页', 'Books': '账簿', 'Terminals': '终端', 'Automate': '自动化', 'Data': '数据',
    'System': '系统', 'Docs': '文档', 'Welcome': '欢迎', 'Loading…': '正在加载…',
    'Symbol': '代码', 'Exchange': '交易所', 'Status': '状态', 'Qty': '数量', 'Quantity': '数量',
    'Action': '操作', 'Product': '产品', 'Order ID': '订单号', 'LTP': '最新价', 'Time': '时间',
    'Actions': '操作', 'Type': '类型', 'Price': '价格', 'Total': '总计', 'Expiry': '到期日',
    'SELL': '卖出', 'BUY': '买入', 'Strategy': '策略', 'Refresh': '刷新', 'Kind': '种类',
    'Side': '方向', 'Trigger': '触发', 'Broker API': '券商接口', 'Date': '日期', 'Start': '开始',
    'Strike': '行权价', 'Active': '启用', 'Name': '名称', 'Filters': '筛选', 'Source': '来源',
    'All': '全部', 'Broker': '券商', 'Interval': '周期', 'Avg Price': '均价', 'Message': '消息',
    'Webhook URL': 'Webhook 地址', 'Run': '运行', 'Check': '检查', 'Default': '默认', 'Condition': '条件',
    'Year': '年份', 'Description': '描述', 'Export': '导出', 'Segment': '板块', 'Off': '关闭',
    'Value': '数值', 'Strategy Name': '策略名称', 'Position': '持仓', 'Product Type': '产品类型',
    'Daily': '日线', 'Options': '期权', 'Disabled': '已禁用', 'Legs': '腿数', 'Mode': '模式',
    'Runs': '运行记录', 'Indicators': '指标', 'Expiry Date': '到期日期', 'Timestamp': '时间戳',
    'Period': '周期', 'Entry': '入场', 'Label': '标签', 'Username': '用户名', 'Invested': '已投入',
    'Hours': '小时', 'Net': '净额', 'Tool': '工具', 'Lots': '手数', 'Added': '已添加',
    'Futures': '期货', 'Failed': '失败', 'Exit': '退出', 'Bot': '机器人', 'Delete': '删除',
    'Close': '关闭', 'Yes': '是', 'Direction': '方向', 'Spot': '现货', 'Order Status': '订单状态',
    'Task': '任务', 'Data source': '数据源', 'Portfolio': '组合', 'Compare': '对比', 'Variable': '变量',
    'Minutes': '分钟', 'Endpoint': '接口端点', 'Performance': '绩效', 'Window': '窗口', 'Avg': '均值',
    'Days': '天数', 'Market': '市场', 'Price Type': '价格类型', 'Start Time': '开始时间', 'End Time': '结束时间',
    'Operator': '运算符', 'Broker order id': '券商订单号', 'Turnover': '成交额', 'Lot Qty': '每手数量',
    'Trade Value': '成交金额', 'Latency': '延迟', 'Leg': '腿', 'Reorder columns': '调整列顺序',
    'Password': '密码', 'Median': '中位数', 'From': '从', 'Unrealized': '未实现盈亏', 'Positional Greeks': '持仓希腊值',
    'API key': 'API 密钥', 'API Key': 'API 密钥', 'Host': '主机', 'Main navigation and quick access links': '主导航与快捷链接',
    'Count': '计数', 'Scope': '范围', 'New Price': '新价格', 'Model': '模型', 'Duration': '持续时长',
    'Bar Style': 'K线样式', 'Column settings': '列设置', 'Client IP': '客户端 IP', 'Timeframe': '时间框架',
    'Option Chain': '期权链', 'Updated': '已更新', 'Bar Data': 'K线数据', 'CAGR': '年化增长率',
    'Total Requests': '总请求数', 'Worst': '最差', 'Depth': '深度', 'Difference': '差值', 'Max DD': '最大回撤',
    'Chain settings': '链设置', 'Wait Duration': '等待时长', 'Max Strike': '最高行权价', 'Min': '最小', 'Best': '最佳',
    'Saved webhook': '已保存的 Webhook', 'Weight': '权重', 'Target': '目标', 'Outcome': '结果', 'Modify Order': '修改订单',
    'Errors': '错误', 'Avg Duration': '平均时长', 'Contribution': '贡献', 'ATM': '平值', 'Not ready': '未就绪',
    'Own Return': '自身收益', 'Navigation Menu': '导航菜单', 'Current': '当前', 'Method': '方法', 'Delete Strategy': '删除策略',
    'Square Off': '平仓', 'No trades': '暂无成交', 'Windows': '时间窗', 'page': '页', 'Closed Exchanges': '已休市交易所',
    'Strike Count': '行权价数量', 'Option Type': '期权类型', 'Target Time': '目标时间', 'NSE/BSE Only': '仅限 NSE/BSE',
    'Trading Hours': '交易时段', 'Breakevens': '盈亏平衡点', 'Instrument Type': '标的类型', 'Historify DB': '历史数据库',
    'No orders': '暂无订单', 'Open Source Algo Platform for Everyone': '面向每个人的开源量化交易平台',
    'IP Address': 'IP 地址', 'Device': '设备', 'Hidden': '已隐藏', 'Place Order': '下单',
    'Confirm New Password': '确认新密码', 'New Password': '新密码', 'This device': '本设备', 'Login page': '登录页',
    'Today': '今天', 'No positions or trades today': '今日暂无持仓或成交', 'Keyboard Shortcuts': '键盘快捷键',
    'Expiration': '到期日', 'Open': '开盘', 'Webhook Secret': 'Webhook 密钥', 'Number of Inputs': '输入参数个数',
    'Schedule Type': '调度类型', 'Replay': '回放', 'Charges': '费用', 'Net Qty': '净数量', 'Seconds': '秒',
    'Min Strike': '最低行权价', 'Schedule': '计划', 'OpenAlgo Account': 'OpenAlgo 账户', 'Last Started': '上次启动',
    'Reconciliation': '对账', 'Selected': '已选', 'Length': '长度', 'P&L': '盈亏', 'Search underlying...': '搜索标的…',
    'Max drawdown': '最大回撤', 'Weekly': '周线', 'P&L by position': '按持仓统计盈亏', 'Trades': '成交', 'Volume': '成交量',
    'Enter 6-digit TOTP': '输入 6 位动态验证码', 'TOTP': '动态口令', 'High': '最高', 'Low': '最低', 'Bid': '买价',
    'Lot Size': '每手股数', 'Ask': '卖价', 'Funds': '资金', 'Live': '实盘', 'User ID': '用户 ID', 'Theta': 'Theta',
    'Gamma': 'Gamma', 'Delta': 'Delta', 'Vega': 'Vega', 'Place order': '下单', 'Price type': '价格类型', 'Long Call': '买入看涨',
    'Edit Strategy': '编辑策略', 'Remove': '移除', 'Open interest': '未平仓量', 'Monthly': '月线', 'Underlying': '标的',
    'Calendar': '日历', 'Account': '账户', 'Enter your User ID': '输入用户 ID', 'Enter your Password': '输入密码', 'Market data': '行情数据',
    'Back to Dashboard': '返回仪表盘', 'Cancel': '取消', 'Save': '保存', 'Submit': '提交', 'Edit': '编辑',
    'Create': '创建', 'Add': '添加', 'Update': '更新', 'Confirm': '确认', 'Apply': '应用', 'Reset': '重置',
    'Clear': '清空', 'Cancel All': '全部撤单', 'Get Quote': '获取行情', 'Subscribe LTP': '订阅最新价', 'Subscribe Quote': '订阅行情',
    'Order book': '订单簿', 'History': '历史', 'Charts': '图表', 'Chart': '图表', 'Chart interval': '图表周期',
    'Drawdown': '回撤', 'Win rate': '胜率', 'Sharpe': '夏普比率', 'Profit factor': '盈亏比', 'Backtest': '回测',
    'Strategy Logs': '策略日志', 'Configuration': '配置', 'Enabled': '已启用', 'Up': '涨', 'Down': '跌',
    'Prev close': '昨收', 'Spread': '价差', 'Open Position': '开仓', 'Close Positions': '平掉持仓', 'Market Timings': '市场交易时间',
    'Smart Order': '智能订单', 'Options Order': '期权下单', 'Margin': '保证金', 'Available': '可用', 'Used': '已用',
    'Balance': '余额', 'Return': '收益率', 'Returns': '收益', 'Invested Value': '投入金额', 'Current Value': '当前市值',
    'Day P&L': '当日盈亏', 'Total P&L': '总盈亏', 'Realized': '已实现盈亏', 'Average': '平均值', 'Change': '涨跌',
    'Change %': '涨跌幅', 'Previous Close': '昨收', 'Open Price': '开盘价', 'High Price': '最高价', 'Low Price': '最低价',
    'Trading Dashboard': '交易仪表盘', 'Investor Summary': '投资者摘要', 'Search Results': '搜索结果',
    'Chartink Strategies': 'Chartink 策略', 'Telegram Bot': 'Telegram 机器人', 'Portfolio Backtester': '组合回测器',
    'Collapse': '收起', 'Menu': '菜单', 'More': '更多', 'Backtester': '回测器',
    'Approve or reject': '审批或拒绝', 'Question': '问题', 'Sign in': '登录', 'Could not run': '无法运行',
    'Engine off': '引擎已关闭', 'Skills': '技能', 'Alerts stopped': '告警已停止', 'Inbox': '收件箱',
    'Open the engine settings': '打开引擎设置', 'Open the WhatsApp page': '打开 WhatsApp 页面',
    "Open the connector's page": '打开连接器页面', 'Open the automation': '打开自动化',
    'What waits on you: approvals, questions, sign-ins and routines that could not run. Results go to each bot\'s chat.': '等待您处理的事项：审批、问题、登录和未能运行的例行任务。结果会发送到各机器人的聊天。',
    'Retry': '重试', 'Reading the inbox': '正在读取收件箱', 'Nothing waits on you.': '暂无待处理事项。',
    'When a bot needs an approval, an answer or a sign-in, or a routine could not run, it shows up here. What a routine found goes to its bot\'s chat.': '当机器人需要审批、答复或登录，或例行任务无法运行时，会显示在此处。例行任务的发现会发送到对应机器人的聊天。',
    'All items': '全部事项', 'Dismiss': '忽略', 'Open on the Trading page': '在交易页面打开',
    'Open the chat': '打开聊天', 'This goes to the Sandbox.': '此操作将进入沙盒。',
    'A note for the bot (optional)': '给机器人的备注（可选）', 'Approve': '批准', 'Reject': '拒绝',
    'Turn on': '开启', 'Not now': '稍后',
  },
  'zh-TW': {
    'Dashboard': '儀表板', 'Positions': '持倉', 'Orderbook': '委託簿', 'Order Book': '委託簿', 'Tradebook': '成交簿', 'Trade Book': '成交簿',
    'Trading': '交易', 'Agent': '智慧代理人', 'Platforms': '平台', 'Strategies': '策略',
    'Logs': '日誌', 'Tools': '工具', 'Holdings': '庫存', 'Alerts': '警示',
    'Settings': '設定', 'Search': '搜尋', 'Admin': '管理', 'Profile': '個人資料',
    'Orders': '委託單', 'Positions & Holdings': '持倉與庫存', 'Sandbox': '沙箱', 'Analytics': '分析',
    'Analyzer': '分析器', 'Python Strategies': 'Python 策略', 'Flow Editor': '流程編輯器',
    'PnL Tracker': '損益追蹤', 'Master Contract': '合約主表', 'Connected devices': '已連線裝置',
    'Leverage': '槓桿', 'Historify': '歷史資料', 'Scalping': '短線交易', 'Action Center': '操作中心',
    'Home': '首頁', 'Books': '帳簿', 'Terminals': '終端', 'Automate': '自動化', 'Data': '資料',
    'System': '系統', 'Docs': '文件', 'Welcome': '歡迎', 'Loading…': '正在載入…',
    'Symbol': '代碼', 'Exchange': '交易所', 'Status': '狀態', 'Qty': '數量', 'Quantity': '數量',
    'Action': '操作', 'Product': '產品', 'Order ID': '訂單號', 'LTP': '最新價', 'Time': '時間',
    'Actions': '操作', 'Type': '類型', 'Price': '價格', 'Total': '總計', 'Expiry': '到期日',
    'SELL': '賣出', 'BUY': '買入', 'Strategy': '策略', 'Refresh': '重新整理', 'Kind': '種類',
    'Side': '方向', 'Trigger': '觸發', 'Broker API': '券商介面', 'Date': '日期', 'Start': '開始',
    'Strike': '履約價', 'Active': '啟用', 'Name': '名稱', 'Filters': '篩選', 'Source': '來源',
    'All': '全部', 'Broker': '券商', 'Interval': '週期', 'Avg Price': '均價', 'Message': '訊息',
    'Webhook URL': 'Webhook 位址', 'Run': '執行', 'Check': '檢查', 'Default': '預設', 'Condition': '條件',
    'Year': '年份', 'Description': '描述', 'Export': '匯出', 'Segment': '板塊', 'Off': '關閉',
    'Value': '數值', 'Strategy Name': '策略名稱', 'Position': '持倉', 'Product Type': '產品類型',
    'Daily': '日線', 'Options': '選擇權', 'Disabled': '已停用', 'Legs': '腳數', 'Mode': '模式',
    'Runs': '執行記錄', 'Indicators': '指標', 'Expiry Date': '到期日期', 'Timestamp': '時間戳',
    'Period': '週期', 'Entry': '進場', 'Label': '標籤', 'Username': '使用者名稱', 'Invested': '已投入',
    'Hours': '小時', 'Net': '淨額', 'Tool': '工具', 'Lots': '手數', 'Added': '已新增',
    'Futures': '期貨', 'Failed': '失敗', 'Exit': '退出', 'Bot': '機器人', 'Delete': '刪除',
    'Close': '關閉', 'Yes': '是', 'Direction': '方向', 'Spot': '現貨', 'Order Status': '訂單狀態',
    'Task': '任務', 'Data source': '資料來源', 'Portfolio': '投資組合', 'Compare': '比較', 'Variable': '變數',
    'Minutes': '分鐘', 'Endpoint': '端點', 'Performance': '績效', 'Window': '視窗', 'Avg': '均值',
    'Days': '天數', 'Market': '市場', 'Price Type': '價格類型', 'Start Time': '開始時間', 'End Time': '結束時間',
    'Operator': '運算子', 'Broker order id': '券商訂單號', 'Turnover': '成交額', 'Lot Qty': '每手數量',
    'Trade Value': '成交金額', 'Latency': '延遲', 'Leg': '腳', 'Reorder columns': '調整欄順序',
    'Password': '密碼', 'Median': '中位數', 'From': '從', 'Unrealized': '未實現損益', 'Positional Greeks': '持倉希臘值',
    'API key': 'API 金鑰', 'API Key': 'API 金鑰', 'Host': '主機', 'Main navigation and quick access links': '主導覽與快捷連結',
    'Count': '計數', 'Scope': '範圍', 'New Price': '新價格', 'Model': '模型', 'Duration': '持續時間',
    'Bar Style': 'K線樣式', 'Column settings': '欄設定', 'Client IP': '用戶端 IP', 'Timeframe': '時間框架',
    'Option Chain': '選擇權鏈', 'Updated': '已更新', 'Bar Data': 'K線資料', 'CAGR': '年化增長率',
    'Total Requests': '總請求數', 'Worst': '最差', 'Depth': '深度', 'Difference': '差值', 'Max DD': '最大回撤',
    'Chain settings': '鏈設定', 'Wait Duration': '等待時間', 'Max Strike': '最高履約價', 'Min': '最小', 'Best': '最佳',
    'Saved webhook': '已儲存的 Webhook', 'Weight': '權重', 'Target': '目標', 'Outcome': '結果', 'Modify Order': '修改訂單',
    'Errors': '錯誤', 'Avg Duration': '平均時間', 'Contribution': '貢獻', 'ATM': '平值', 'Not ready': '未就緒',
    'Own Return': '自身收益', 'Navigation Menu': '導覽選單', 'Current': '目前', 'Method': '方法', 'Delete Strategy': '刪除策略',
    'Square Off': '平倉', 'No trades': '暫無成交', 'Windows': '時間窗', 'page': '頁', 'Closed Exchanges': '已休市交易所',
    'Strike Count': '履約價數量', 'Option Type': '選擇權類型', 'Target Time': '目標時間', 'NSE/BSE Only': '僅限 NSE/BSE',
    'Trading Hours': '交易時段', 'Breakevens': '損益平衡點', 'Instrument Type': '標的類型', 'Historify DB': '歷史資料庫',
    'No orders': '暫無訂單', 'Open Source Algo Platform for Everyone': '面向每個人的開源量化交易平台',
    'IP Address': 'IP 位址', 'Device': '裝置', 'Hidden': '已隱藏', 'Place Order': '下單',
    'Confirm New Password': '確認新密碼', 'New Password': '新密碼', 'This device': '本裝置', 'Login page': '登入頁',
    'Today': '今天', 'No positions or trades today': '今日暫無持倉或成交', 'Keyboard Shortcuts': '鍵盤快速鍵',
    'Expiration': '到期日', 'Open': '開盤', 'Webhook Secret': 'Webhook 金鑰', 'Number of Inputs': '輸入參數個數',
    'Schedule Type': '排程類型', 'Replay': '重播', 'Charges': '費用', 'Net Qty': '淨數量', 'Seconds': '秒',
    'Min Strike': '最低履約價', 'Schedule': '排程', 'OpenAlgo Account': 'OpenAlgo 帳戶', 'Last Started': '上次啟動',
    'Reconciliation': '對帳', 'Selected': '已選', 'Length': '長度', 'P&L': '損益', 'Search underlying...': '搜尋標的…',
    'Max drawdown': '最大回撤', 'Weekly': '週線', 'P&L by position': '按持倉統計損益', 'Trades': '成交', 'Volume': '成交量',
    'Enter 6-digit TOTP': '輸入 6 位動態驗證碼', 'TOTP': '動態口令', 'High': '最高', 'Low': '最低', 'Bid': '買價',
    'Lot Size': '每手股數', 'Ask': '賣價', 'Funds': '資金', 'Live': '實盤', 'User ID': '使用者 ID', 'Theta': 'Theta',
    'Gamma': 'Gamma', 'Delta': 'Delta', 'Vega': 'Vega', 'Place order': '下單', 'Price type': '價格類型', 'Long Call': '買入看漲',
    'Edit Strategy': '編輯策略', 'Remove': '移除', 'Open interest': '未平倉量', 'Monthly': '月線', 'Underlying': '標的',
    'Calendar': '日曆', 'Account': '帳戶', 'Enter your User ID': '輸入使用者 ID', 'Enter your Password': '輸入密碼', 'Market data': '行情資料',
    'Back to Dashboard': '返回儀表板', 'Cancel': '取消', 'Save': '儲存', 'Submit': '提交', 'Edit': '編輯',
    'Create': '建立', 'Add': '新增', 'Update': '更新', 'Confirm': '確認', 'Apply': '套用', 'Reset': '重設',
    'Clear': '清除', 'Cancel All': '全部撤單', 'Get Quote': '取得行情', 'Subscribe LTP': '訂閱最新價', 'Subscribe Quote': '訂閱行情',
    'Order book': '委託簿', 'History': '歷史', 'Charts': '圖表', 'Chart': '圖表', 'Chart interval': '圖表週期',
    'Drawdown': '回撤', 'Win rate': '勝率', 'Sharpe': '夏普比率', 'Profit factor': '盈虧比', 'Backtest': '回測',
    'Strategy Logs': '策略日誌', 'Configuration': '設定', 'Enabled': '已啟用', 'Up': '漲', 'Down': '跌',
    'Prev close': '昨收', 'Spread': '價差', 'Open Position': '開倉', 'Close Positions': '平掉持倉', 'Market Timings': '市場交易時間',
    'Smart Order': '智慧訂單', 'Options Order': '選擇權下單', 'Margin': '保證金', 'Available': '可用', 'Used': '已用',
    'Balance': '餘額', 'Return': '收益率', 'Returns': '收益', 'Invested Value': '投入金額', 'Current Value': '目前市值',
    'Day P&L': '當日損益', 'Total P&L': '總損益', 'Realized': '已實現損益', 'Average': '平均值', 'Change': '漲跌',
    'Change %': '漲跌幅', 'Previous Close': '昨收', 'Open Price': '開盤價', 'High Price': '最高價', 'Low Price': '最低價',
    'Trading Dashboard': '交易儀表板', 'Investor Summary': '投資者摘要', 'Search Results': '搜尋結果',
    'Chartink Strategies': 'Chartink 策略', 'Telegram Bot': 'Telegram 機器人', 'Portfolio Backtester': '組合回測器',
    'Collapse': '收起', 'Menu': '選單', 'More': '更多', 'Backtester': '回測器',
    'Approve or reject': '核准或拒絕', 'Question': '問題', 'Sign in': '登入', 'Could not run': '無法執行',
    'Engine off': '引擎已關閉', 'Skills': '技能', 'Alerts stopped': '警示已停止', 'Inbox': '收件匣',
    'Open the engine settings': '開啟引擎設定', 'Open the WhatsApp page': '開啟 WhatsApp 頁面',
    "Open the connector's page": '開啟連接器頁面', 'Open the automation': '開啟自動化',
    'What waits on you: approvals, questions, sign-ins and routines that could not run. Results go to each bot\'s chat.': '等待您處理的事項：核准、問題、登入和未能執行的例行任務。結果會傳送到各機器人的聊天。',
    'Retry': '重試', 'Reading the inbox': '正在讀取收件匣', 'Nothing waits on you.': '暫無待處理事項。',
    'When a bot needs an approval, an answer or a sign-in, or a routine could not run, it shows up here. What a routine found goes to its bot\'s chat.': '當機器人需要核准、答覆或登入，或例行任務無法執行時，會顯示在此處。例行任務的發現會傳送到對應機器人的聊天。',
    'All items': '全部事項', 'Dismiss': '略過', 'Open on the Trading page': '在交易頁面開啟',
    'Open the chat': '開啟聊天', 'This goes to the Sandbox.': '此操作將進入沙箱。',
    'A note for the bot (optional)': '給機器人的備註（可選）', 'Approve': '核准', 'Reject': '拒絕',
    'Turn on': '開啟', 'Not now': '稍後',
  },
};

const TRANSLATOR_SOURCE = `(function(){
if (window.__openalgoI18n) return;
window.__openalgoI18n = true;
var originals = new WeakMap();
var attrOriginals = new WeakMap();
var currentLocale = canonical(window.__openalgoLocale || 'zh-CN');
var currentTable = pick(currentLocale);
function canonical(locale) {
  var l = String(locale || '');
  if (l === 'zh-TW' || l.indexOf('zh-Hant') === 0 || l === 'zh-HK') return 'zh-TW';
  if (l.indexOf('zh') === 0) return 'zh-CN';
  return 'en-US';
}
function pick(locale) {
  var tables = window.__openalgoI18nTables;
  return tables ? (tables[locale] || null) : null;
}
function tr(s) {
  if (!currentTable || !s) return s;
  var key = s.trim();
  var hit = currentTable[key];
  return hit ? s.replace(key, hit) : s;
}
function isSkipped(el) {
  var tag = el.tagName;
  return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'PRE' || tag === 'TEXTAREA' || tag === 'NOSCRIPT' || !!el.isContentEditable;
}
function visitAttr(node, attr) {
  if (!node.hasAttribute(attr)) return;
  var cur = node.getAttribute(attr);
  var bag = attrOriginals.get(node) || {};
  var rec = bag[attr];
  var base = rec && rec.w === cur ? rec.b : cur;
  var next = tr(base);
  bag[attr] = { b: base, w: next };
  attrOriginals.set(node, bag);
  if (cur !== next) node.setAttribute(attr, next);
}
function visit(node) {
  if (node.nodeType === 3) {
    var parent = node.parentElement;
    if (!parent || isSkipped(parent)) return;
    var cur = node.nodeValue;
    var rec = originals.get(node);
    var base = rec && rec.w === cur ? rec.b : cur;
    var next = tr(base);
    originals.set(node, { b: base, w: next });
    if (cur !== next) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== 1 || isSkipped(node)) return;
  visitAttr(node, 'placeholder');
  visitAttr(node, 'title');
  var children = node.childNodes;
  for (var i = 0; i < children.length; i++) visit(children[i]);
}
function run() {
  if (document.body) visit(document.body);
}
function applyLocale(locale) {
  currentLocale = canonical(locale);
  currentTable = pick(currentLocale);
  document.documentElement.lang = currentLocale;
  run();
}
new MutationObserver(function(muts){
  for (var i = 0; i < muts.length; i++) {
    var m = muts[i];
    if (m.type === 'characterData') visit(m.target);
    else if (m.type === 'attributes') visitAttr(m.target, m.attributeName);
    else for (var j = 0; j < m.addedNodes.length; j++) visit(m.addedNodes[j]);
  }
}).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title'] });
window.addEventListener('message', function(e) {
  var d = e && e.data;
  if (!d) return;
  if (d.type === 'openbitfun:event' && d.event === 'localeChange' && d.payload && d.payload.locale) applyLocale(d.payload.locale);
  else if (d.jsonrpc === '2.0' && d.id === 'openalgo-init-locale' && d.result && d.result.locale) applyLocale(d.result.locale);
});
applyLocale(currentLocale);
function syncAlive() { fetch('/__openalgo_alive', { cache: 'no-store' }).catch(function(){}); }
syncAlive();
setInterval(syncAlive, 20000);
window.parent.postMessage({ jsonrpc: '2.0', id: 'openalgo-init-locale', method: 'openbitfun/request-locale', params: {} }, '*');
})();`;

const injectTag = (locale) => `<script>window.__openalgoLocale=${JSON.stringify(locale)};window.__openalgoI18nTables=${JSON.stringify(I18N).replace(/</g, '\\u003c')};${TRANSLATOR_SOURCE}</script>`;

let activeLocale = 'zh-CN';

let active = null;
let starting = null;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function portFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => {
      server.close(() => resolve(true));
    });
  });
}

async function pickProxyPort() {
  const file = path.join(APP_DIR, 'openalgo_ports.json');
  let port = null;
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')).proxyPort;
    if (Number.isInteger(saved) && saved > 1024 && saved < 65536) port = saved;
  } catch (e) {}
  if (port === null || !(await portFree(port))) port = await freePort();
  try { fs.writeFileSync(file, JSON.stringify({ proxyPort: port }), 'utf8'); } catch (e) {}
  return port;
}

function tail(buf, chunk, limit) {
  return (buf + chunk.toString('utf8')).slice(-limit);
}

function runMigration(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(PYTHON_EXE, [path.join('upgrade', 'migrate_all.py')], {
      cwd: BACKEND_DIR,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      killTree(child);
      reject(new Error(`OpenAlgo migration timed out: ${err || out}`));
    }, 120000);
    child.stdout.on('data', (chunk) => { out = tail(out, chunk, 8192); });
    child.stderr.on('data', (chunk) => { err = tail(err, chunk, 8192); });
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`OpenAlgo migration exited ${code}: ${err || out}`));
    });
  });
}

function writeEnv(values) {
  const envPath = path.join(BACKEND_DIR, '.env');
  const samplePath = path.join(BACKEND_DIR, '.sample.env');
  const base = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, 'utf8')
    : (fs.existsSync(samplePath) ? fs.readFileSync(samplePath, 'utf8') : '');
  const lines = base.split(/\r?\n/u);
  const seen = new Set();
  const next = lines.map((line) => {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/u.exec(line);
    if (!m || !(m[1] in values)) return line;
    seen.add(m[1]);
    return `${m[1]}=${JSON.stringify(values[m[1]])}`;
  }).filter((line, index, arr) => line !== '' || index < arr.length - 1);
  for (const key of Object.keys(values)) {
    if (!seen.has(key)) next.push(`${key}=${JSON.stringify(values[key])}`);
  }
  fs.writeFileSync(envPath, `${next.join('\n')}\n`, 'utf8');
}

function startProxy(backendPort, proxyPort, getLocale) {
  const backendOrigin = `http://127.0.0.1:${backendPort}`;
  const proxyOrigin = `http://127.0.0.1:${proxyPort}`;
  const server = http.createServer((req, res) => {
    const route = (req.url || '').split('?')[0];
    if (route === '/__openalgo_alive') {
      try { process.stderr.write('{}\n'); } catch (e) {}
      res.writeHead(204);
      res.end();
      return;
    }
    const headers = { ...req.headers };
    headers.host = `127.0.0.1:${backendPort}`;
    if (typeof headers.origin === 'string') headers.origin = backendOrigin;
    if (typeof headers.referer === 'string') headers.referer = headers.referer.replace(proxyOrigin, backendOrigin);
    const upstream = http.request({
      hostname: '127.0.0.1',
      port: backendPort,
      method: req.method,
      path: req.url,
      headers,
    }, (upRes) => {
      const upHeaders = { ...upRes.headers };
      delete upHeaders['x-frame-options'];
      if (typeof upHeaders['location'] === 'string') upHeaders['location'] = upHeaders['location'].split(backendOrigin).join(proxyOrigin);
      if (typeof upHeaders['content-security-policy'] === 'string') {
        upHeaders['content-security-policy'] = upHeaders['content-security-policy']
          .replace(/frame-ancestors[^;]*/gi, 'frame-ancestors *')
          .replace(/script-src\s+([^;]*)/gi, "script-src $1 'unsafe-inline'");
      }
      const contentType = String(upHeaders['content-type'] || '');
      const encoding = upHeaders['content-encoding'];
      if (contentType.toLowerCase().includes('text/html') && !encoding) {
        const pageLocale = new URL(req.url, proxyOrigin).searchParams.get('openalgo_locale') || getLocale();
        const chunks = [];
        upRes.on('data', (chunk) => chunks.push(chunk));
        upRes.on('end', () => {
          let html = Buffer.concat(chunks).toString('utf8').split(backendOrigin).join(proxyOrigin);
          if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, `${injectTag(pageLocale)}</body>`);
          else html += injectTag(pageLocale);
          delete upHeaders['etag'];
          delete upHeaders['last-modified'];
          const body = Buffer.from(html, 'utf8');
          upHeaders['content-length'] = String(body.length);
          res.writeHead(upRes.statusCode || 200, upHeaders);
          res.end(body);
        });
        upRes.on('error', () => res.destroy());
        return;
      }
      res.writeHead(upRes.statusCode || 200, upHeaders);
      upRes.pipe(res);
    });
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Bad Gateway');
    });
    req.pipe(upstream);
  });

  server.on('upgrade', (req, socket, head) => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const key = req.rawHeaders[i];
      let value = req.rawHeaders[i + 1];
      if (key.toLowerCase() === 'host') value = `127.0.0.1:${backendPort}`;
      if (key.toLowerCase() === 'origin') value = backendOrigin;
      if (key.toLowerCase() === 'referer') value = value.replace(proxyOrigin, backendOrigin);
      lines.push(`${key}: ${value}`);
    }
    const upstream = net.createConnection(backendPort, '127.0.0.1', () => {
      upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head && head.length) upstream.write(head);
      socket.pipe(upstream);
      upstream.pipe(socket);
    });
    const drop = () => { socket.destroy(); upstream.destroy(); };
    upstream.on('error', drop);
    socket.on('error', drop);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(proxyPort, '127.0.0.1', () => resolve(server));
  });
}

function waitHealthy(backendPort, child, getLog) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    child.once('exit', (code) => finish(new Error(`OpenAlgo backend exited ${code} early: ${getLog()}`)));
    child.once('error', finish);
    const tick = () => {
      if (settled) return;
      if (Date.now() - startedAt > 90000) {
        finish(new Error(`OpenAlgo backend readiness timed out: ${getLog()}`));
        return;
      }
      const req = http.get({ hostname: '127.0.0.1', port: backendPort, path: '/health/status', timeout: 2000 }, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          let ok = false;
          try { ok = res.statusCode === 200 && JSON.parse(Buffer.concat(chunks).toString('utf8')).serviceId === 'openalgo'; } catch (e) {}
          if (ok && !settled) { settled = true; resolve(); return; }
          setTimeout(tick, 250);
        });
      });
      req.on('error', () => setTimeout(tick, 250));
      req.on('timeout', () => req.destroy(new Error('health check timeout')));
    };
    setTimeout(tick, 250);
  });
}

const LAUNCHER_SOURCE = [
  'import os, runpy, sys, threading',
  'from flask_socketio import SocketIO',
  'sys.path.insert(0, os.getcwd())',
  'def _watch_life():',
  '    try:',
  '        fd = os.fdopen(3, "rb", buffering=0)',
  '        while fd.read(1):',
  '            pass',
  '    except Exception:',
  '        pass',
  '    timer = threading.Timer(35, lambda: os._exit(0))',
  '    timer.daemon = True',
  '    timer.start()',
  '    try:',
  '        from utils.shutdown import shutdown_runtime',
  '        shutdown_runtime()',
  '    finally:',
  '        os._exit(0)',
  'threading.Thread(target=_watch_life, daemon=True).start()',
  '_orig_run = SocketIO.run',
  'def _run_with_werkzeug(self, app, *args, **kwargs):',
  '    kwargs["allow_unsafe_werkzeug"] = True',
  '    return _orig_run(self, app, *args, **kwargs)',
  'SocketIO.run = _run_with_werkzeug',
  "runpy.run_path('app.py', run_name='__main__')",
  '',
].join('\n');

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else child.kill('SIGKILL');
  } catch (e) {}
}

function cleanup(entry) {
  if (!entry) return;
  if (entry.exitTimer) clearTimeout(entry.exitTimer);
  try { if (entry.server) entry.server.close(); } catch (e) {}
  if (entry.child && entry.child.exitCode === null) {
    try { entry.child.stdio[3].end(); entry.child.stdio[3].destroy(); } catch (e) {}
    entry.exitTimer = setTimeout(() => killTree(entry.child), 4000);
  }
  if (active === entry) active = null;
}

async function launch() {
  if (active) {
    const prev = active;
    cleanup(prev);
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 4000);
      if (prev.child.exitCode !== null) { clearTimeout(timer); resolve(); }
      else prev.child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
  }
  const backendPort = await freePort();
  const proxyPort = await pickProxyPort();
  const values = {
    FLASK_HOST_IP: '127.0.0.1',
    FLASK_PORT: String(backendPort),
    HOST_SERVER: `http://127.0.0.1:${proxyPort}`,
    FLASK_DEBUG: 'False',
    CSP_FRAME_ANCESTORS: '*',
  };
  writeEnv(values);
  const env = {
    ...process.env,
    ...values,
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONUNBUFFERED: '1',
    PYTHONUTF8: '1',
  };
  await runMigration(env);
  const launcherPath = path.join(APP_DIR, 'openalgo_launcher.py');
  fs.writeFileSync(launcherPath, LAUNCHER_SOURCE, 'utf8');
  const child = spawn(PYTHON_EXE, [launcherPath], {
    cwd: BACKEND_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdio[3].on('error', () => {});
  let logTail = '';
  child.stdout.on('data', (chunk) => { logTail = tail(logTail, chunk, 8192); });
  child.stderr.on('data', (chunk) => { logTail = tail(logTail, chunk, 8192); });
  const entry = { child, server: null, origin: null, exitTimer: null };
  child.once('exit', () => {
    if (entry.exitTimer) clearTimeout(entry.exitTimer);
    try { if (entry.server) entry.server.close(); } catch (e) {}
    if (active === entry) active = null;
  });
  try {
    entry.server = await startProxy(backendPort, proxyPort, () => activeLocale);
    entry.origin = `http://127.0.0.1:${proxyPort}`;
    await waitHealthy(backendPort, child, () => logTail);
  } catch (error) {
    cleanup(entry);
    throw error;
  }
  active = entry;
  return entry;
}

async function start(params) {
  if (params && typeof params.locale === 'string') activeLocale = params.locale;
  if (active && active.child.exitCode === null && !active.child.killed) {
    return { origin: active.origin };
  }
  if (!starting) starting = launch().finally(() => { starting = null; });
  const entry = await starting;
  return { origin: entry.origin };
}

async function stop() {
  if (starting) {
    try { await starting; } catch (e) {}
  }
  cleanup(active);
  return { ok: true };
}

process.once('exit', () => { if (active) cleanup(active); });
process.once('SIGINT', () => { stop().finally(() => process.exit(0)); });
process.once('SIGTERM', () => { stop().finally(() => process.exit(0)); });

module.exports = { start, stop };
