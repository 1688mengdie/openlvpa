(function (words) {
  const held = { 'brand.name': 'OpenAlgo' };
  for (const [key, value] of Object.entries(words)) {
    held[key] = value;
    held[value] = value;
  }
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
  globalThis.openalgo = Object.freeze({
    words: Object.freeze(held),
    keyOf(word) {
      const found = Object.keys(held).find((key) => held[key] === word);
      if (found === undefined) throw new Error(`页面上没有 ${JSON.stringify(word)} 这一条中文`);
      return found;
    },
    translated,
    speak,
  });
  document.addEventListener('DOMContentLoaded', () => {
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
  });
})(globalThis.__OPENALGO_WORDS ?? {});
