(function () {
  const app = window.app;
  if (!app) return;
  const root = String(app.appDataDir || "").replace(/\/+$/u, "");
  const wordings = {};

  const write = (selector, attribute, bind) => {
    for (const host of document.querySelectorAll(selector)) {
      const key = String(host.getAttribute(bind) || "");
      const table = wordings[key];
      if (!table) continue;
      const next = app.t(table, key);
      if (attribute === null) host.textContent = next;
      else host.setAttribute(attribute, next);
    }
  };

  const render = () => {
    write("[data-i18n]", null, "data-i18n");
    write("[data-i18n-placeholder]", "placeholder", "data-i18n-placeholder");
    write("[data-i18n-title]", "title", "data-i18n-title");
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
