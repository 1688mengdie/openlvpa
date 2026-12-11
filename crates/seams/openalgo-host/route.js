const own = (() => {
  const at = new URL(document.baseURI);
  return at.protocol === 'blob:' || at.protocol === 'data:' ? at : null;
})();

if (own !== null) {
  let kept = null;
  const turn = (method) =>
    function pushState(state, unused, url) {
      kept = state ?? null;
      const text = url === undefined || url === null ? url : String(url);
      return method.call(history, state, '', typeof text === 'string' && text.startsWith('/') ? `${own.origin}${text}` : text);
    };
  const from = { pushState: history.pushState, replaceState: history.replaceState };
  history.pushState = turn(from.pushState);
  history.replaceState = turn(from.replaceState);
  const under = () => (location.hash.startsWith('#/') ? location.hash.slice(1) : '/');
  Object.defineProperty(history, 'length', { configurable: true, get: () => 1 });
  Object.defineProperty(history, 'state', { configurable: true, get: () => kept });
  Object.defineProperty(location, 'origin', { configurable: true, get: () => own.origin });
  Object.defineProperty(location, 'pathname', { configurable: true, get: under });
  Object.defineProperty(location, 'search', { configurable: true, get: () => '' });
  Object.defineProperty(location, 'href', { configurable: true, get: () => `${own.origin}${under()}` });
}
