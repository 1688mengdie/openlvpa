import { address } from './backend-address.js';

const reach = globalThis.fetch;

const stated = (url) => (typeof url === 'string' ? url : url instanceof URL ? url.href : String(url));

const carried = (init) => ({ ...init, credentials: 'include' });

globalThis.fetch = (url, init) => {
  const at = stated(url);
  return reach(at.startsWith('/') ? `${address}${at}` : at, carried(init));
};
