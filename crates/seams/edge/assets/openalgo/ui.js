const WORDINGS = {
  title: { 'en-US': 'OpenAlgo Algorithmic Trading', 'zh-CN': 'OpenAlgo ????', 'zh-TW': 'OpenAlgo ?????' },
  name: { 'en-US': 'OpenAlgo', 'zh-CN': 'OpenAlgo ????', 'zh-TW': 'OpenAlgo ?????' },
  open: { 'en-US': 'Open in browser', 'zh-CN': '???????', 'zh-TW': '???????' },
  unavailable: { 'en-US': 'Backend unavailable', 'zh-CN': '?????', 'zh-TW': '??????' },
  loading: { 'en-US': 'Starting?', 'zh-CN': '?????', 'zh-TW': '?????' },
  workspace: { 'en-US': 'OpenAlgo workspace', 'zh-CN': 'OpenAlgo ???', 'zh-TW': 'OpenAlgo ???' },
};
const VIEW_LABELS = {
  'zh-CN': {
    'Dashboard': '???', 'Positions': '??', 'Orderbook': '???', 'Tradebook': '???',
    'Trading': '??', 'Agent': '???', 'Platforms': '??', 'Strategies': '??',
    'Logs': '??', 'Tools': '??', 'Holdings': '????', 'Alerts': '??',
    'Settings': '??', 'Search': '??', 'Admin': '??', 'Profile': '????',
    'Orders': '??', 'Positions & Holdings': '??', 'Sandbox': '??', 'Analytics': '??',
    'Analyzer': '???', 'Python Strategies': 'Python ??', 'Flow Editor': '?????',
    'PnL Tracker': '????', 'Master Contract': '???', 'Connected devices': '?????',
    'Leverage': '??', 'Historify': '????', 'Scalping': '???', 'Action Center': '????',
  },
  'zh-TW': {
    'Dashboard': '???', 'Positions': '??', 'Orderbook': '???', 'Tradebook': '???',
    'Trading': '??', 'Agent': '???', 'Platforms': '??', 'Strategies': '??',
    'Logs': '??', 'Tools': '??', 'Holdings': '????', 'Alerts': '??',
    'Settings': '??', 'Search': '??', 'Admin': '??', 'Profile': '????',
    'Orders': '??', 'Positions & Holdings': '??', 'Sandbox': '??', 'Analytics': '??',
    'Analyzer': '???', 'Python Strategies': 'Python ??', 'Flow Editor': '?????',
    'PnL Tracker': '????', 'Master Contract': '???', 'Connected devices': '?????',
    'Leverage': '??', 'Historify': '????', 'Scalping': '???', 'Action Center': '????',
  },
};

function currentLocale() {
  return (window.app && window.app.locale) || 'en-US';
}

function applyLocale() {
  const locale = currentLocale();
  document.documentElement.setAttribute('lang', locale);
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
  const view = document.querySelector('.openalgo__view');
  if (view) view.title = window.app.t(WORDINGS.workspace, 'workspace');
  const frame = view && view.contentDocument;
  const labels = VIEW_LABELS[locale];
  if (frame && labels) {
    frame.querySelectorAll('a, button, span, h1, h2, h3, label, li').forEach((node) => {
      const text = (node.textContent || '').trim();
      if (labels[text]) node.textContent = labels[text];
    });
  }
}

function loadOrigin() {
  const view = document.querySelector('.openalgo__view');
  const status = document.querySelector('.openalgo__status');
  status.textContent = window.app.t(WORDINGS.loading, 'loading');
  status.hidden = false;
  window.app
    .call('start', { lang: currentLocale() })
    .then((reply) => {
      status.hidden = true;
      document.querySelector('.openalgo__origin').textContent = reply.origin;
      view.src = reply.origin + '/';
      view.hidden = false;
      const open = document.querySelector('button.openalgo__open');
      open.hidden = false;
      open.addEventListener('click', () => {
        window.app.system.openExternal(reply.origin).catch(() => {});
      });
      applyLocale();
    })
    .catch(() => {
      status.textContent = window.app.t(WORDINGS.unavailable, 'unavailable');
      status.hidden = false;
    });
}

applyLocale();
window.app.onLocaleChange(() => {
  applyLocale();
  loadOrigin();
});
loadOrigin();
