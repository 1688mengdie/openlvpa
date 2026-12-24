const status = document.querySelector('.openalgo__status');
let done = false;

function begin(locale) {
  if (done) return;
  done = true;
  window.app.call('start', { locale }).then((reply) => {
    window.location.replace(`${reply.origin}/?openalgo_locale=${encodeURIComponent(locale)}`);
  }).catch((error) => {
    status.textContent = `OpenAlgo: ${(error && error.message) || error}`;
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
