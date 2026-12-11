export const LOCALE = 'zh-CN'

export type Locale = typeof LOCALE

export type Word =
  | 'brand.name'
  | 'footer.copyright'
  | 'footer.tagline'
  | 'menu.analyze'
  | 'menu.darkMode'
  | 'menu.docs'
  | 'menu.lightMode'
  | 'menu.live'
  | 'menu.logout'
  | 'menu.logoutDone'
  | 'menu.modeSuffix'
  | 'menu.more'
  | 'menu.navigation'
  | 'menu.navigationHint'
  | 'menu.quickAccess'
  | 'menu.switchFailed'
  | 'menu.switchToAnalyze'
  | 'menu.switchToLive'
  | 'menu.switchedToAnalyze'
  | 'menu.switchedToLive'
  | 'menu.toggle'
  | 'menu.userMenu'
  | 'page.home'
  | 'page.faq'
  | 'page.setup'
  | 'page.login'
  | 'page.resetPassword'
  | 'page.download'
  | 'page.broker'
  | 'page.brokerConfig'
  | 'page.dashboard'
  | 'page.positions'
  | 'page.orderbook'
  | 'page.tradebook'
  | 'page.holdings'
  | 'page.search'
  | 'page.searchToken'
  | 'page.apikey'
  | 'page.platforms'
  | 'page.tradingview'
  | 'page.gocharting'
  | 'page.pnlTracker'
  | 'page.sandbox'
  | 'page.sandboxMypnl'
  | 'page.analyzer'
  | 'page.tools'
  | 'page.strategybuilder'
  | 'page.strategybuilderPortfolio'
  | 'page.optionchain'
  | 'page.ivchart'
  | 'page.oitracker'
  | 'page.oirange'
  | 'page.gammadensity'
  | 'page.maxpain'
  | 'page.straddle'
  | 'page.straddlepnl'
  | 'page.volsurface'
  | 'page.gex'
  | 'page.strikeprofile'
  | 'page.ivsmile'
  | 'page.oiprofile'
  | 'page.websocketTest'
  | 'page.websocketOrder'
  | 'page.python'
  | 'page.pythonNew'
  | 'page.pythonGuide'
  | 'page.strategy'
  | 'page.strategyNew'
  | 'page.chartink'
  | 'page.chartinkNew'
  | 'page.flow'
  | 'page.flowShortcuts'
  | 'page.leverage'
  | 'page.admin'
  | 'page.adminFreeze'
  | 'page.adminHolidays'
  | 'page.adminTimings'
  | 'page.telegram'
  | 'page.telegramConfig'
  | 'page.telegramUsers'
  | 'page.telegramAnalytics'
  | 'page.logs'
  | 'page.logsLive'
  | 'page.logsSandbox'
  | 'page.logsSecurity'
  | 'page.logsTraffic'
  | 'page.logsLatency'
  | 'page.health'
  | 'page.profile'
  | 'page.masterContract'
  | 'page.actionCenter'
  | 'page.playground'
  | 'page.historify'
  | 'page.historifyCharts'
  | 'page.editStrategy'
  | 'page.strategyLogs'
  | 'page.scheduleStrategy'
  | 'page.configureChartink'
  | 'page.viewChartinkStrategy'
  | 'page.flowEditor'

export type Resource =
  | 'res.alert'
  | 'res.guide'
  | 'res.yoga'
  | 'res.logo'
  | 'res.mark'
  | 'res.glyph'

const WORDS: Record<Locale, Record<Word, string>> = {
  'zh-CN': {
    'brand.name': '梦蝶',
    'footer.copyright': '版权所有 2026',
    'footer.tagline': '人人可用的开源算法交易平台',
    'menu.analyze': '分析',
    'menu.darkMode': '切换到深色模式',
    'menu.docs': '文档',
    'menu.lightMode': '切换到浅色模式',
    'menu.live': '实盘',
    'menu.logout': '退出登录',
    'menu.logoutDone': '已退出登录',
    'menu.modeSuffix': '模式',
    'menu.more': '更多',
    'menu.navigation': '导航菜单',
    'menu.navigationHint': '主导航与快捷入口',
    'menu.quickAccess': '快捷入口',
    'menu.switchFailed': '模式切换失败',
    'menu.switchToAnalyze': '切换到分析模式',
    'menu.switchToLive': '切换到实盘模式',
    'menu.switchedToAnalyze': '已切换到分析模式',
    'menu.switchedToLive': '已切换到实盘模式',
    'menu.toggle': '切换菜单',
    'menu.userMenu': '用户菜单',
    'page.home': '首页',
    'page.faq': '常见问题',
    'page.setup': '安装向导',
    'page.login': '登录',
    'page.resetPassword': '重置密码',
    'page.download': '下载',
    'page.broker': '选择经纪商',
    'page.brokerConfig': '经纪商配置',
    'page.dashboard': '仪表板',
    'page.positions': '持仓',
    'page.orderbook': '订单簿',
    'page.tradebook': '成交记录',
    'page.holdings': '持仓明细',
    'page.search': '搜索',
    'page.searchToken': '令牌搜索',
    'page.apikey': 'API 密钥',
    'page.platforms': '平台',
    'page.tradingview': 'TradingView',
    'page.gocharting': 'GoCharting',
    'page.pnlTracker': '盈亏跟踪',
    'page.sandbox': '沙盒',
    'page.sandboxMypnl': '沙盒盈亏',
    'page.analyzer': '分析器',
    'page.tools': '工具',
    'page.strategybuilder': '策略构建器',
    'page.strategybuilderPortfolio': '策略组合',
    'page.optionchain': '期权链',
    'page.ivchart': '隐含波动率图',
    'page.oitracker': '持仓量跟踪',
    'page.oirange': '持仓量区间',
    'page.gammadensity': '伽马密度',
    'page.maxpain': '最大痛点',
    'page.straddle': '跨式图',
    'page.straddlepnl': '跨式盈亏',
    'page.volsurface': '波动率曲面',
    'page.gex': '伽马敞口仪表板',
    'page.strikeprofile': '行权价分布',
    'page.ivsmile': '波动率微笑',
    'page.oiprofile': '持仓量分布',
    'page.websocketTest': 'WebSocket 测试',
    'page.websocketOrder': '订单流',
    'page.python': 'Python 策略',
    'page.pythonNew': '新建 Python 策略',
    'page.pythonGuide': 'Python 策略指南',
    'page.strategy': '策略',
    'page.strategyNew': '新建策略',
    'page.chartink': 'Chartink 策略',
    'page.chartinkNew': '新建 Chartink 策略',
    'page.flow': '流程',
    'page.flowShortcuts': '流程快捷键',
    'page.leverage': '杠杆',
    'page.admin': '管理',
    'page.adminFreeze': '冻结数量',
    'page.adminHolidays': '节假日',
    'page.adminTimings': '市场时段',
    'page.telegram': 'Telegram',
    'page.telegramConfig': 'Telegram 配置',
    'page.telegramUsers': 'Telegram 用户',
    'page.telegramAnalytics': 'Telegram 分析',
    'page.logs': '日志',
    'page.logsLive': '实盘日志',
    'page.logsSandbox': '沙盒日志',
    'page.logsSecurity': '安全日志',
    'page.logsTraffic': '流量日志',
    'page.logsLatency': '延迟日志',
    'page.health': '健康监控',
    'page.profile': '个人资料',
    'page.masterContract': '主合约',
    'page.actionCenter': '行动中心',
    'page.playground': '演练场',
    'page.historify': '历史数据',
    'page.historifyCharts': '历史图表',
    'page.editStrategy': '编辑策略',
    'page.strategyLogs': '策略日志',
    'page.scheduleStrategy': '定时策略',
    'page.configureChartink': '配置 Chartink 策略',
    'page.viewChartinkStrategy': '查看 Chartink 策略',
    'page.flowEditor': '流程编辑器',
  },
}

const RESOURCES: Record<Resource, string> = {
  'res.alert': 'sounds/alert.mp3',
  'res.guide': 'docs/gocharting_webhook_setup.md',
  'res.yoga': 'images/yoga.png',
  'res.logo': 'images/logo.png',
  'res.mark': 'images/android-chrome-192x192.png',
  'res.glyph': 'images/openalgo-glyph.svg',
}

export function wordFor(key: Word): string {
  return WORDS[LOCALE][key]
}

export function resourceFor(name: Resource): string {
  return RESOURCES[name]
}

