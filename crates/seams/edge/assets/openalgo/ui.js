const WORDINGS = {
  title: { 'en-US': 'OpenAlgo Algorithmic Trading', 'zh-CN': 'OpenAlgo 算法交易', 'zh-TW': 'OpenAlgo 演算法交易' },
  name: { 'en-US': 'OpenAlgo', 'zh-CN': 'OpenAlgo 算法交易', 'zh-TW': 'OpenAlgo 演算法交易' },
  open: { 'en-US': 'Open in browser', 'zh-CN': '在浏览器中打开', 'zh-TW': '在瀏覽器中開啟' },
  unavailable: { 'en-US': 'Backend unavailable', 'zh-CN': '后端不可用', 'zh-TW': '後端無法使用' },
  loading: { 'en-US': 'Loading…', 'zh-CN': '正在启动…', 'zh-TW': '正在啟動…' },
  workspace: { 'en-US': 'OpenAlgo workspace', 'zh-CN': 'OpenAlgo 工作区', 'zh-TW': 'OpenAlgo 工作區' },
};
const VIEW_LABELS = {
  'zh-CN': {
    'Dashboard': '仪表盘', 'Positions': '持仓', 'Orderbook': '订单簿', 'Tradebook': '成交簿',
    'Trading': '交易', 'Agent': '智能体', 'Platforms': '平台', 'Strategies': '策略',
    'Logs': '日志', 'Tools': '工具', 'Holdings': '库存', 'Alerts': '告警',
    'Settings': '设置', 'Search': '搜索', 'Admin': '管理', 'Profile': '个人资料',
    'Orders': '订单', 'Positions & Holdings': '持仓与库存', 'Sandbox': '沙盒', 'Analytics': '分析',
    'Analyzer': '分析器', 'Python Strategies': 'Python 策略', 'Flow Editor': '流程编辑器',
    'PnL Tracker': '盈亏追踪', 'Master Contract': '合约主表', 'Connected devices': '已连接设备',
    'Leverage': '杠杆', 'Historify': '历史数据', 'Scalping': '短线交易', 'Action Center': '操作中心',
    'Home': '首页', 'Books': '账簿', 'Terminals': '终端', 'Automate': '自动化', 'Data': '数据',
    'System': '系统', 'Docs': '文档', 'Welcome': '欢迎', 'Loading…': '正在加载…',
  },
  'zh-TW': {
    'Dashboard': '儀表板', 'Positions': '持倉', 'Orderbook': '委託簿', 'Tradebook': '成交簿',
    'Trading': '交易', 'Agent': '智慧代理人', 'Platforms': '平台', 'Strategies': '策略',
    'Logs': '日誌', 'Tools': '工具', 'Holdings': '庫存', 'Alerts': '警示',
    'Settings': '設定', 'Search': '搜尋', 'Admin': '管理', 'Profile': '個人資料',
    'Orders': '委託單', 'Positions & Holdings': '持倉與庫存', 'Sandbox': '沙箱', 'Analytics': '分析',
    'Analyzer': '分析器', 'Python Strategies': 'Python 策略', 'Flow Editor': '流程編輯器',
    'PnL Tracker': '損益追蹤', 'Master Contract': '合約主表', 'Connected devices': '已連線裝置',
    'Leverage': '槓桿', 'Historify': '歷史資料', 'Scalping': '短線交易', 'Action Center': '操作中心',
    'Home': '首頁', 'Books': '帳簿', 'Terminals': '終端', 'Automate': '自動化', 'Data': '資料',
    'System': '系統', 'Docs': '文件', 'Welcome': '歡迎', 'Loading…': '正在載入…',
  },
};

function normalizeLocale(raw) {
  if (!raw) return 'en-US';
  if (raw.startsWith('zh-TW') || raw.startsWith('zh-Hant') || raw === 'zh-HK') return 'zh-TW';
  if (raw.startsWith('zh')) return 'zh-CN';
  return 'en-US';
}

function currentLocale() {
  return normalizeLocale(window.app && window.app.locale);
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
