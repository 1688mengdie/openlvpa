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

const SEED_SCRIPTS = join(REPOSITORY_ROOT, 'scripts');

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
  cpSync(SEED_SCRIPTS, join(root, 'scripts'), { recursive: true });
  writeFileSync(
    join(root, 'scripts', SEED_WRAPPER),
    [
      "import { join } from 'node:path';",
      "import { hostEnvironment } from './build-environment.mjs';",
      "import { absorbedProjects, productRoot, readJsonIn } from './absorbed-sources.mjs';",
      "import { compose } from './sync-upstream.mjs';",
      "import { speakRun } from './target-dir.mjs';",
      '',
      "const entrance = readJsonIn(new URL('./chain.json', import.meta.url)).entrances.find((held) => held.name === process.argv[2]);",
      'const environment = hostEnvironment(process.env);',
      'const cwd = join(productRoot(), entrance.at);',
      'const spoken = { cwd, environment, stdio: \'inherit\', windowsHide: true };',
      'await compose(absorbedProjects(), environment);',
      "await speakRun('pnpm', ['install'], spoken);",
      "await speakRun('pnpm', ['run', entrance.script], spoken);",
      '',
    ].join('\n'),
    'utf8',
  );
  const card = shapeEntrances();
  writeFileSync(join(root, 'scripts', 'chain.json'), `${JSON.stringify({ entrances: card }, null, 2)}\n`, 'utf8');
  const scripts = Object.fromEntries(
    card.map((entrance) => [entrance.script, `node scripts/${SEED_WRAPPER} ${entrance.name}`]),
  );
  const held = readJsonIn(join(root, 'package.json'));
  writeFileSync(
    join(root, 'package.json'),
    `${JSON.stringify({ ...held, scripts: { ...held.scripts, ...scripts } }, null, 2)}\n`,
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
