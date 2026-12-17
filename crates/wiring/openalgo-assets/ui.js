const WORDINGS = {
  title: { 'en-US': 'OpenAlgo Algorithmic Trading', 'zh-CN': 'OpenAlgo 算法交易', 'zh-TW': 'OpenAlgo 演算法交易' },
  name: { 'en-US': 'OpenAlgo', 'zh-CN': 'OpenAlgo 算法交易', 'zh-TW': 'OpenAlgo 演算法交易' },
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
}

applyLocale();
window.app.onLocaleChange(() => applyLocale());

async function loadEndpoint() {
  const frame = document.getElementById('openalgo-ui');
  try {
    const text = await window.app.fs.readFile(`${window.app.appDataDir}/openalgo-endpoint.json`, { encoding: 'utf8' });
    frame.src = JSON.parse(text).origin;
  } catch (error) {
    void error;
  }
}

loadEndpoint();
