import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonText } from './toml-lines.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PATCH_DIR = join(here, '..', 'patches');
const MIRROR = join(here, '..', '.lvpa', 'mirror', 'openalgo', 'frontend');

const ROOT = 'frontend:openalgo/frontend/zh-CN';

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
  ['/error', 'page.error'],
  ['/device', 'page.device'],
  ['/broker/:broker/totp', 'page.brokerTotp'],
  ['/broker/samco/auth', 'page.brokerSamcoAuth'],
  ['/:broker/auth', 'page.brokerAuth'],
  ['/portfolio-backtester', 'page.portfolioBacktester'],
  ['/sip-backtester', 'page.sipBacktester'],
  ['/sip-backtester/results', 'page.sipBacktesterResults'],
  ['/portfolio-analyzer', 'page.portfolioAnalyzer'],
  ['/sector-rotation', 'page.sectorRotation'],
  ['/sandbox/commissions', 'page.sandboxCommissions'],
  ['/sandbox/calculator', 'page.sandboxCalculator'],
  ['/scalping', 'page.scalping'],
  ['/arbitrage', 'page.arbitrage'],
  ['/chart/test', 'page.chartTest'],
  ['/admin/diagnostics', 'page.diagnostics'],
  ['/admin/remote-mcp', 'page.remoteMcp'],
  ['/admin/device-sign-in', 'page.deviceSignIn'],
  ['/whatsapp', 'page.whatsapp'],
  ['/alerts', 'page.alerts'],
  ['/slack', 'page.slack'],
  ['/discord', 'page.discord'],
  ['/devices', 'page.devices'],
  ['/trading', 'page.trading'],
  ['/agent', 'page.agent'],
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
  ['/^\\/agent\\/c\\/[^/]+$/', 'page.conversation'],
];

const chrome = [
  'menu.docs',
  'menu.logout',
  'menu.toggle',
  'menu.more',
  'menu.navigation',
  'menu.quickAccess',
  'menu.navigationHint',
  'menu.switchToAnalyze',
  'menu.switchToLive',
  'menu.darkMode',
  'menu.lightMode',
  'menu.userMenu',
  'brand.name',
  'brand.logo',
  'brand.mark',
  'footer.copyright',
  'footer.tagline',
  'res.alert',
  'res.guide',
  'res.yoga',
  'page.notFound',
  'page.serverError',
  'page.rateLimited',
];

function word(key) {
  const stated = WORDS[key];
  if (typeof stated !== 'string' || stated === '') throw new Error(`[miniapp-patch-factory] ${key} stands in no word of miniapp-i18n-words.json`);
  return stated;
}

const keys = [...new Set([...navigation.map(([, key]) => key), ...profile.map(([, key]) => key), ...pageTitles.map(([, key]) => key), ...dynamicTitles.map(([, key]) => key), ...chrome])];
const unused = keys.filter((key) => typeof WORDS[key] !== 'string');
if (unused.length !== 0) throw new Error(`[miniapp-patch-factory] ${unused.join(', ')} name no word this table states`);

const posed = (name) => readFileSync(join(MIRROR, ...name.split('/')), 'utf8').replace(/\r\n/g, '\n');

function once(name, find) {
  const count = posed(name).split(find).length - 1;
  if (count !== 1) throw new Error(`[miniapp-patch-factory] ${name} states ${JSON.stringify(find.slice(0, 60))} ${count} times, and an anchor states a place once`);
  return find;
}

function entry(name, pairs) {
  return { file: `${ROOT}/${name}`, replacements: pairs.map(([find, replace]) => ({ find: once(name, find), replace })) };
}

function declare(name, files, creates = []) {
  const face = { landed: ROOT, files, creates };
  writeFileSync(join(PATCH_DIR, name), `${JSON.stringify(face, null, 2)}\n`, 'utf8');
  console.log(`[miniapp-patch-factory] patches/${name}: ${files.length} file(s), ${creates.length} created`);
}

const navRows = (rows) => rows.map(([href, key, icon, rest = '']) => `  { href: '${href}', label: '${key}', icon: ${icon}${rest} },`).join('\n');

const navModule = `import { wordFor, type Word } from '@/i18n'
import {
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  Bot,
  Boxes,
  CandlestickChart,
  ClipboardList,
  Code2,
  Database,
  FileBarChart,
  FileStack,
  FileText,
  FlaskConical,
  Gauge,
  Key,
  Layers,
  LayoutDashboard,
  type LucideIcon,
  MonitorSmartphone,
  Search,
  Settings,
  TrendingUp,
  User,
  Workflow,
  Wrench,
  Zap,
} from 'lucide-react'

export interface NavItem {
  href: string
  label: Word
  icon: LucideIcon
  external?: boolean
  collapseBelow?: 'lg' | 'xl'
}

export function wordingOf(item: NavItem): string {
  return wordFor(item.label)
}

export const navItems: NavItem[] = [
${navRows(navigation)}
]

export const bottomNavItems: NavItem[] = [
${navRows(navigation.slice(0, 4))}
]

const bottomNavPaths = bottomNavItems.map((item) => item.href)

export const mobileSheetItems = navItems.filter((item) => !bottomNavPaths.includes(item.href))

export const profileMenuItems: NavItem[] = [
${navRows(profile)}
]

export const externalLinks = {
  docs: { href: 'https://docs.openalgo.in', label: 'menu.docs' as Word, icon: BookOpen },
}

export function isActiveRoute(pathname: string, href: string): boolean {
  return pathname === href
}
`;

const titleRows = pageTitles.map(([at, key]) => `  '${at}': '${key}',`).join('\n');
const dynamicRows = dynamicTitles.map(([pattern, key]) => `  { pattern: ${pattern}, title: '${key}' },`).join('\n');

const hookModule = `import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { wordFor, type Word } from '@/i18n'

const PAGE_TITLES: Record<string, Word> = {
${titleRows}
}

const DYNAMIC_TITLES: Array<{ pattern: RegExp; title: Word }> = [
${dynamicRows}
]

function getPageTitle(pathname: string): string {
  const stated = PAGE_TITLES[pathname]
  if (stated !== undefined) {
    return wordFor(stated)
  }

  for (const { pattern, title } of DYNAMIC_TITLES) {
    if (pattern.test(pathname)) {
      return wordFor(title)
    }
  }

  return ''
}

export function usePageTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    const title = getPageTitle(pathname)
    document.title = title === '' ? wordFor('brand.name') : \`\${title} | \${wordFor('brand.name')}\`
  }, [pathname])
}
`;

const wordModule = `export const LOCALES = ['zh-CN'] as const

export type Locale = (typeof LOCALES)[number]

export type Word =
${keys.map((key) => `  | '${key}'`).join('\n')}

const WORDS: Record<Word, string> = {
${keys.map((key) => `  '${key}': '${word(key)}',`).join('\n')}
}

const current = (): Locale => LOCALES[0]

export function wordFor(key: Word, locale: Locale = current()): string {
  return locale === LOCALES[0] ? WORDS[key] : WORDS[key]
}

export function useWord(): (key: Word) => string {
  return (key) => wordFor(key)
}
`;

declare('openalgo.frontend-carries-every-word-in-one-table.patch.json', [], [{ file: `${ROOT}/src/i18n/index.ts`, body: wordModule }]);

declare('openalgo.frontend-names-every-screen-in-one-word-table.patch.json', [
  entry('src/config/navigation.ts', [['import {\n  BarChart3,', navModule]]),
  entry('src/hooks/usePageTitle.ts', [["import { useEffect } from 'react'\nimport { useLocation } from 'react-router'\n", hookModule]]),
]);

declare('openalgo.frontend-writes-the-document-in-the-word-it-states.patch.json', [
  entry('index.html', [['<html lang="en">', '<html lang="zh-CN">']]),
]);

declare('openalgo.frontend-writes-the-navbar-in-the-word-it-states.patch.json', [
  entry('src/components/layout/Navbar.tsx', [
    ["import { isActiveRoute, mobileSheetItems, navItems } from '@/config/navigation'", "import { wordFor } from '@/i18n'\nimport { isActiveRoute, mobileSheetItems, navItems, wordingOf } from '@/config/navigation'"],
    ['<span className="sr-only">Toggle menu</span>', "<span className=\"sr-only\">{wordFor('menu.toggle')}</span>"],
    ['<SheetTitle>Navigation Menu</SheetTitle>', "<SheetTitle>{wordFor('menu.navigation')}</SheetTitle>"],
    ['<SheetDescription>Main navigation and quick access links</SheetDescription>', "<SheetDescription>{wordFor('menu.navigationHint')}</SheetDescription>"],
    ['                  Navigation\n                </div>', "                  {wordFor('menu.navigation')}\n                </div>"],
    ['                      {item.label}\n                    </>', '                      {wordingOf(item)}\n                    </>'],
    ['                  Quick Access\n                </div>', "                  {wordFor('menu.quickAccess')}\n                </div>"],
    ['                      {item.label}\n                    </Link>', '                      {wordingOf(item)}\n                    </Link>'],
    ['                  <BookOpen className="h-4 w-4" />\n                  Docs\n                </a>', "                  <BookOpen className=\"h-4 w-4\" />\n                  {wordFor('menu.docs')}\n                </a>"],
    ['                {item.label}\n              </a>', '                {wordingOf(item)}\n              </a>'],
    ['                {item.label}\n              </Link>', '                {wordingOf(item)}\n              </Link>'],
    ['              More\n', "              {wordFor('menu.more')}\n"],
    ['                        {item.label}\n                      </Link>', '                        {wordingOf(item)}\n                      </Link>'],
    ['                        {item.label}\n                      </a>', '                        {wordingOf(item)}\n                      </a>'],
    ['<img src="/logo.png" alt="OpenAlgo" className="h-8 w-8" />\n                <span className="font-semibold">OpenAlgo</span>', '<img src="logo.png" alt={wordFor(\'brand.logo\')} className="h-8 w-8" />\n                <span className="font-semibold">{wordFor(\'brand.name\')}</span>'],
    ['<img src="/logo.png" alt="OpenAlgo" className="h-8 w-8" />\n          <span className="hidden font-semibold sm:inline-block">OpenAlgo</span>', '<img src="logo.png" alt={wordFor(\'brand.logo\')} className="h-8 w-8" />\n          <span className="hidden font-semibold sm:inline-block">{wordFor(\'brand.name\')}</span>'],
  ]),
]);

declare('openalgo.frontend-writes-the-footer-in-the-word-it-states.patch.json', [
  entry('src/components/layout/Footer.tsx', [
    ["import { cn } from '@/lib/utils'", "import { wordFor } from '@/i18n'\nimport { cn } from '@/lib/utils'"],
    ['<span>Copyright 2026</span>', "<span>{wordFor('footer.copyright')}</span>"],
    ['<span className="text-center">Open Source Algo Platform for Everyone</span>', "<span className=\"text-center\">{wordFor('footer.tagline')}</span>"],
  ]),
]);

declare('openalgo.frontend-writes-the-account-menu-in-the-word-it-states.patch.json', [
  entry('src/components/layout/AccountControls.tsx', [
    ["import { useProfileMenuItems } from '@/hooks/useProfileMenuItems'", "import { wordFor } from '@/i18n'\nimport { wordingOf } from '@/config/navigation'\nimport { useProfileMenuItems } from '@/hooks/useProfileMenuItems'"],
    ["        title={`Switch to ${appMode === 'live' ? 'Analyze' : 'Live'} mode`}\n        aria-label={`Switch to ${appMode === 'live' ? 'Analyze' : 'Live'} mode`}", "        title={wordFor(appMode === 'live' ? 'menu.switchToAnalyze' : 'menu.switchToLive')}\n        aria-label={wordFor(appMode === 'live' ? 'menu.switchToAnalyze' : 'menu.switchToLive')}"],
    ["        title={mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}\n        aria-label={mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}", "        title={wordFor(mode === 'light' ? 'menu.darkMode' : 'menu.lightMode')}\n        aria-label={wordFor(mode === 'light' ? 'menu.darkMode' : 'menu.lightMode')}"],
    ['            aria-label="Open user menu"', "            aria-label={wordFor('menu.userMenu')}"],
    ['                  {item.label}\n                </a>', '                  {wordingOf(item)}\n                </a>'],
    ['                {item.label}\n              </DropdownMenuItem>', '                {wordingOf(item)}\n              </DropdownMenuItem>'],
    ['              <BookOpen className="h-4 w-4" />\n              Docs\n', "              <BookOpen className=\"h-4 w-4\" />\n              {wordFor('menu.docs')}\n"],
    ['            <LogOut className="h-4 w-4 mr-2" />\n            Logout\n', "            <LogOut className=\"h-4 w-4 mr-2\" />\n            {wordFor('menu.logout')}\n"],
  ]),
]);

declare('openalgo.frontend-writes-the-home-screen-in-the-word-it-states.patch.json', [
  entry('src/pages/Home.tsx', [
    ["import { Link } from 'react-router'\n", "import { Link } from 'react-router'\nimport { wordFor } from '@/i18n'\n"],
    ['<img src="/logo.png" alt="OpenAlgo" className="h-8 w-8" />\n                  <span className="text-xl font-semibold">OpenAlgo</span>', '<img src="logo.png" alt={wordFor(\'brand.logo\')} className="h-8 w-8" />\n                  <span className="text-xl font-semibold">{wordFor(\'brand.name\')}</span>'],
    ['<img src="/logo.png" alt="OpenAlgo" className="h-8 w-8" />\n              <span className="text-xl font-bold hidden sm:inline">OpenAlgo</span>', '<img src="logo.png" alt={wordFor(\'brand.logo\')} className="h-8 w-8" />\n              <span className="text-xl font-bold hidden sm:inline">{wordFor(\'brand.name\')}</span>'],
  ]),
]);

declare('openalgo.frontend-reaches-its-own-resources-from-its-own-document.patch.json', [
  entry('src/pages/ActionCenter.tsx', [
    ["import { Link } from 'react-router'", "import { Link } from 'react-router'\nimport { wordFor } from '@/i18n'"],
    ["    audioRef.current = new Audio('/sounds/alert.mp3')", "    audioRef.current = new Audio('sounds/alert.mp3')\n    audioRef.current.title = wordFor('res.alert')"],
  ]),
  entry('src/pages/GoCharting.tsx', [
    ["import { useCallback, useEffect, useRef, useState } from 'react'\n", "import { useCallback, useEffect, useRef, useState } from 'react'\nimport { wordFor } from '@/i18n'\n"],
    ['<a href="/docs/gocharting_webhook_setup.md" download>', "<a href=\"docs/gocharting_webhook_setup.md\" download title={wordFor('res.guide')}>"],
  ]),
  entry('src/components/agent/viz/CandleViz.tsx', [["        src: '/images/openalgo-glyph.svg',", "        src: 'images/openalgo-glyph.svg',"]]),
  entry('src/pages/NotFound.tsx', [
    ["import { Link } from 'react-router'\n", "import { Link } from 'react-router'\nimport { wordFor } from '@/i18n'\n"],
    ['          <img\n            src="/images/yoga.png"\n            alt="Meditation illustration"', '          <img\n            src="images/yoga.png"\n            alt={wordFor(\'res.yoga\')}'],
  ]),
  entry('src/pages/RateLimited.tsx', [
    ["import { Link } from 'react-router'\n", "import { Link } from 'react-router'\nimport { wordFor } from '@/i18n'\n"],
    ['          <img\n            src="/images/yoga.png"\n            alt="Meditation illustration"', '          <img\n            src="images/yoga.png"\n            alt={wordFor(\'res.yoga\')}'],
  ]),
  entry('src/pages/ServerError.tsx', [
    ["import { Link } from 'react-router'\n", "import { Link } from 'react-router'\nimport { wordFor } from '@/i18n'\n"],
    ['          <img\n            src="/images/yoga.png"\n            alt="Meditation illustration"', '          <img\n            src="images/yoga.png"\n            alt={wordFor(\'res.yoga\')}'],
  ]),
  entry('src/pages/flow/FlowEditor.tsx', [
    ["import { useCallback, useEffect, useRef, useState } from 'react'\n", "import { useCallback, useEffect, useRef, useState } from 'react'\nimport { wordFor } from '@/i18n'\n"],
    ['            <img src="/images/android-chrome-192x192.png" alt="OpenAlgo" className="w-6 h-6" />\n            <span className="font-semibold text-sm">openalgo</span>\n          </div>\n          <div className="flex-1" />\n        </div>\n        <div className="flex-1 flex flex-col items-center justify-center gap-4">', '            <img src="images/android-chrome-192x192.png" alt={wordFor(\'brand.mark\')} className="w-6 h-6" />\n            <span className="font-semibold text-sm">openalgo</span>\n          </div>\n          <div className="flex-1" />\n        </div>\n        <div className="flex-1 flex flex-col items-center justify-center gap-4">'],
    ['            <img src="/images/android-chrome-192x192.png" alt="OpenAlgo" className="w-6 h-6" />\n            <span className="font-semibold text-sm">openalgo</span>\n          </div>\n          <div className="flex-1" />\n        </div>\n        <div className="flex-1 flex items-center justify-center">\n          <div className="max-w-md text-center space-y-4 px-6">', '            <img src="images/android-chrome-192x192.png" alt={wordFor(\'brand.mark\')} className="w-6 h-6" />\n            <span className="font-semibold text-sm">openalgo</span>\n          </div>\n          <div className="flex-1" />\n        </div>\n        <div className="flex-1 flex items-center justify-center">\n          <div className="max-w-md text-center space-y-4 px-6">'],
    ['            <img src="/images/android-chrome-192x192.png" alt="OpenAlgo" className="w-6 h-6" />\n            <span className="font-semibold text-sm">openalgo</span>\n          </div>\n          <div className="flex-1" />\n        </div>\n        <div className="flex-1 flex items-center justify-center">\n          <Loader2 className="h-8 w-8 animate-spin text-primary" />', '            <img src="images/android-chrome-192x192.png" alt={wordFor(\'brand.mark\')} className="w-6 h-6" />\n            <span className="font-semibold text-sm">openalgo</span>\n          </div>\n          <div className="flex-1" />\n        </div>\n        <div className="flex-1 flex items-center justify-center">\n          <Loader2 className="h-8 w-8 animate-spin text-primary" />'],
    ['          <img src="/images/android-chrome-192x192.png" alt="OpenAlgo" className="w-6 h-6" />\n          <span className="font-semibold text-sm">openalgo</span>', '          <img src="images/android-chrome-192x192.png" alt={wordFor(\'brand.mark\')} className="w-6 h-6" />\n          <span className="font-semibold text-sm">openalgo</span>'],
  ]),
  entry('src/pages/Playground.tsx', [
    ["import { Link, useNavigate } from 'react-router'\n", "import { Link, useNavigate } from 'react-router'\nimport { wordFor } from '@/i18n'\n"],
    ['<img src="/images/android-chrome-192x192.png" alt="OpenAlgo" className="w-6 h-6" />', '<img src="images/android-chrome-192x192.png" alt={wordFor(\'brand.mark\')} className="w-6 h-6" />'],
    ['                    src="/images/android-chrome-192x192.png"\n                    alt="OpenAlgo"', '                    src="images/android-chrome-192x192.png"\n                    alt={wordFor(\'brand.mark\')}'],
  ]),
]);
