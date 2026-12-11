import WORDS from './words-of-the-app.js';

const held = WORDS;
const translated = (text) => (typeof text === 'string' && Object.hasOwn(held, text) ? held[text] : text);
const visited = new WeakSet();

function speak(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const next = translated(node.nodeValue);
    if (next !== node.nodeValue) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || visited.has(node)) return;
  visited.add(node);
  for (const name of ['title', 'placeholder', 'aria-label', 'alt']) {
    const stated = node.getAttribute(name);
    const next = translated(stated);
    if (next !== stated) node.setAttribute(name, next);
  }
  for (let child = node.firstChild; child !== null; child = child.nextSibling) speak(child);
}

function start() {
  speak(document.documentElement);
  const title = document.title;
  const spoken = translated(title);
  if (spoken !== title) document.title = spoken;
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) speak(node);
      if (record.type === 'characterData') speak(record.target);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}

export function speak() {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}

export { held, translated };
