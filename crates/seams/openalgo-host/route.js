(() => {
  const mount = globalThis.__OPENALGO_MOUNT;
  if (typeof mount !== 'string' || mount === '') throw new Error('这一页没有落在宿主的落点上，前端无从寻址');
  const root = mount.replace(/\/+$/u, '');
  const here = `${location.origin}${root}`;
  const base = document.createElement('base');
  base.setAttribute('href', `${here}/`);
  document.head.prepend(base);
  const underway = () => {
    const at = location.pathname.startsWith(`${root}/`) ? location.pathname.slice(root.length) : '/';
    return at === '' ? '/' : at;
  };
  let href = `${here}${underway()}`;
  const spoken = (value) => {
    const text = typeof value === 'string' ? value : `${value.pathname ?? '/'}${value.search ?? ''}${value.hash ?? ''}`;
    if (text.startsWith('?') || text.startsWith('#')) return `${href}${text}`;
    if (/^[a-z][a-z0-9+.-]*:/iu.test(text) || text.startsWith('//')) return text;
    return `${here}${text.startsWith('/') ? '' : '/'}${text}`;
  };
  addEventListener(
    'popstate',
    (event) => {
      if (event instanceof PopStateEvent) href = `${here}${underway()}`;
    },
    true,
  );
  history.pushState = function pushState(state, unused, url) {
    if (url !== undefined && url !== null) href = spoken(url);
    dispatchEvent(new PopStateEvent('popstate', { state }));
  };
  history.replaceState = function replaceState(state, unused, url) {
    if (url !== undefined && url !== null) href = spoken(url);
    dispatchEvent(new PopStateEvent('popstate', { state }));
  };
  if (`${here}${underway()}` === location.href) return;
  Object.defineProperty(history, 'length', { configurable: true, get: () => 1 });
  Object.defineProperty(history, 'state', { configurable: true, get: () => null });
  Object.defineProperty(location, 'href', { configurable: true, get: () => href, set: spoken });
  Object.defineProperty(location, 'origin', { configurable: true, get: () => here });
  Object.defineProperty(location, 'pathname', { configurable: true, get: () => href.slice(here.length) || '/' });
  Object.defineProperty(location, 'search', { configurable: true, get: () => '' });
  Object.defineProperty(location, 'hash', { configurable: true, get: () => '' });
  location.assign = spoken;
  location.replace = spoken;
})();
