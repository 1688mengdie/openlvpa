const { address } = globalThis.__openalgoAddress;

const reach = globalThis.fetch;

const stated = (url) => (typeof url === 'string' ? url : url instanceof URL ? url.href : String(url));

/** A call the page makes of the server it is not served from: one of that server's own paths, or one of its own addresses. */
const ours = (url) => (url.startsWith('/') && !url.startsWith('//')) || url.startsWith(address);

/** A call whose answer the page reads as JSON, by what it says it takes and by what it sends. */
const reads = (headers, body) => {
  const accept = new Headers(headers).get('accept') ?? '';
  if (/application\/(?:[\w.+-]+\+)?json/u.test(accept)) return true;
  if (body === undefined || body === null) return false;
  if (typeof body === 'string' || body instanceof URLSearchParams) return /^\s*[[{]/u.test(String(body));
  return /^\s*[[{]/u.test(new TextDecoder().decode(body));
};

/**
 * The one request the page makes to the server it is not served from: at the server's address, carrying the credential that
 * server answers the page's session with; a call that is no such request is refused, because the page would read the module
 * the host serves where the file it called for stood.
 */
globalThis.fetch = (url, init) => {
  const target = stated(url);
  if (!ours(target)) return reach(url, init);
  const options = { ...init, mode: 'cors', credentials: 'include' };
  if (reads(options.headers, options.body)) return Promise.reject(new TypeError('Failed to fetch'));
  return reach(target.startsWith('/') ? `${address}${target}` : target, options);
};
