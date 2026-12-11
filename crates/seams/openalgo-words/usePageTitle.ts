function wordOf(route: string): Word {
  const named = route
    .split('/')
    .filter((part) => part !== '')
    .flatMap((part) => part.split('-'))
    .map((part, at) => (at === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join('')
  return `page.${named === '' ? 'home' : named}` as Word
}

function nameOf(title: string): Word {
  const named = title
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part !== '')
    .map((part, at) => (at === 0 ? part.toLowerCase() : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()))
    .join('')
  return `page.${named}` as Word
}

function getPageTitle(pathname: string): string {
  const stated = PAGE_TITLES[pathname]
  if (stated !== undefined) {
    return wordFor(wordOf(pathname))
  }

  for (const { pattern, title } of DYNAMIC_TITLES) {
    if (pattern.test(pathname)) {
      return wordFor(nameOf(title))
    }
  }

  return wordFor('brand.name')
}