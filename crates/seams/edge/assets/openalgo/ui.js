const status = document.querySelector('.openalgo__status');
let inflight = null;

function begin(locale) {
  if (inflight) return;
  const target = locale || window.app.locale || 'zh-CN';
  inflight = window.app.call('start', { locale: target }).then((reply) => {
    if (reply && reply.origin) window.location.replace(`${reply.origin}/?openalgo_locale=${encodeURIComponent(target)}`);
  }).catch((error) => {
    status.textContent = `OpenAlgo: ${(error && error.message) || error}`;
  }).finally(() => {
    inflight = null;
  });
}

const timer = setTimeout(() => begin(window.app.locale || 'zh-CN'), 1500);
if (window.app.onLocaleChange) {
  window.app.onLocaleChange((locale) => {
    if (locale) begin(locale);
  });
}
window.addEventListener('message', function (e) {
  const d = e && e.data;
  const locale = d && d.type === 'openbitfun:event' && d.event === 'localeChange' && d.payload && d.payload.locale
    || d && d.jsonrpc === '2.0' && d.id === 'openalgo-init-locale' && d.result && d.result.locale;
  if (locale) {
    clearTimeout(timer);
    begin(locale);
  }
});
window.parent.postMessage({ jsonrpc: '2.0', id: 'openalgo-init-locale', method: 'openbitfun/request-locale', params: {} }, '*');
