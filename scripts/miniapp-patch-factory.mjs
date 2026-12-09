import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonText } from './toml-lines.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PATCH_DIR = join(here, '..', 'patches');

const ROOT = 'frontend:openalgo/frontend/zh-CN';
const VERSION = 1;

const WORDS = readJsonText(readFileSync(join(here, 'miniapp-i18n-words.json'), 'utf8'), 'miniapp-i18n-words.json');

const navigation = [
  ['/dashboard', 'nav.dashboard', 'LayoutDashboard'],
  ['/orderbook', 'nav.orderbook', 'ClipboardList'],
  ['/tradebook', 'nav.tradebook', 'FileText', " collapseBelow: 'lg'"],
  ['/positions', 'nav.positions', 'TrendingUp'],
  ['/trading', 'nav.trading', 'CandlestickChart', " collapseBelow: 'lg'"],
  ['/agent', 'nav.agent', 'Bot', " collapseBelow: 'lg'"],
  ['/platforms', 'nav.platforms', 'Layers', " collapseBelow: 'xl'"],
  ['/strategy', 'nav.strategy', 'Boxes', " collapseBelow: 'xl'"],
  ['/logs', 'nav.logs', 'FileBarChart', " collapseBelow: 'xl'"],
  ['/tools', 'nav.tools', 'Wrench', " collapseBelow: 'xl'"],
];

const profile = [
  ['/profile', 'menu.profile', 'User'],
  ['/apikey', 'menu.apikey', 'Key'],
  ['/action-center', 'menu.actionCenter', 'Bell'],
  ['/devices', 'menu.devices', 'MonitorSmartphone'],
  ['/master-contract', 'menu.masterContract', 'FileStack'],
  ['/alerts', 'menu.alerts', 'BellRing'],
  ['/holdings', 'menu.holdings', 'ClipboardList'],
  ['/flow', 'menu.flow', 'Workflow'],
  ['/scalping', 'menu.scalping', 'Zap'],
  ['/python', 'menu.python', 'Code2'],
  ['/pnl-tracker', 'menu.pnlTracker', 'BarChart3'],
  ['/historify', 'menu.historify', 'Database'],
  ['/search/token', 'menu.search', 'Search'],
  ['/sandbox', 'menu.sandbox', 'FlaskConical'],
  ['/leverage', 'menu.leverage', 'Gauge'],
  ['/admin', 'menu.admin', 'Settings'],
];

const pageTitles = [
  ['/', 'page.home'],
  ['/faq', 'page.faq'],
  ['/setup', 'page.setup'],
  ['/login', 'page.login'],
  ['/reset-password', 'page.resetPassword'],
  ['/download', 'page.download'],
  ['/broker', 'page.broker'],
  ['/broker/config', 'page.brokerConfig'],
  ['/dashboard', 'page.dashboard'],
  ['/positions', 'page.positions'],
  ['/orderbook', 'page.orderbook'],
  ['/tradebook', 'page.tradebook'],
  ['/holdings', 'page.holdings'],
  ['/search', 'page.search'],
  ['/search/token', 'page.tokenSearch'],
  ['/apikey', 'page.apikey'],
  ['/platforms', 'page.platforms'],
  ['/tradingview', 'page.tradingView'],
  ['/gocharting', 'page.goCharting'],
  ['/pnl-tracker', 'page.pnlTracker'],
  ['/sandbox', 'page.sandbox'],
  ['/sandbox/mypnl', 'page.sandboxPnl'],
  ['/analyzer', 'page.analyzer'],
  ['/tools', 'page.tools'],
  ['/strategybuilder', 'page.strategyBuilder'],
  ['/strategybuilder/portfolio', 'page.strategyPortfolio'],
  ['/optionchain', 'page.optionChain'],
  ['/ivchart', 'page.ivChart'],
  ['/oitracker', 'page.oiTracker'],
  ['/oirange', 'page.oiRange'],
  ['/gammadensity', 'page.gammaDensity'],
  ['/maxpain', 'page.maxPain'],
  ['/straddle', 'page.straddleChart'],
  ['/straddlepnl', 'page.straddlePnl'],
  ['/volsurface', 'page.volSurface'],
  ['/gex', 'page.gexDashboard'],
  ['/strikeprofile', 'page.strikeProfile'],
  ['/ivsmile', 'page.ivSmile'],
  ['/oiprofile', 'page.oiProfile'],
  ['/websocket/test', 'page.webSocketTest'],
  ['/websocket/order', 'page.orderStream'],
  ['/python', 'page.pythonStrategies'],
  ['/python/new', 'page.newPythonStrategy'],
  ['/python/guide', 'page.pythonStrategyGuide'],
  ['/strategy', 'page.strategies'],
  ['/strategy/new', 'page.newStrategy'],
  ['/chartink', 'page.chartinkStrategies'],
  ['/chartink/new', 'page.newChartinkStrategy'],
  ['/flow', 'page.flow'],
  ['/flow/shortcuts', 'page.flowShortcuts'],
  ['/leverage', 'page.leverage'],
  ['/admin', 'page.admin'],
  ['/admin/freeze', 'page.freezeQty'],
  ['/admin/holidays', 'page.holidays'],
  ['/admin/timings', 'page.marketTimings'],
  ['/telegram', 'page.telegram'],
  ['/telegram/config', 'page.telegramConfig'],
  ['/telegram/users', 'page.telegramUsers'],
  ['/telegram/analytics', 'page.telegramAnalytics'],
  ['/logs', 'page.logs'],
  ['/logs/live', 'page.liveLogs'],
  ['/logs/sandbox', 'page.sandboxLogs'],
  ['/logs/security', 'page.security'],
  ['/logs/traffic', 'page.traffic'],
  ['/logs/latency', 'page.latency'],
  ['/health', 'page.healthMonitor'],
  ['/profile', 'page.profile'],
  ['/master-contract', 'page.masterContract'],
  ['/action-center', 'page.actionCenter'],
  ['/playground', 'page.playground'],
  ['/historify', 'page.historify'],
  ['/historify/charts', 'page.historifyCharts'],
];

const dynamicTitles = [
  ['/^\\/python\\/[^/]+\\/edit$/', 'page.editStrategy'],
  ['/^\\/python\\/[^/]+\\/logs$/', 'page.strategyLogs'],
  ['/^\\/python\\/[^/]+\\/schedule$/', 'page.scheduleStrategy'],
  ['/^\\/strategy\\/[^/]+\\/edit$/', 'page.editStrategy'],
  ['/^\\/strategy\\/[^/]+$/', 'page.strategy'],
  ['/^\\/chartink\\/[^/]+\\/configure$/', 'page.configureChartink'],
  ['/^\\/chartink\\/[^/]+$/', 'page.viewChartinkStrategy'],
  ['/^\\/flow\\/editor\\/[^/]+$/', 'page.flowEditor'],
  ['/^\\/historify\\/charts\\/[^/]+$/', 'page.historifyCharts'],
  ['/^\\/websocket\\/test\\/\\d+$/', 'page.webSocketTest'],
];

const chrome = [
  'menu.docs',
  'menu.logout',
  'menu.toggle',
  'menu.navigation',
  'menu.quickAccess',
  'menu.navigationHint',
  'menu.switchToAnalyze',
  'menu.switchToLive',
  'menu.darkMode',
  'menu.lightMode',
  'menu.userMenu',
  'brand.name',
  'brand.home',
  'mode.live',
  'mode.analyze',
  'footer.copyright',
  'footer.tagline',
  'page.notFound',
  'page.serverError',
  'page.rateLimited',
];

function word(key) {
  if (typeof WORDS[key] !== 'string') throw new Error(`[miniapp-patch-factory] ${key} stands in no word of miniapp-i18n-words.json`);
  return WORDS[key];
}

const claimed = new Set();
for (const [at, key] of [...navigation.map(([at, key]) => [at, key]), ...profile, ...pageTitles, ...dynamicTitles]) {
  if (claimed.has(at)) throw new Error(`[miniapp-patch-factory] ${at} stands twice, and one place carries one word`);
  claimed.add(at);
}

const extra = Object.keys(WORDS).filter(
  (key) =>
    !claimed.has(key) &&
    !chrome.includes(key),
);
if (extra.length !== 0) throw new Error(`[miniapp-patch-factory] ${extra.join(', ')} stand in no place of the frontend`);

const routeOf = new Map([[...navigation, ...profile].map(([href, key]) => [key, href]));

const routes = [...routeOf];
const table = chrome;

const entriesOf = (names, titles) => names.map((name) => `  '${name}': '${word(name)}',`).join('\n');

const CELLS = [...titles, ...table];

function cells() {
  const lines = [];
  for (let index = 0; index < CELLS.length; index += 25) {
    const held = CELLS.slice(index, index + 25);
    lines.push(`"cell${(index / 25) | 0}": ${held.map((key) => `'${key}': '${word(key)}'`).join(', ')},`);
  }
  return lines.join('\n');
}
