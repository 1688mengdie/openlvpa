import { wordFor } from '@/i18n/words'

export default function Home() {
  const { mode, toggleMode } = useThemeStore()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const integrations = [
    'home.integration.amibroker',
    'home.integration.tradingview',
    'home.integration.gocharting',
    'home.integration.python',
    'home.integration.metatrader',
    'home.integration.n8n',
    'home.integration.java',
    'home.integration.go',
    'home.integration.dotnet',
    'home.integration.nodejs',
    'home.integration.rust',
    'home.integration.chartink',
    'home.integration.excel',
    'home.integration.sheets',
    'home.integration.openclaw',
    'home.integration.telegram',
  ] as const

  const platformDesks = [
    { icon: Server, title: 'home.desk.selfHosted', desc: 'home.desk.selfHostedBody' },
    {
      icon: CandlestickChart,
      title: 'home.desk.charting',
      desc: 'home.desk.chartingBody',
      values: { 指标数: 102 },
    },
    {
      icon: Blocks,
      title: 'home.desk.flow',
      desc: 'home.desk.flowBody',
      values: { 节点数: 63 },
    },
    {
      icon: Sigma,
      title: 'home.desk.options',
      desc: 'home.desk.optionsBody',
      values: { 工具数: tools.length },
    },
    { icon: Zap, title: 'home.desk.scalping', desc: 'home.desk.scalpingBody' },
    { icon: ShieldCheck, title: 'home.desk.sandbox', desc: 'home.desk.sandboxBody' },
  ] as const

  const navLinks = [
    { href: '/', label: 'page.home', internal: true },
    { href: '/faq', label: 'page.faq', internal: true },
    { href: 'https://www.openalgo.in/learn', label: 'home.varsity', internal: false },
    { href: 'https://openalgo.in/discord', label: 'footer.discord', internal: false },
    { href: 'https://openalgo.in/roadmap', label: 'home.roadmap', internal: false },
    { href: 'https://docs.openalgo.in', label: 'menu.docs', internal: false },
  ] as const

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="sticky top-0 z-30 h-16 w-full border-b bg-background/90 backdrop-blur">
        <nav className="container mx-auto px-4 flex h-full items-center justify-between">
          <div className="flex items-center gap-2">
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild className="lg:hidden">
                <Button variant="ghost" size="icon" aria-label={wordFor('home.menu')}>
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80">
                <SheetHeader className="sr-only">
                  <SheetTitle>{wordFor('menu.navigation')}</SheetTitle>
                  <SheetDescription>{wordFor('menu.navigationHint')}</SheetDescription>
                </SheetHeader>
                <div className="flex items-center gap-2 mb-8">
                  <img src={`/${wordFor('res.logo')}`} alt={wordFor('brand.name')} className="h-8 w-8" />
                  <span className="text-xl font-semibold">{wordFor('brand.name')}</span>
                </div>
                <div className="flex flex-col gap-2">
                  <Link
                    to="/"
                    className="flex items-center gap-2 px-4 py-2 rounded-md hover:bg-accent"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
                      />
                    </svg>
                    {wordFor('page.home')}
                  </Link>
                  <Link
                    to="/faq"
                    className="flex items-center gap-2 px-4 py-2 rounded-md hover:bg-accent"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <HelpCircle className="h-5 w-5" />
                    {wordFor('page.faq')}
                  </Link>
                  <Link
                    to="/download"
                    className="flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Download className="h-5 w-5" />
                    {wordFor('page.download')}
                  </Link>
                  <a
                    href="https://www.openalgo.in/learn"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-4 py-2 rounded-md hover:bg-accent"
                  >
                    <GraduationCap className="h-5 w-5" />
                    {wordFor('home.varsity')}
                  </a>
                  <a
                    href="https://openalgo.in/discord"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-4 py-2 rounded-md hover:bg-accent"
                  >
                    <MessageCircle className="h-5 w-5" />
                    {wordFor('footer.discord')}
                  </a>
                  <a
                    href="https://openalgo.in/roadmap"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-4 py-2 rounded-md hover:bg-accent"
                  >
                    <ClipboardList className="h-5 w-5" />
                    {wordFor('home.roadmap')}
                  </a>
                  <a
                    href="https://docs.openalgo.in"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-4 py-2 rounded-md hover:bg-accent"
                  >
                    <BookOpen className="h-5 w-5" />
                    {wordFor('menu.docs')}
                  </a>
                </div>
              </SheetContent>
            </Sheet>

            <Link to="/" className="flex items-center gap-2">
              <img src={`/${wordFor('res.logo')}`} alt={wordFor('brand.name')} className="h-8 w-8" />
              <span className="text-xl font-bold hidden sm:inline">{wordFor('brand.name')}</span>
            </Link>
          </div>

          <div className="hidden lg:flex items-center gap-1">
            {navLinks.map((link) =>
              link.internal ? (
                <Link key={link.href} to={link.href}>
                  <Button variant="ghost" size="sm">
                    {wordFor(link.label)}
                  </Button>
                </Link>
              ) : (
                <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                  <Button variant="ghost" size="sm">
                    {wordFor(link.label)}
                  </Button>
                </a>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <Link to="/download">
              <Button size="sm">{wordFor('page.download')}</Button>
            </Link>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleMode}
              aria-label={mode === 'dark' ? wordFor('menu.lightMode') : wordFor('menu.darkMode')}
            >
              {mode === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </Button>
          </div>
        </nav>
      </header>

      <main className="flex-1">
        <section className="container mx-auto px-4 pt-20 pb-16 sm:pt-28 sm:pb-20">
          <div className="text-center max-w-4xl mx-auto">
            <a
              href="https://www.openalgo.in/learn"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] mb-8 shadow-sm transition-colors hover:border-emerald-500/40 hover:bg-card"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400/60" />
              <span className="text-amber-700 dark:text-amber-500">{wordFor('home.newHere')}</span>
              <span className="text-muted-foreground">
                {wordFor('home.varsityTeaser', { 门数: 13 })}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
            </a>
            <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight mb-6">
              <span className="block text-foreground">{wordFor('home.hero.title')}</span>
              <span className="block text-primary">{wordFor('home.hero.titleAccent')}</span>
            </h1>
            <p className="text-lg sm:text-xl font-semibold mb-6 text-primary">
              {wordFor('home.hero.lead')}
            </p>
            <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto mb-10">
              {wordFor('home.hero.body')}
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button size="lg" asChild>
                <Link to="/login">
                  <LogIn className="mr-2 h-5 w-5" />
                  {wordFor('page.login')}
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link to="/download">
                  <Download className="mr-2 h-5 w-5" />
                  {wordFor('page.download')}
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="container mx-auto px-4 py-12 sm:py-16">
          <p className="text-center text-xs sm:text-sm font-semibold uppercase tracking-[0.25em] text-amber-700 dark:text-amber-500 mb-6">
            {wordFor('home.integratesWith')}
          </p>
          <div className="flex flex-wrap justify-center gap-2 sm:gap-3 max-w-4xl mx-auto">
            {integrations.map((name) => (
              <span
                key={name}
                className="rounded-full border border-border bg-card/60 px-4 py-2 text-sm text-foreground/90 shadow-sm"
              >
                {wordFor(name)}
              </span>
            ))}
          </div>
        </section>

        <section className="container mx-auto px-4 py-16 sm:py-20">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-500 mb-6">
              <Server className="h-3.5 w-3.5" />
              {wordFor('home.desks.lead')}
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight mb-4">
              {wordFor('home.desks.title')}
              <span className="block text-muted-foreground">{wordFor('home.desks.titleAccent')}</span>
            </h2>
            <p className="text-base sm:text-lg text-muted-foreground">{wordFor('home.desks.body')}</p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 max-w-6xl mx-auto">
            {platformDesks.map((desk) => (
              <Card key={desk.title} className="h-full transition-colors hover:border-amber-400/40">
                <CardContent className="space-y-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-500">
                    <desk.icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-bold text-base">{wordFor(desk.title)}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {wordFor(desk.desc, 'values' in desk ? desk.values : {})}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="container mx-auto px-4 py-16 sm:py-20">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-6">
              <Sparkles className="h-3.5 w-3.5" />
              {wordFor('home.ai.tag')}
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight mb-4">
              {wordFor('home.ai.title')}
            </h2>
            <p className="text-base sm:text-lg text-muted-foreground">{wordFor('home.ai.lead')}</p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 max-w-6xl mx-auto">
            <Card className="group transition-colors hover:border-purple-400/40">
              <CardContent className="space-y-4">
                <div className="flex items-start gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-purple-500/10 text-purple-400">
                    <Bot className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold flex items-center gap-2">
                      {wordFor('home.mcp.title')}
                      <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" />
                    </h3>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mt-1">
                      {wordFor('home.mcp.lead')}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {wordFor('home.mcp.body')}
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {[
                    wordFor('home.mcp.tagActions', { 项数: 25 }),
                    wordFor('home.mcp.tagClients'),
                    wordFor('home.mcp.tagLocal'),
                  ].map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-muted px-2.5 py-1 text-xs text-neutral-600 dark:text-neutral-400"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="group transition-colors hover:border-emerald-400/40">
              <CardContent className="space-y-4">
                <div className="flex items-start gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                    <Wand2 className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold flex items-center gap-2">
                      {wordFor('home.skills.title')}
                      <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" />
                    </h3>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mt-1">
                      {wordFor('home.skills.lead')}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {wordFor('home.skills.body', { 应用数: 40 })}
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {[
                    wordFor('home.skills.tagIndicators', { 指标数: 100 }),
                    wordFor('home.skills.tagStrategies', { 策略数: 12 }),
                    wordFor('home.skills.tagMarkets'),
                  ].map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-muted px-2.5 py-1 text-xs text-neutral-600 dark:text-neutral-400"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  )
}
