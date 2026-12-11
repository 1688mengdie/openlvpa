(() => {
  const mount = globalThis.__OPENALGO_MOUNT;
  if (typeof mount !== 'string' || mount === '') return;
  const base = new URL(mount, location.href);
  const root = base.pathname.replace(/\/+$/u, '');
  const at = base.protocol === 'file:' ? `${root}/index.html` : `${root}/`;
  if (location.pathname === at || location.pathname === at.replace(/\/$/u, '')) return;
  const rest = location.href.slice(location.origin.length);
  location.replace(`${base.origin}${at}${rest}`);
})();
