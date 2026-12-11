{
  const order = globalThis.__OPENALGO_ORDER;
  import(order.nav).then((nav) => {
    if (nav.default) nav.default();
    import('./route.js').then(() => {
      import(order.words).then((words) => {
        words.default(Object.freeze(globalThis.__OPENALGO_WORDS ?? {}));
        delete globalThis.__OPENALGO_WORDS;
        delete globalThis.__OPENALGO_ORDER;
        delete globalThis.__OPENALGO_MOUNT;
        const title = document.title;
        const spoken = globalThis.openalgo.translated(title);
        if (spoken !== title) document.title = spoken;
      });
    });
  });
}
