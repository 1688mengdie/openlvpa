import { navWord, wordFor } from '@/i18n/words'

export function AccountControls({ variant = 'navbar' }: { variant?: 'navbar' | 'toolbar' }) {
  const navigate = useNavigate()
  const [showLogoutDialog, setShowLogoutDialog] = useState(false)
  const { mode, appMode, toggleMode, toggleAppMode, isTogglingMode } = useThemeStore()
  const { user, logout } = useAuthStore()
  const toolbar = variant === 'toolbar'

  const filteredProfileMenuItems = useProfileMenuItems()

  const handleLogout = async () => {
    try {
      await authApi.logout()
      logout()
      navigate('/login')
      showToast.success(wordFor('menu.logoutDone'))
    } catch {
      logout()
      navigate('/login')
    }
  }

  const handleModeToggle = async () => {
    const result = await toggleAppMode()
    if (result.success) {
      const newMode = useThemeStore.getState().appMode
      showToast.success(
        wordFor('menu.switchedTo', { 模式: newMode === 'live' ? wordFor('menu.live') : wordFor('menu.analyze') })
      )

      if (newMode === 'analyzer') {
        setTimeout(() => {
          showToast.warning(wordFor('menu.modeWarning'), undefined, {
            duration: 10000,
          })
        }, 2000)
      }
    } else {
      showToast.error(result.message || wordFor('menu.switchFailed'))
    }
  }

  const iconButton = toolbar
    ? 'h-7 w-7 rounded-md text-foreground/80 hover:bg-accent hover:text-foreground dark:hover:bg-accent'
    : 'h-8 w-8'
  const glyph = 'h-4 w-4'
  const modeLabel = appMode === 'live' ? wordFor('menu.live') : wordFor('menu.analyze')

  return (
    <>
      {user?.broker && (
        <Badge
          variant="outline"
          className={cn(
            'hidden lg:flex',
            toolbar ? 'h-6 px-2 text-[11px] font-medium text-muted-foreground' : 'text-xs'
          )}
        >
          {user.broker}
        </Badge>
      )}

      <Badge
        variant={appMode === 'live' ? 'default' : 'secondary'}
        className={cn(
          toolbar ? 'h-6 px-2 text-[11px]' : 'text-xs',
          appMode === 'analyzer' && 'bg-purple-500 hover:bg-purple-600 text-white'
        )}
      >
        <span className={toolbar ? 'hidden min-[1800px]:inline' : 'hidden 2xl:inline'}>
          {modeLabel} {wordFor('menu.modeSuffix')}
        </span>
        <span className={toolbar ? 'min-[1800px]:hidden' : '2xl:hidden'}>{modeLabel}</span>
      </Badge>

      <Button
        variant="ghost"
        size="icon"
        className={iconButton}
        onClick={handleModeToggle}
        disabled={isTogglingMode}
        title={wordFor(appMode === 'live' ? 'menu.switchToAnalyze' : 'menu.switchToLive')}
        aria-label={wordFor(appMode === 'live' ? 'menu.switchToAnalyze' : 'menu.switchToLive')}
      >
        {isTogglingMode ? (
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : appMode === 'live' ? (
          <Zap className={glyph} />
        ) : (
          <BarChart3 className={glyph} />
        )}
      </Button>

      <Button
        variant="ghost"
        size="icon"
        className={iconButton}
        onClick={toggleMode}
        disabled={appMode !== 'live'}
        title={mode === 'light' ? wordFor('menu.darkMode') : wordFor('menu.lightMode')}
        aria-label={mode === 'light' ? wordFor('menu.darkMode') : wordFor('menu.lightMode')}
      >
        {mode === 'light' ? <Sun className={glyph} /> : <Moon className={glyph} />}
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              'rounded-full bg-primary text-primary-foreground',
              toolbar
                ? 'ml-0.5 h-7 w-7 hover:bg-primary/90 hover:text-primary-foreground dark:hover:bg-primary/90'
                : 'h-8 w-8'
            )}
            aria-label={wordFor('menu.userMenu')}
          >
            <span className={toolbar ? 'text-[13px] font-semibold' : 'text-sm font-medium'}>
              {user?.username?.[0]?.toUpperCase() || 'O'}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {filteredProfileMenuItems.map((item) =>
            item.external ? (
              <DropdownMenuItem key={item.href} asChild className="cursor-pointer">
                <a href={item.href} className="flex items-center">
                  <item.icon className="h-4 w-4 mr-2" />
                  {wordFor(navWord(item.label))}
                </a>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                key={item.href}
                onSelect={() => navigate(item.href)}
                className="cursor-pointer"
              >
                <item.icon className="h-4 w-4 mr-2" />
                {wordFor(navWord(item.label))}
              </DropdownMenuItem>
            )
          )}
          <DropdownMenuItem asChild>
            <a
              href="https://docs.openalgo.in"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2"
            >
              <BookOpen className="h-4 w-4" />
              {wordFor('menu.docs')}
            </a>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => setShowLogoutDialog(true)}
            className="text-destructive focus:text-destructive"
          >
            <LogOut className="h-4 w-4 mr-2" />
            {wordFor('menu.logout')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <LogoutConfirmDialog
        open={showLogoutDialog}
        onOpenChange={setShowLogoutDialog}
        onConfirm={handleLogout}
      />
    </>
  )
}
