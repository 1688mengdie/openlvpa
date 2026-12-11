import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { titleFor } from '@/hooks/pageTitles'

export function usePageTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    document.title = titleFor(pathname)
  }, [pathname])
}
