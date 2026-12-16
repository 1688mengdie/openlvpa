function applyLocale() {
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const entry = window.__obfWords[node.getAttribute('data-i18n')];
    if (entry) node.textContent = window.app.t(entry, node.getAttribute('data-i18n'));
  });
}

applyLocale();
window.app.onLocaleChange(() => applyLocale());
