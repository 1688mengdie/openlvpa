(() => {
  const WORDS = {
    "Dashboard": "仪表盘",
    "Orderbook": "委托单",
    "Tradebook": "成交记录",
    "Positions": "持仓",
    "Trading": "交易",
    "Agent": "智能体",
    "Platforms": "平台",
    "Strategies": "策略",
    "Logs": "日志",
    "Tools": "工具",
    "Profile": "个人资料",
    "API Key": "API 密钥",
    "Action Center": "操作中心",
    "Connected devices": "已连接设备",
    "Alerts": "提醒",
    "Holdings": "持股",
    "Flow Editor": "流程编辑器",
    "Scalping": "短线交易",
    "Python Strategies": "Python 策略",
    "PnL Tracker": "盈亏追踪",
    "Historify": "历史数据",
    "Search": "搜索",
    "Sandbox": "沙箱",
    "Leverage": "杠杆",
    "Admin": "管理",
    "Docs": "文档",
    "Trading Dashboard": "交易仪表盘",
    "Overview of your trading account and market positions": "交易账户与市场持仓概览"
  };
  const host = window.app;
  const table = (word) => ({ 'zh-CN': WORDS[word] });
  const localize = (text) => {
    const trimmed = text.trim();
    if (trimmed === '') return text;
    if (!Object.prototype.hasOwnProperty.call(WORDS, trimmed)) return text;
    const held = host.t(table(trimmed), trimmed);
    const lead = text.slice(0, text.indexOf(trimmed));
    return lead + held + text.slice(lead.length + trimmed.length);
  };
  const SKIP = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, TEXTAREA: 1 };
  const NODES = new WeakSet();
  const walk = (root) => {
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.parentElement && !SKIP[node.parentElement.tagName] && NODES.has(node)) {
          const next = localize(node.nodeValue);
          if (next !== node.nodeValue) node.nodeValue = next;
        }
        continue;
      }
      for (let child = node.firstChild; child; child = child.nextSibling) stack.push(child);
      if (node.attributes) {
        for (const name of ['placeholder', 'title', 'aria-label']) {
          const value = node.getAttribute(name);
          if (value !== null) node.setAttribute(name, localize(value));
        }
      }
    }
  };
  const localizeDocument = () => {
    document.documentElement.setAttribute('lang', host.locale);
    walk(document.body || document.documentElement);
  };
  const tree = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          NODES.add(node);
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          walk(node);
        }
      }
      if (record.type === 'characterData' && NODES.has(record.target)) {
        const next = localize(record.target.nodeValue);
        if (next !== record.target.nodeValue) record.target.nodeValue = next;
      }
    }
  });
  const start = () => {
    localizeDocument();
    tree.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });
    host.onLocaleChange(localizeDocument);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
