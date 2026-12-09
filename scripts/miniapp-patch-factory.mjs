import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonText } from './toml-lines.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PATCH_DIR = join(here, '..', 'patches');

const ROOT = 'frontend:openalgo/frontend/zh-CN';
const ZH = 'zh-CN';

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
  'menu.more',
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
for (const [at, key] of [...navigation, ...profile]) {
  if (claimed.has(at)) throw new Error(`[miniapp-patch-factory] ${at} stands twice, and one place carries one word`);
  claimed.add(at);
  claimed.add(key);
}
for (const [at, key] of [...pageTitles, ...dynamicTitles]) {
  claimed.add(key);
}
const unused = [...new Set([...navigation.map(([, key]) => key), ...profile.map(([, key]) => key)])].filter((at) => typeof WORDS[at] !== 'string');
if (unused.length !== 0) throw new Error(`[miniapp-patch-factory] ${unused.join(', ')} name no word this table states`);

const routeRows = [...navigation, ...profile].map(([href, key]) => `  '${key}': '${href}',`);
const navRows = (rows) => rows.map(([href, key, icon, rest = '']) => `  { href: '${href}', label: '${key}', icon: ${icon}${rest} },`);
const titleRows = (pairs) => pairs.map(([at, key]) => `  '${at}': '${key}',`);
const dynamicRows = (pairs) => pairs.map(([pattern, key]) => `  { pattern: ${pattern}, title: '${key}' },`);

const navigationModule = `import { wordFor, type Word } from '@/i18n'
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

const ROUTES: Record<Word, string> = {
${routeRows.join('\n')}
}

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
${navRows(navigation).join('\n')}
]

export const bottomNavItems: NavItem[] = [
${navRows(navigation.slice(0, 4)).join('\n')}
]

const bottomNavPaths = bottomNavItems.map((item) => item.href)

export const mobileSheetItems = navItems.filter((item) => !bottomNavPaths.includes(item.href))

export const profileMenuItems: NavItem[] = [
${navRows(profile).join('\n')}
]

export const externalLinks = {
  docs: { href: 'https://docs.openalgo.in', label: 'menu.docs' as Word, icon: BookOpen },
}

export function isActiveRoute(pathname: string, href: string): boolean {
  return pathname === href
}
`;

const hookModule = `import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { wordFor, type Word } from '@/i18n'

const PAGE_TITLES: Record<string, Word> = {
${titleRows(pageTitles).join('\n')}
}

const DYNAMIC_TITLES: Array<{ pattern: RegExp; title: Word }> = [
${dynamicRows(dynamicTitles).join('\n')}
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

const fileOf = (name) => `${ROOT}/${name}`;

const navigationKeys = navigation.map(([, key]) => key);
const profileKeys = profile.map(([, key]) => key);

const wordsOf = (keys) => keys.map((key) => `  '${key}': '${word(key)}',`).join('\n');

const wordModule = `export const LOCALES = ['${ZH}'] as const

export type Locale = (typeof LOCALES)[number]

export type Word =
${[...new Set([...navigationKeys, ...profileKeys, ...pageTitles.map(([, key]) => key), ...dynamicTitles.map(([, key]) => key), ...chrome])]
  .map((key) => `  | '${key}'`)
  .join('\n')}

const WORDS: Record<Word, string> = {
${wordsOf([...new Set([...navigationKeys, ...profileKeys, ...pageTitles.map(([, key]) => key), ...dynamicTitles.map(([, key]) => key), ...chrome])])}
}

const current = (): Locale => LOCALES[0]

export function wordFor(key: Word, locale: Locale = current()): string {
  return locale === LOCALES[0] ? WORDS[key] : WORDS[key]
}

export function useWord(): (key: Word) => string {
  return (key) => wordFor(key)
}
`;

const replacementsOf = (pairs) => pairs.map(([find, replace]) => ({ find, replace }));

const mirror = join(here, '..', '.lvpa', 'mirror', 'openalgo', 'frontend');

const stated = (name) => readFileSync(join(mirror, ...name.split('/')), 'utf8').replace(/\r\n/g, '\n');

const named = [
  { file: fileOf('src/config/navigation.ts'), replacements: replacementsOf([[stated('src/config/navigation.ts'), navigationModule]]) },
  { file: fileOf('src/hooks/usePageTitle.ts'), replacements: replacementsOf([[stated('src/hooks/usePageTitle.ts'), hookModule]]) },
];

const carried = [{ file: fileOf('src/i18n/index.ts'), body: wordModule }];



const inside = (name) => stated(name);

function declaration(name, landed, pairs, creates = []) {
  const at = join(PATCH_DIR, name);
  const face = {
    landed,
    files: pairs.map(([file, replacements]) => ({ file: `${ROOT}/${file}`, replacements: replacements.map(([find, replace]) => ({ find, replace })) })),
    creates: creates.map(([file, body]) => ({ file: `${ROOT}/${file}`, body })),
  };
  writeFileSync(at, `${JSON.stringify(face, null, 2)}\n`, 'utf8');
  console.log(`[miniapp-patch-factory] patches/${name}: ${face.files.length} file(s), ${face.creates.length} created`);
}

const navFile = 'src/components/layout/Navbar.tsx';

declaration(
  'openalgo.frontend-names-every-screen-in-one-word-table.patch.json',
  ROOT,
  [
    ['src/config/navigation.ts', [[inside('src/config/navigation.ts'), navigationModule]]],
    ['src/hooks/usePageTitle.ts', [[inside('src/hooks/usePageTitle.ts'), hookModule]]],
  ],
  [['src/i18n/index.ts', wordModule]],
);

declaration(
  'openalgo.frontend-writes-the-navbar-in-the-word-it-states.patch.json',
  ROOT,
  [
    [
      navFile,
      [
        ["import { isActiveRoute, mobileSheetItems, navItems } from '@/config/navigation'", "import { wordFor } from '@/i18n'\nimport { isActiveRoute, mobileSheetItems, navItems, wordingOf } from '@/config/navigation'"],
        ['<span className="sr-only">Toggle menu</span>', "<span className=\"sr-only\">{wordFor('menu.toggle')}</span>"],
        ['<SheetTitle>Navigation Menu</SheetTitle>', "<SheetTitle>{wordFor('menu.navigation')}</SheetTitle>"],
        ['<SheetDescription>Main navigation and quick access links</SheetDescription>', "<SheetDescription>{wordFor('menu.navigationHint')}</SheetDescription>"],
        ['<span className="font-semibold">OpenAlgo</span>', "<span className=\"font-semibold\">{wordFor('brand.name')}</span>"],
        ['                  Navigation\n                </div>', "                  {wordFor('menu.navigation')}\n                </div>"],
        ['                      <item.icon className="h-4 w-4" />\n                      {item.label}\n                    </>', '                      <item.icon className="h-4 w-4" />\n                      {wordingOf(item)}\n                    </>'],
        ['                  Quick Access\n                </div>', "                  {wordFor('menu.quickAccess')}\n                </div>"],
        ['                      <item.icon className="h-4 w-4" />\n                      {item.label}\n                    </Link>', '                      <item.icon className="h-4 w-4" />\n                      {wordingOf(item)}\n                    </Link>'],
        ['                  <BookOpen className="h-4 w-4" />\n                  Docs\n                </a>', "                  <BookOpen className=\"h-4 w-4\" />\n                  {wordFor('menu.docs')}\n                </a>"],
        ['          <span className="hidden font-semibold sm:inline-block">OpenAlgo</span>', "          <span className=\"hidden font-semibold sm:inline-block\">{wordFor('brand.name')}</span>"],
        ['                {item.label}\n              </a>', '                {wordingOf(item)}\n              </a>'],
        ['                {item.label}\n              </Link>\n            )\n          })}\n\n          {/* Hidden by CSS from xl', '                {wordingOf(item)}\n              </Link>\n            )\n          })}\n\n          {/* Hidden by CSS from xl'],
        ['                        {item.label}\n                      </Link>', '                        {wordingOf(item)}\n                      </Link>'],
        ['                      <a href={item.href} aria-current={active ? \'page\' : undefined}>\n                        {item.label}\n                      </a>', '                      <a href={item.href} aria-current={active ? \'page\' : undefined}>\n                        {wordingOf(item)}\n                      </a>'],
        ['              More\n', "              {wordFor('menu.more')}\n"],
      ],
    ],
  ],
);

declaration(
  'openalgo.frontend-writes-the-footer-in-the-word-it-states.patch.json',
  ROOT,
  [
    [
      'src/components/layout/Footer.tsx',
      [
        ["import { cn } from '@/lib/utils'", "import { wordFor } from '@/i18n'\nimport { cn } from '@/lib/utils'"],
        ['<span>Copyright 2026</span>', "<span>{wordFor('footer.copyright')}</span>"],
        ['<span className="text-center">Open Source Algo Platform for Everyone</span>', "<span className=\"text-center\">{wordFor('footer.tagline')}</span>"],
      ],
    ],
  ],
);

declaration(
  'openalgo.frontend-writes-the-account-menu-in-the-word-it-states.patch.json',
  ROOT,
  [
    [
      'src/components/layout/AccountControls.tsx',
      [
        ["import { useProfileMenuItems } from '@/hooks/useProfileMenuItems'", "import { wordFor } from '@/i18n'\nimport { wordingOf } from '@/config/navigation'\nimport { useProfileMenuItems } from '@/hooks/useProfileMenuItems'"],
        ["        title={`Switch to ${appMode === 'live' ? 'Analyze' : 'Live'} mode`}\n        aria-label={`Switch to ${appMode === 'live' ? 'Analyze' : 'Live'} mode`}", "        title={wordFor(appMode === 'live' ? 'menu.switchToAnalyze' : 'menu.switchToLive')}\n        aria-label={wordFor(appMode === 'live' ? 'menu.switchToAnalyze' : 'menu.switchToLive')}"],
        ["        title={mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}\n        aria-label={mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}", "        title={wordFor(mode === 'light' ? 'menu.darkMode' : 'menu.lightMode')}\n        aria-label={wordFor(mode === 'light' ? 'menu.darkMode' : 'menu.lightMode')}"],
        ['            aria-label="Open user menu"', "            aria-label={wordFor('menu.userMenu')}"],
        ['                  <item.icon className="h-4 w-4 mr-2" />\n                  {item.label}\n                </a>', '                  <item.icon className="h-4 w-4 mr-2" />\n                  {wordingOf(item)}\n                </a>'],
        ['                <item.icon className="h-4 w-4 mr-2" />\n                {item.label}\n              </DropdownMenuItem>', '                <item.icon className="h-4 w-4 mr-2" />\n                {wordingOf(item)}\n              </DropdownMenuItem>'],
        ['              <BookOpen className="h-4 w-4" />\n              Docs\n', "              <BookOpen className=\"h-4 w-4\" />\n              {wordFor('menu.docs')}\n"],
        ['            <LogOut className="h-4 w-4 mr-2" />\n            Logout\n', "            <LogOut className=\"h-4 w-4 mr-2\" />\n            {wordFor('menu.logout')}\n"],
      ],
    ],
  ],
);

declaration(
  'openalgo.frontend-writes-the-home-screen-in-the-word-it-states.patch.json',
  ROOT,
  [
    [
      'src/components/layout/Navbar.tsx',
      [
        ['<img src="/logo.png" alt="OpenAlgo" className="h-8 w-8" />\n                <span className="font-semibold">', '<img src="logo.png" alt={wordFor(\'brand.logo\')} className="h-8 w-8" />\n                <span className="font-semibold">'],
        ['<img src="/logo.png" alt="OpenAlgo" className="h-8 w-8" />\n          <span className="hidden font-semibold', '<img src="logo.png" alt={wordFor(\'brand.logo\')} className="h-8 w-8" />\n          <span className="hidden font-semibold'],
      ],
    ],
    [
      'src/pages/Home.tsx',
      [
        ['<img src="/logo.png" alt="OpenAlgo" className="h-8 w-8" />\n                  <span className="text-xl font-semibold">', '<img src="logo.png" alt={wordFor(\'brand.logo\')} className="h-8 w-8" />\n                  <span className="text-xl font-semibold">'],
        ['<img src="/logo.png" alt="OpenAlgo" className="h-8 w-8" />\n              <span className="text-xl font-bold hidden sm:inline">', '<img src="logo.png" alt={wordFor(\'brand.logo\')} className="h-8 w-8" />\n              <span className="text-xl font-bold hidden sm:inline">'],
        ['<span className="text-xl font-semibold">OpenAlgo</span>', "<span className=\"text-xl font-semibold\">{wordFor('brand.name')}</span>"],
        ['<span className="text-xl font-bold hidden sm:inline">OpenAlgo</span>', "<span className=\"text-xl font-bold hidden sm:inline\">{wordFor('brand.name')}</span>"],
      ],
    ],
  ],
);
