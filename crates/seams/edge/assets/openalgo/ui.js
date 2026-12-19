const WORDINGS = {
  title: { 'en-US': 'OpenAlgo Algorithmic Trading', 'zh-CN': 'OpenAlgo 算法交易', 'zh-TW': 'OpenAlgo 演算法交易' },
  name: { 'en-US': 'OpenAlgo', 'zh-CN': 'OpenAlgo 算法交易', 'zh-TW': 'OpenAlgo 演算法交易' },
  open: { 'en-US': 'Open in browser', 'zh-CN': '在浏览器中打开', 'zh-TW': '在瀏覽器中開啟' },
  unavailable: { 'en-US': 'Backend unavailable', 'zh-CN': '后端不可用', 'zh-TW': '後端無法使用' },
};

function currentLocale() {
  return (window.app && window.app.locale) || 'en-US';
}

function applyLocale() {
  document.documentElement.setAttribute('lang', currentLocale());
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    const entry = WORDINGS[key];
    if (entry) node.textContent = window.app.t(entry, key);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((node) => {
    const key = node.getAttribute('data-i18n-title');
    const entry = WORDINGS[key];
    if (entry) node.title = window.app.t(entry, key);
  });
}

function loadOrigin() {
  window.app
    .call('openalgo.origin', {})
    .then((reply) => {
      document.querySelector('.openalgo__origin').textContent = reply.origin;
      const view = document.querySelector('.openalgo__view');
      view.src = reply.origin;
      view.hidden = false;
      const open = document.querySelector('button.openalgo__open');
      open.hidden = false;
      open.addEventListener('click', () => {
        window.app.system.openExternal(reply.origin).catch(() => {});
      });
    })
    .catch(() => {
      document.querySelector('.openalgo__status').hidden = false;
    });
}

applyLocale();
window.app.onLocaleChange(() => applyLocale());
loadOrigin();
