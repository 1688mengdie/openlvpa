const address = globalThis.__openalgoAddress;

const reach = globalThis.fetch;

const stated = (url) => (typeof url === 'string' ? url : url instanceof URL ? url.href : String(url));

/**
 * The one request the page makes to the server it is not served from: at the server's address, and carrying the
 * credential that server answers the page's session with. Every other request stands passed through whole.
 */
globalThis.fetch = (url, init) => {
  const asked = stated(url);
  if (asked.startsWith('/')) return reach(`${address}${asked}`, { ...init, credentials: 'include', mode: 'cors' });
  if (asked.startsWith(address)) return reach(asked, { ...init, credentials: 'include' });
  if (!asked.startsWith('http')) return reach(`${address}/${asked}`, { ...init, credentials: 'include', mode: 'cors' });
  return reach(asked, init);
};

