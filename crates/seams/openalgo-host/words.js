import WORDS from './words-of-the-app.js';

const ATTRIBUTES = Object.freeze(['title', 'placeholder', 'aria-label', 'alt']);

const translated = (text) => (typeof text === 'string' && Object.hasOwn(WORDS, text) ? WORDS[text] : text);

function speakNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    node.nodeValue = translated(node.nodeValue);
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
  speakNode(document.documentElement);
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') speakNode(record.target);
      for (const node of record.addedNodes) speakNode(node);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}

export function speak() {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
