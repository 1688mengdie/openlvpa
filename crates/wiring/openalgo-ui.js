(function () {
  const app = window.app;
  if (!app) return;
  const root = String(app.appDataDir || "").replace(/\/+$/u, "");
  const wordings = {};
  const state = { ready: false, busy: false, text: new WeakMap(), attr: new WeakMap(), nodes: [], hosts: [] };

  const lookup = (key) => {
    const table = wordings[key];
    return table ? app.t(table, key) : key;
  };

  const applyText = (node) => {
    let record = state.text.get(node);
    if (!record) {
      const raw = node.nodeValue || "";
      const key = raw.trim();
      if (!key || lookup(key) === key) return;
      record = { raw, key };
      state.text.set(node, record);
      state.nodes.push(node);
    }
    const next = lookup(record.key);
    const wanted = record.raw.replace(record.key, next);
    if (node.nodeValue !== wanted) node.nodeValue = wanted;
  };

  const applyAttr = (host) => {
    let names = state.attr.get(host);
    if (!names) {
      names = ["placeholder", "title", "aria-label", "alt"].filter((name) => {
        const held = host.getAttribute(name);
        return held && lookup(held.trim()) !== held.trim();
      });
      if (!names.length) return;
      state.attr.set(host, names);
      state.hosts.push(host);
    }
    for (const name of names) {
      const held = host.getAttribute(name);
      if (!held) continue;
      const key = held.trim();
      const next = lookup(key);
      const wanted = held.replace(key, next);
      if (host.getAttribute(name) !== wanted) host.setAttribute(name, wanted);
    }
  };

  const translate = () => {
    if (state.busy) return;
    state.busy = true;
    try {
      for (const node of state.nodes) applyText(node);
      for (const host of state.hosts) applyAttr(host);
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) applyText(node);
      for (const host of document.querySelectorAll("[placeholder],[title],[aria-label],[alt]")) applyAttr(host);
    } finally {
      state.busy = false;
    }
  };

  const start = () => {
    state.ready = true;
    translate();
    if (typeof app.onLocaleChange === "function") app.onLocaleChange(() => translate());
  };

  Promise.resolve(app.fs.readFile(root + "/source/wordings.json"))
    .then((text) => (typeof text === "string" ? JSON.parse(text) : text))
    .then((table) => {
      if (table && typeof table === "object") Object.assign(wordings, table);
    })
    .catch(() => undefined)
    .then(start);
})();
