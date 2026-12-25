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

begin(window.app.locale || 'zh-CN');
