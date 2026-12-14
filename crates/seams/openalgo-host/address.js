const address = globalThis.__openalgoAddress;

const reach = globalThis.fetch;

const stated = (url) => (typeof url === 'string' ? url : url instanceof URL ? url.href : String(url));

/**
 * A request to the server a page is not served from carries no session and is refused by the policy that server answers
 * a page of another origin with. Every request the page writes, by a path of that server or whole, carries the page's
 * credential and is answered by that server; a request to any other server stands passed through exactly as written.
 */
globalThis.fetch = (url, init) => {
  const asked = stated(url);
  if (asked.startsWith('/')) return reach(`${address}${asked}`, { ...init, credentials: 'include', mode: 'cors' });
  if (asked.startsWith(address)) return reach(asked, { ...init, credentials: 'include' });
  return reach(url, init);
};
