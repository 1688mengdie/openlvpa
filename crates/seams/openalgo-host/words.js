const WORDS = globalThis.__openalgoWords;

const ATTRIBUTES = Object.freeze(['title', 'placeholder', 'aria-label', 'alt', 'aria-description', 'label', 'value']);

function translated(text) {
  if (typeof text !== 'string') return text;
  if (Object.hasOwn(WORDS, text)) return WORDS[text];
  const said = text.trim();
  if (!Object.hasOwn(WORDS, said)) return text;
  const at = text.indexOf(said);
  return text.slice(0, at) + WORDS[said] + text.slice(at + said.length);
}

function appLocale() {
  const said = globalThis.app?.locale;
  return typeof said === 'string' && said !== '' ? said : 'en-US';
}

const speaksChinese = () => appLocale().startsWith('zh');

function speakNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const stated = node.nodeValue;
    const next = translated(stated);
    if (next !== stated) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  for (const name of ATTRIBUTES) {
    const stated = node.getAttribute(name);
    const next = translated(stated);
    if (next !== stated) node.setAttribute(name, next);
  }
  for (const child of node.childNodes) speakNode(child);
}

function start() {
  document.title = translated(document.title);
  if (speaksChinese()) {
    document.documentElement.setAttribute('lang', appLocale());
    speakNode(document.documentElement);
  }
  globalThis.app?.onLocaleChange?.(start);
}

function speak() {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  new MutationObserver((records) => {
    if (!speaksChinese()) return;
    for (const record of records) {
      if (record.type === 'characterData') speakNode(record.target);
      for (const node of record.addedNodes) speakNode(node);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}
