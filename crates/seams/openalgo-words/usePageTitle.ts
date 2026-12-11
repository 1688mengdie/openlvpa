import { titleFor } from './pageTitles'
import { wordFor } from './words'

export function usePageTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    document.title = `${titleFor(pathname)} | ${wordFor('brand.name')}`
  }, [pathname])
}
