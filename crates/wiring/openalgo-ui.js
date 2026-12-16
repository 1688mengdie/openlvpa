(function () {
  const app = window.app;
  if (!app) return;
  const root = String(app.appDataDir || "").replace(/\/+$/u, "");
  const wordings = {};

  const write = (selector, attribute) => {
    for (const host of document.querySelectorAll(selector)) {
      const key = String(host.getAttribute("data-i18n") || "");
      const table = wordings[key];
      if (!table) continue;
      const next = app.t(table, key);
      const bound = host.getAttribute("data-i18n-attr");
      const name = bound === null ? attribute : bound;
      if (name === null) host.textContent = next;
      else host.setAttribute(name, next);
    }
  };

  const render = () => {
    write("[data-i18n]", null);
  };

  Promise.resolve(app.fs.readFile(root + "/source/wordings.json"))
    .then((text) => (typeof text === "string" ? JSON.parse(text) : text))
    .then((table) => {
      if (table && typeof table === "object") Object.assign(wordings, table);
    })
    .catch(() => undefined)
    .then(() => {
      render();
      if (typeof app.onLocaleChange === "function") app.onLocaleChange(() => render());
    });
})();
