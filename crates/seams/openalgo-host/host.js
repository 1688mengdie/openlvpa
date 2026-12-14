window.app.onLocaleChange((said) => {
  document.documentElement.setAttribute('lang', said);
  speak();
});

speak();
