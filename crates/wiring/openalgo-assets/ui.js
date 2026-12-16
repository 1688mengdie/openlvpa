function applyLocale() {
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    const entry = WORDINGS[key];
    if (entry) node.textContent = window.app.t(entry, key);
  });
}

applyLocale();
window.app.onLocaleChange(() => applyLocale());
