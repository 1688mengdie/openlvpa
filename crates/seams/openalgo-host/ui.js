const saying = (error) => error.message ?? String(error);

app.on('worker:origin', (origin) => location.replace(origin));

app.call('start').catch((error) => {
  document.getElementById('boot').textContent = saying(error);
});
