import type { Word } from './words'
import { wordFor } from './words'

export const PAGE_TITLES: Record<string, Word> = {
  '/': 'page.home',
  '/faq': 'page.faq',
  '/setup': 'page.setup',
  '/login': 'page.login',
  '/reset-password': 'page.resetPassword',
  '/download': 'page.download',
  '/broker': 'page.broker',
  '/broker/config': 'page.brokerConfig',
  '/dashboard': 'page.dashboard',
  '/positions': 'page.positions',
  '/orderbook': 'page.orderbook',
  '/tradebook': 'page.tradebook',
  '/holdings': 'page.holdings',
  '/search': 'page.search',
  '/search/token': 'page.searchToken',
  '/apikey': 'page.apikey',
  '/platforms': 'page.platforms',
  '/tradingview': 'page.tradingview',
  '/gocharting': 'page.gocharting',
  '/pnl-tracker': 'page.pnlTracker',
  '/sandbox': 'page.sandbox',
  '/sandbox/mypnl': 'page.sandboxMypnl',
  '/analyzer': 'page.analyzer',
  '/tools': 'page.tools',
  '/strategybuilder': 'page.strategybuilder',
  '/strategybuilder/portfolio': 'page.strategybuilderPortfolio',
  '/optionchain': 'page.optionchain',
  '/ivchart': 'page.ivchart',
  '/oitracker': 'page.oitracker',
  '/oirange': 'page.oirange',
  '/gammadensity': 'page.gammadensity',
  '/maxpain': 'page.maxpain',
  '/straddle': 'page.straddle',
  '/straddlepnl': 'page.straddlepnl',
  '/volsurface': 'page.volsurface',
  '/gex': 'page.gex',
  '/strikeprofile': 'page.strikeprofile',
  '/ivsmile': 'page.ivsmile',
  '/oiprofile': 'page.oiprofile',
  '/websocket/test': 'page.websocketTest',
  '/websocket/order': 'page.websocketOrder',
  '/python': 'page.python',
  '/python/new': 'page.pythonNew',
  '/python/guide': 'page.pythonGuide',
  '/strategy': 'page.strategy',
  '/strategy/new': 'page.strategyNew',
  '/chartink': 'page.chartink',
  '/chartink/new': 'page.chartinkNew',
  '/flow': 'page.flow',
  '/flow/shortcuts': 'page.flowShortcuts',
  '/leverage': 'page.leverage',
  '/admin': 'page.admin',
  '/admin/freeze': 'page.adminFreeze',
  '/admin/holidays': 'page.adminHolidays',
  '/admin/timings': 'page.adminTimings',
  '/telegram': 'page.telegram',
  '/telegram/config': 'page.telegramConfig',
  '/telegram/users': 'page.telegramUsers',
  '/telegram/analytics': 'page.telegramAnalytics',
  '/logs': 'page.logs',
  '/logs/live': 'page.logsLive',
  '/logs/sandbox': 'page.logsSandbox',
  '/logs/security': 'page.logsSecurity',
  '/logs/traffic': 'page.logsTraffic',
  '/logs/latency': 'page.logsLatency',
  '/health': 'page.health',
  '/profile': 'page.profile',
  '/master-contract': 'page.masterContract',
  '/action-center': 'page.actionCenter',
  '/playground': 'page.playground',
  '/historify': 'page.historify',
  '/historify/charts': 'page.historifyCharts',
}

export const DYNAMIC_TITLES: Array<{ pattern: RegExp; title: Word }> = [
  { pattern: /^\/python\/[^/]+\/edit$/, title: 'page.editStrategy' },
  { pattern: /^\/python\/[^/]+\/logs$/, title: 'page.strategyLogs' },
  { pattern: /^\/python\/[^/]+\/schedule$/, title: 'page.scheduleStrategy' },
  { pattern: /^\/strategy\/[^/]+\/edit$/, title: 'page.editStrategy' },
  { pattern: /^\/strategy\/[^/]+$/, title: 'page.strategy' },
  { pattern: /^\/chartink\/[^/]+\/configure$/, title: 'page.configureChartink' },
  { pattern: /^\/chartink\/[^/]+$/, title: 'page.viewChartinkStrategy' },
  { pattern: /^\/flow\/editor\/[^/]+$/, title: 'page.flowEditor' },
  { pattern: /^\/historify\/charts\/[^/]+$/, title: 'page.historifyCharts' },
  { pattern: /^\/websocket\/test\/\d+$/, title: 'page.websocketTest' },
]

export function docTitleFor(pathname: string): string {
  const held = PAGE_TITLES[pathname]
  const words = held ?? DYNAMIC_TITLES.find((one) => one.pattern.test(pathname))?.title
  const brand = wordFor('brand.name')
  return words === undefined ? brand : `${wordFor(words)} | ${brand}`
}

export function usePageTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    document.title = docTitleFor(pathname)
  }, [pathname])
}
