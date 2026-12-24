const frame = document.querySelector('.openalgo__view');
const status = document.querySelector('.openalgo__status');
let table = {};
let locale = (window.app && window.app.locale) || 'zh-CN';

function pushLocale() {
  document.documentElement.lang = locale;
  if (frame.contentWindow) {
    frame.contentWindow.postMessage({ type: 'openalgo-locale', locale, table }, '*');
  }
}

if (window.app && typeof window.app.onLocaleChange === 'function') {
  window.app.onLocaleChange((next) => {
    locale = (typeof next === 'string' ? next : next && next.locale) || locale;
    pushLocale();
  });
}

frame.addEventListener('load', pushLocale);

window.app.call('start').then((reply) => {
  table = reply.i18n || {};
  frame.src = `${reply.origin}/`;
  status.style.display = 'none';
  frame.style.display = 'block';
  pushLocale();
}).catch((error) => {
  status.textContent = `OpenAlgo: ${(error && error.message) || error}`;
});
