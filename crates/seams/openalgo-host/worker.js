const { spawn } = require('child_process');
const { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync } = require('fs');
const { dirname, join } = require('path');

const PAYLOAD = 'openalgo-payload';

const INTERPRETER_CARD = 'interpreter.json';

const ORIGIN = /^http:\/\/127\.0\.0\.1:\d+$/u;

const READY_MS = 540000;

const BEAT_MS = 60000;

const source = join(dirname(process.argv[1]), PAYLOAD);

const target = join(process.cwd(), PAYLOAD);

let server = null;

let beat = null;

let limit = null;

function release() {
  clearTimeout(limit);
  limit = null;
  clearInterval(beat);
  beat = null;
  const child = server;
  if (child === null) return;
  server = null;
  if (child.exitCode === null && child.signalCode === null) child.kill();
}

process.on('exit', release);
process.on('SIGTERM', release);
process.on('SIGINT', release);

function interpreterOf(python) {
  return join(python, ...readFileSync(join(python, INTERPRETER_CARD), 'utf8').trim().split('/'));
}

function start() {
  if (server !== null) return Promise.resolve(globalThis.__openalgoOrigin ?? null);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(join(target, 'python'), { recursive: true });
  cpSync(join(source, 'app'), join(target, 'app'), { recursive: true });
  copyFileSync(join(source, 'runtime.py'), join(target, 'runtime.py'));
  cpSync(join(source, 'python', 'current'), join(target, 'python', 'current'), { recursive: true });
  const interpreter = interpreterOf(join(target, 'python', 'current'));
  return new Promise((ready, refused) => {
    const child = spawn(interpreter, [join(target, 'runtime.py')], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const late = [];
    let heard = false;
    limit = setTimeout(() => {
      release();
      refused(new Error(`the server this app carries answered no address within ${READY_MS} ms`));
    }, READY_MS);
    beat = setInterval(() => rpcEmit('heartbeat', Date.now()), BEAT_MS);
    const settle = () => {
      clearTimeout(limit);
      limit = null;
      for (const line of late) console.log(line);
      late.length = 0;
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      for (const line of chunk.split(/\r?\n/u)) {
        if (line === '') continue;
        if (heard) console.log(line);
        else if (!ORIGIN.test(line)) late.push(line);
        else {
          heard = true;
          globalThis.__openalgoOrigin = line;
          server = child;
          settle();
          ready(line);
          rpcEmit('origin', line);
        }
      }
    });
    const whole = [];
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      whole.push(chunk);
      process.stderr.write(chunk);
    });
    child.on('error', (error) => {
      settle();
      refused(error);
    });
    child.on('exit', (code, signal) => {
      settle();
      release();
      if (heard) process.stderr.write(`the server this app carries left with ${code ?? signal}\n`);
      else refused(new Error(`the server this app carries left with ${code ?? signal} before it answered: ${whole.join('')}`));
    });
  });
}

function stop() {
  release();
  return Promise.resolve(null);
}

module.exports = { start, stop };
