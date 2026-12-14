const { address } = globalThis.__openalgoAddress;

const reach = globalThis.fetch;

const stated = (url) => (typeof url === 'string' ? url : url instanceof URL ? url.href : String(url));

/**
 * The one request the page makes to the server it is not served from: at the server's address, and carrying the
 * credential that server answers the page's session with. Every other request stands passed through whole.
 */
globalThis.fetch = (url, init) => {
  const asked = stated(url);
  const here = asked.startsWith('/');
  if (!here && !asked.startsWith(address)) return reach(asked, init);
  const target = here ? `${address}${asked}` : asked;
  return reach(target, here ? { ...init, credentials: 'include', mode: 'cors' } : { ...init, credentials: 'include' });
};
