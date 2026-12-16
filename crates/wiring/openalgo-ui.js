(function () {
  const app = window.app;
  if (!app) return;

  const WORDINGS = {
    title: {
      "zh-CN": "OpenAlgo 算法交易",
      "zh-TW": "OpenAlgo 演算法交易",
      "en-US": "OpenAlgo",
    },
  };

  const render = () => {
    document.title = app.t(WORDINGS.title, "OpenAlgo");
  };

  render();
  if (typeof app.onLocaleChange === "function") app.onLocaleChange(() => render());

  if (typeof app.call === "function") app.call("launch", {});
})();
