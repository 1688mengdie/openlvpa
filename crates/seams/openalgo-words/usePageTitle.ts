import { titleFor } from '@/hooks/pageTitles'
import { wordFor } from '@/i18n/words'

export function usePageTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    document.title = `${titleFor(pathname)} | ${wordFor('brand.name')}`
  }, [pathname])
}
