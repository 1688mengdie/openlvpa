app.on('worker:origin', (origin) => location.replace(origin));

app.call('start');
