const status = document.querySelector('.openalgo__status');
const locale = (window.app && window.app.locale) || 'zh-CN';

window.app.call('start', { locale }).then((reply) => {
  window.location.replace(`${reply.origin}/?openalgo_locale=${encodeURIComponent(locale)}`);
}).catch((error) => {
  status.textContent = `OpenAlgo: ${(error && error.message) || error}`;
});
