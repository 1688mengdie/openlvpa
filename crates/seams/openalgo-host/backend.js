const { address } = globalThis.__openalgoAddress;

const reach = globalThis.fetch;

const stated = (url) => (typeof url === 'string' ? url : url instanceof URL ? url.href : String(url && url.url));

/** The one request the page makes to the server it is not served from: at the server's address, carrying the credential that server answers the page's session with. */
globalThis.fetch = (url, init) => {
  const asked = stated(url);
  if (/^[a-z][a-z0-9+.-]*:/i.test(asked) && !asked.startsWith(address)) return reach(url, init);
  return reach(`${address}${asked}`, { ...init, credentials: 'include', mode: 'cors' });
};
