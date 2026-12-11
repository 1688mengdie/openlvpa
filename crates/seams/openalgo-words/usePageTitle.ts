export function usePageTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    const title = titleFor(pathname)
    document.title = title === null ? wordFor('brand.name') : `${title} | ${wordFor('brand.name')}`
  }, [pathname])
}
