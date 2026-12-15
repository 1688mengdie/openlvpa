#!/usr/bin/env node

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPOSITORY_ROOT, run } from './target-dir.mjs';
import { absorbedProjects, landTreeCards, mirrorRoot, payloadProject, productRoot, readJsonIn, shapeEntrances, takeRoot, workPath } from './absorbed-sources.mjs';
import { syncAbsorbedMembers } from './sync-absorbed-members.mjs';
import { applySeams } from './seams.mjs';

const PAYLOAD_ID = 'openalgo';

const APP_ID = 'builtin-openalgo';

const NAMESPACE = 'openbitfun';

const SEED_WORDS = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-words', 'words.ts');

const SEED_CARD = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo', 'meta.json');

const SEED_WRAPPER = 'chain-seed.mjs';

const OWN_BUILD = 'build';

function take(projects, environment) {
  for (const project of projects) {
    const at = takeRoot(project);
    mkdirSync(dirname(at), { recursive: true });
    rmSync(at, { recursive: true, force: true });
    run('git', ['clone', '--depth', '1', '--single-branch', '--branch', project.branch, project.url, at], REPOSITORY_ROOT, environment);
  }
}

function ownBuild(project, environment) {
  const root = mirrorRoot(project);
  const scripts = readJsonIn(join(root, 'package.json'))?.scripts ?? {};
  if (typeof scripts[OWN_BUILD] !== 'string' || scripts[OWN_BUILD] === '') {
    throw new Error(`[sync-upstream] ${project.id} states no ${OWN_BUILD} script in its own package.json, and its page stands built by nothing`);
  }
  run('pnpm', ['run', OWN_BUILD], root, environment);
}

function landSeedFiles() {
  const root = productRoot();
  mkdirSync(join(root, 'scripts'), { recursive: true });
  writeFileSync(
    join(root, 'scripts', SEED_WRAPPER),
    [
      "import { spawn } from 'node:child_process';",
      "import { accessSync, constants, readFileSync } from 'node:fs';",
      "import { dirname, extname, join } from 'node:path';",
      "import { fileURLToPath } from 'node:url';",
      '',
      'const root = dirname(dirname(fileURLToPath(import.meta.url)));',
      "const held = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));",
      "const entrance = (held.chainEntrances ?? []).find((one) => one.name === process.argv[2]);",
      "if (entrance === undefined) throw new Error(`[chain-seed] the product states no entrance ${process.argv[2]}`);",
      'const said = String(held.scripts?.[entrance.script] ?? \'\').trim();',
      "const words = said.split(' ').filter((word) => word !== '');",
      "if (words.length === 0) throw new Error(`[chain-seed] the product states no command ${entrance.script}`);",
      "const [command, ...args] = words;",
      'const LAID = process.platform === \'win32\' ? [\'.cmd\', \'.exe\', \'.bat\', \'\'] : [\'\'];',
      'const WORD = /^[A-Za-z0-9\\\\/._:-]+$/u;',
      '',
      'function word(text) {',
      '  return WORD.test(text) ? text : `"${text}"`;',
      '}',
      '',
      'function line(file, held) {',
      '  const at = word(file);',
      "  if (at === file) return [file, ...held.map(word)].join(' ');",
      "  return `\"${[at, ...held.map(word)].join(' ')}\"`;",
      '}',
      '',
      'function stands(at) {',
      '  try {',
      '    accessSync(at, constants.F_OK);',
      '    return true;',
      '  } catch {',
      '    return false;',
      '  }',
      '}',
      '',
      'function laidOnPath(named) {',
      "  if (process.platform !== 'win32') return named;",
      "  if (named.includes('/') || named.includes('\\\\')) return named;",
      "  const stated = process.env.PATH ?? process.env.Path ?? '';",
      "  for (const directory of stated.split(';')) {",
      "    if (directory === '') continue;",
      '    for (const extension of LAID) {',
      '      const at = join(directory, `${named}${extension}`);',
      '      if (stands(at)) return at;',
      '    }',
      '  }',
      '  return named;',
      '}',
      '',
      'function program(named, held) {',
      '  const file = laidOnPath(named);',
      "  if (process.platform !== 'win32' || !['.cmd', '.bat'].includes(extname(file).toLowerCase())) {",
      '    return { file, argv: held, opts: {} };',
      '  }',
      '  return {',
      '    file: process.env.ComSpec ?? process.env.COMSPEC ?? \'cmd.exe\',',
      "    argv: ['/d', '/s', '/c', line(file, held)],",
      '    opts: { windowsVerbatimArguments: true },',
      '  };',
      '}',
      '',
      'function step(named, held) {',
      '  const { file, argv, opts } = program(named, held);',
      '  return new Promise((settled, refused) => {',
      "    const child = spawn(file, argv, { ...opts, cwd: root, env: process.env, stdio: 'inherit', windowsHide: true });",
      "    child.on('error', refused);",
      "    child.on('close', (code) => {",
      '      if (code === 0) settled(undefined);',
      "      else refused(new Error(`[chain-seed] ${named} ${held.join(' ')} leaves with ${code} at ${root}`));",
      '    });',
      '  });',
      '}',
      '',
      "await step('pnpm', ['install']);",
      'await step(command, args);',
      '',
    ].join('\n'),
    'utf8',
  );
  const card = shapeEntrances();
  const scripts = Object.fromEntries(card.map((entrance) => [entrance.script, `node scripts/${SEED_WRAPPER} ${entrance.name}`]));
  const held = readJsonIn(join(root, 'package.json'));
  writeFileSync(
    join(root, 'package.json'),
    `${JSON.stringify({ ...held, chainEntrances: card, scripts: { ...held.scripts, ...scripts } }, null, 2)}\n`,
    'utf8',
  );
}

function userConfigRoot(environment) {
  const stated = environment.OPENBITFUN_USER_ROOT ?? environment.OPENBITFUN_E2E_USER_ROOT;
  if (typeof stated === 'string' && stated !== '') return stated;
  const home = environment.USERPROFILE ?? environment.HOME ?? '';
  if (process.platform === 'win32') {
    const roaming = environment.APPDATA ?? environment.AppData;
    if (typeof roaming !== 'string' || roaming === '') {
      throw new Error('[sync-upstream] the host states no APPDATA, and the user config root stands read off it');
    }
    return join(roaming, NAMESPACE);
  }
  if (process.platform === 'darwin') return join(home, 'Library', 'Application Support', NAMESPACE);
  return join(environment.XDG_CONFIG_HOME ?? join(home, '.config'), NAMESPACE);
}

const WORKER = [
  "const { spawn } = require('child_process');",
  "const { join } = require('path');",
  '',
  'const appDir = process.cwd();',
  '',
  'let child = null;',
  'let origin = null;',
  '',
  'function start() {',
  '  if (child !== null) return Promise.resolve(origin);',
  "  child = spawn(process.env.OPENALGO_PYTHON ?? 'python', [join(appDir, 'app.py')], {",
  '    cwd: appDir,',
  "    stdio: ['ignore', 'pipe', 'pipe'],",
  '    windowsHide: true,',
  '  });',
  '  return new Promise((ready, refused) => {',
  '    const heard = (chunk) => {',
  '      const found = /(https?:\\/\\/[^\\s"\']+)/u.exec(String(chunk));',
  '      if (found === null) return;',
  '      origin = found[1];',
  "      child.stdout.off('data', heard);",
  "      rpcEmit('origin', origin);",
  '      ready(origin);',
  '    };',
  "    child.stdout.on('data', heard);",
  "    child.on('error', refused);",
  "    child.on('exit', (code) => {",
  "      if (origin === null) refused(new Error('the server this app carries left with ' + code));",
  '    });',
  '  });',
  '}',
  '',
  'function stop() {',
  '  if (child !== null) child.kill();',
  '  child = null;',
  '  return Promise.resolve(null);',
  '}',
  '',
  'module.exports = { start, stop };',
  '',
].join('\n');

const PAGE = ["const words = require('../words.ts');", '', "app.on('ready', () => app.t(words));", ''].join('\n');

function landApp(project, environment) {
  const bundle = join(userConfigRoot(environment), 'data', 'miniapps', APP_ID);
  const built = mirrorRoot(project);
  rmSync(bundle, { recursive: true, force: true });
  mkdirSync(join(bundle, 'source'), { recursive: true });
  cpSync(built, join(bundle, 'app'), { recursive: true, dereference: true });
  cpSync(SEED_WORDS, join(bundle, 'words.ts'));
  const card = readJsonIn(SEED_CARD);
  writeFileSync(join(bundle, 'meta.json'), `${JSON.stringify({ ...card, id: APP_ID, version: 1 }, null, 2)}\n`, 'utf8');
  writeFileSync(join(bundle, 'source', 'ui.js'), PAGE, 'utf8');
  writeFileSync(join(bundle, 'source', 'worker.js'), WORKER, 'utf8');
  return { id: APP_ID, at: bundle };
}

export async function compose(projects, environment) {
  take(projects, environment);
  landTreeCards();
  syncAbsorbedMembers();
  landSeedFiles();
  applySeams(environment);
  const app = payloadProject(projects, PAYLOAD_ID);
  ownBuild(app, environment);
  const built = landApp(app, environment);
  rmSync(workPath(), { recursive: true, force: true });
  return built;
}
