import { navWord, wordFor } from '@/i18n/words'

export function Navbar({ fluid = false }: NavbarProps = {}) {
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)

  const filteredProfileMenuItems = useProfileMenuItems()

  const isActive = (href: string) => isActiveRoute(location.pathname, href)

  const shown = {
    lg: useMediaQuery(BREAKPOINT_QUERY.lg),
    xl: useMediaQuery(BREAKPOINT_QUERY.xl),
  }
  const overflowItems = navItems.filter((item) => item.collapseBelow && !shown[item.collapseBelow])
  const moreActive = overflowItems.some((item) => isActive(item.href))

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div
        data-testid="navbar-row"
        className={cn('px-4 flex h-14 items-center', fluid ? 'w-full' : 'container mx-auto')}
      >
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild className="md:hidden">
            <Button variant="ghost" size="icon" className="mr-2 min-h-[44px] min-w-[44px]">
              <Menu className="h-5 w-5" />
              <span className="sr-only">{wordFor('menu.toggle')}</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 overflow-y-auto">
            <SheetHeader className="sr-only">
              <SheetTitle>{wordFor('menu.navigation')}</SheetTitle>
              <SheetDescription>{wordFor('menu.navigationHint')}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 py-4">
              <Link
                to="/dashboard"
                className="flex items-center gap-2 px-2"
                onClick={() => setMobileOpen(false)}
              >
                <img src={`/${wordFor('res.logo')}`} alt={wordFor('brand.name')} className="h-8 w-8" />
                <span className="font-semibold">{wordFor('brand.name')}</span>
              </Link>

              <nav className="flex flex-col gap-1">
                <div className="px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {wordFor('menu.navigationGroup')}
                </div>
                {mobileSheetItems.map((item) => {
                  const active = isActive(item.href)
                  const cls = cn(
                    'flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors min-h-[44px] touch-manipulation',
                    active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted active:bg-muted'
                  )
                  const inner = (
                    <>
                      <item.icon className="h-4 w-4" />
                      {wordFor(navWord(item.label))}
                    </>
                  )
                  return item.external ? (
                    <a
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cls}
                      aria-current={active ? 'page' : undefined}
                    >
                      {inner}
                    </a>
                  ) : (
                    <Link
                      key={item.href}
                      to={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cls}
                      aria-current={active ? 'page' : undefined}
                    >
                      {inner}
                    </Link>
                  )
                })}
              </nav>

              <nav className="flex flex-col gap-1 border-t pt-4">
                <div className="px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {wordFor('menu.quickAccess')}
                </div>
                {filteredProfileMenuItems.map((item) => {
                  const active = isActive(item.href)
                  return (
                    <Link
                      key={item.href}
                      to={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors min-h-[44px] touch-manipulation',
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'hover:bg-muted active:bg-muted'
                      )}
                      aria-current={active ? 'page' : undefined}
                    >
                      <item.icon className="h-4 w-4" />
                      {wordFor(navWord(item.label))}
                    </Link>
                  )
                })}
                <a
                  href="https://docs.openalgo.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors min-h-[44px] touch-manipulation hover:bg-muted active:bg-muted"
                  onClick={() => setMobileOpen(false)}
                >
                  <BookOpen className="h-4 w-4" />
                  {wordFor('menu.docs')}
                </a>
              </nav>
            </div>
          </SheetContent>
        </Sheet>

        <Link to="/dashboard" className="flex items-center gap-2 mr-6">
          <img src={`/${wordFor('res.logo')}`} alt={wordFor('brand.name')} className="h-8 w-8" />
          <span className="hidden font-semibold sm:inline-block">{wordFor('brand.name')}</span>
        </Link>

        <nav className="hidden md:flex self-stretch">
          {navItems.map((item) => {
            const active = isActive(item.href)
            const className = cn(
              TAB,
              item.collapseBelow && COLLAPSE[item.collapseBelow],
              active ? TAB_CURRENT : TAB_IDLE
            )
            return item.external ? (
              <a
                key={item.href}
                href={item.href}
                className={className}
                aria-current={active ? 'page' : undefined}
              >
                {wordFor(navWord(item.label))}
              </a>
            ) : (
              <Link
                key={item.href}
                to={item.href}
                className={className}
                aria-current={active ? 'page' : undefined}
              >
                {wordFor(navWord(item.label))}
              </Link>
            )
          })}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(TAB, 'gap-1 xl:hidden', moreActive ? TAB_CURRENT : TAB_IDLE)}
              >
                {wordFor('menu.more')}
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              {overflowItems.map((item) => {
                const active = isActive(item.href)
                const className = cn(
                  'cursor-pointer',
                  active && 'bg-accent font-medium text-accent-foreground'
                )
                return (
                  <DropdownMenuItem key={item.href} asChild className={className}>
                    {item.external ? (
                      <a href={item.href} aria-current={active ? 'page' : undefined}>
                        {wordFor(navWord(item.label))}
                      </a>
                    ) : (
                      <Link to={item.href} aria-current={active ? 'page' : undefined}>
                        {wordFor(navWord(item.label))}
                      </Link>
                    )}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        <div className="ml-auto flex items-center gap-1 2xl:gap-2">
          <AccountControls />
        </div>
      </div>
    </nav>
  )
}
