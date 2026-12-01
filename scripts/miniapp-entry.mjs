#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { REPO_ROOT, absorbedProjects, buildConfigFiles, frontendMembership, frontendRoots, mirrorRoot, strippedAbsence } from './absorbed-sources.mjs';
import { MODULES_DIR, PNPM_HOME_DIR, PNPM_STORE_DIR } from './step-guarantees.mjs';
import { targetDir, targetPath } from './target-dir.mjs';

const DECLARATION = join(REPO_ROOT, 'scripts', 'miniapp-payload.json');
const PATCH_DIR = join(REPO_ROOT, 'patches');
export const PATCH_SUFFIX = '.patch.json';
export const LANDINGS = Object.freeze(['frontend', 'member', 'create']);
const TREE_RUNTIME = 'obf/src/apps/miniapp-shell';

const BUILT_APP_DIR = 'app';

const FRONTEND_WORKSPACE = 'lvpa-frontend';

/// The workspace card a frontend of its own states at its own root: with it the directory a frontend is
/// built in is a workspace root of its own, and pnpm's own upward walk finds there the root that install
/// reads, writes its lock and lays its `node_modules` at. Without it that walk reaches the repository root,
/// and a frontend that is no member of the one closure would be resolved as one. The frontend's own card
/// stands at that root, so the one member the card lists is the root itself.
const OWN_WORKSPACE = 'pnpm-workspace.yaml';

const OWN_WORKSPACE_BODY = 'packages:\n  - "."';

const WORKSPACE_ESCAPES = ['--ignore-workspace', '--lockfile=false', '--no-lockfile'];
/// The one resolution a frontend of its own is resolved through, in the arguments every bench of this
/// repository is resolved with and the four directories the dependency store, the virtual store and the
/// home stand in: a frontend resolved through a second set of those is a second closure beside the one
/// the repository states.
const RESOLUTION = ['--config.node-linker=hoisted'];

export function resolutionEnvironment() {
  return {
    ...process.env,
    npm_config_store_dir: join(targetDir(), PNPM_STORE_DIR),
    npm_config_virtual_store_dir: join(targetDir(), MODULES_DIR),
    npm_config_global_dir: join(targetDir(), PNPM_HOME_DIR),
    PNPM_HOME: join(targetDir(), PNPM_HOME_DIR),
  };
}

export function fail(message) {
  process.stderr.write(`[sync-openalgo-frontend] ${message}\n`);
  process.exit(1);
}

function pnpm() {
  return process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
}

function pnpmIn(dir, args, why) {
  const escaped = args.find((arg) => WORKSPACE_ESCAPES.includes(arg));
  if (escaped !== undefined) {
    fail(`${why} would pass ${escaped} in ${dir}, and there is one member list, one dependency set and one lock at the repository root`);
  }
  const ran = spawnSync(pnpm(), args, {
    cwd: dir,
    stdio: 'inherit',
    shell: pnpm().endsWith('.cmd'),
    env: { ...resolutionEnvironment(), NODE_ENV: 'production' },
  });
  if (ran.status !== 0) {
    fail(`${why} exited ${ran.status} under ${dir}`);
  }
}

export function payloadDeclaration() {
  if (!existsSync(DECLARATION)) {
    fail(`the payload declaration is missing: ${DECLARATION}`);
  }
  const payload = JSON.parse(readFileSync(DECLARATION, 'utf8'));
  for (const key of ['appId', 'source', 'root', 'language']) {
    if (typeof payload[key] !== 'string' || payload[key] === '') {
      fail(`${DECLARATION} names no \`${key}\`, so the landed MiniApp would carry an incomplete identity card`);
    }
  }
  if (payload.language !== 'zh') {
    fail(`${DECLARATION} names \`language\` as ${JSON.stringify(payload.language)}, and a word table replayed over the landed copy states one language`);
  }
  const extra = Object.keys(payload).filter((key) => !['_comment', 'appId', 'source', 'root', 'language'].includes(key));
  if (extra.length > 0) {
    fail(`${DECLARATION} carries ${extra.join(', ')}, and a patch states itself in patches/ rather than a second time here`);
  }
  return payload;
}

export function payloadProject(payload) {
  const project = absorbedProjects().find((entry) => entry.id === payload.source);
  if (project === undefined) {
    fail(`${DECLARATION} names \`source\` as ${JSON.stringify(payload.source)}, and no absorbed tree is declared under that id`);
  }
  if (!frontendRoots(project).includes(payload.root)) {
    fail(
      `${project.id} names no frontend root ${JSON.stringify(payload.root)} among ${frontendRoots(project).join(', ')}, ` +
        'so the payload would be landed from a place that tree does not carry',
    );
  }
  if (frontendMembership(project, payload.root) !== 'mini-app-payload') {
    fail(
      `${project.id} declares ${JSON.stringify(payload.root)} as ${frontendMembership(project, payload.root)}, and ${DECLARATION} ` +
        'lands that root as the MiniApp: one root has one destination',
    );
  }
  return project;
}

export function payloadRootPath(project, payload) {
  const root = mirrorRoot(project);
  return payload.root === '.' ? root : join(root, ...payload.root.split('/'));
}

export function patchFiles() {
  if (!existsSync(PATCH_DIR)) return [];
  const names = readdirSync(PATCH_DIR).sort();
  const stray = names.filter((name) => name.endsWith('.json') && !name.endsWith(PATCH_SUFFIX));
  if (stray.length > 0) {
    fail(
      `patches/ carries ${stray.join(', ')} as .json and not as ${PATCH_SUFFIX}: a patch is written one way in one ` +
        'directory, so a name this chain does not read is a patch that stands where nothing applies it',
    );
  }
  return names.filter((name) => name.endsWith(PATCH_SUFFIX)).map((name) => join(PATCH_DIR, name));
}

function landingHead(path, patch) {
  if (typeof patch.landed !== 'string' || patch.landed === '') {
    fail(`${path} carries no \`landed\`, so nothing says which landing applies it`);
  }
  const head = patch.landed.split(':')[0].trim();
  if (!LANDINGS.includes(head)) {
    fail(
      `${path} says it lands as ${JSON.stringify(patch.landed)}, and a patch lands as ${LANDINGS.join(' or ')}: ` +
        'one patch has one place it is applied at',
    );
  }
  return head;
}

function readPatch(path) {
  let patch;
  try {
    patch = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`${path} does not read as JSON (${error.message}), so nothing says which copy it changes`);
  }
  if (typeof patch.file !== 'string' || patch.file === '') {
    fail(`${path} names no \`file\`, so nothing says which copy it changes`);
  }
  return { path, patch, landing: landingHead(path, patch) };
}

export function declaredPatches(project) {
  const patches = [];
  for (const path of patchFiles()) {
    const held = readPatch(path);
    if (held.patch.file.split('/')[0] !== project.root) continue;
    if (held.landing !== 'frontend') continue;
    patches.push({ name: path.split(/[\\/]/).pop(), path, patch: held.patch });
  }
  return patches;
}

export function readPatchDeclarations() {
  return patchFiles().map((path) => readPatch(path));
}

export function resolveLanding(payload) {
  if (process.env.OPENBITFUN_MINIAPP_ROOT) {
    return join(process.env.OPENBITFUN_MINIAPP_ROOT, payload.appId);
  }
  const userRoot = (() => {
    if (process.env.OPENBITFUN_USER_ROOT) return process.env.OPENBITFUN_USER_ROOT;
    if (process.platform === 'win32') {
      if (!process.env.APPDATA) fail('APPDATA is not set, so the host names no user data root to land the payload in');
      return join(process.env.APPDATA, 'openbitfun');
    }
    const home = process.env.HOME ?? process.env.USERPROFILE ?? '';
    if (home === '') fail('HOME is not set, so the host names no user data root to land the payload in');
    return process.platform === 'darwin'
      ? join(home, 'Library', 'Application Support', 'openbitfun')
      : join(home, '.config', 'openbitfun');
  })();
  return join(userRoot, 'data', 'miniapps', payload.appId);
}

export function landingFacts(payload, project) {
  const root = payloadRootPath(project, payload);
  const files = {};
  for (const name of ['index.html', 'openscript-runner.html']) {
    const at = join(root, name);
    if (!existsSync(at)) {
      fail(
        `${project.id}: ${at} stands nowhere, and the strip spares that page in the mirror the copy is read from, so the landed ` +
          `copy would carry no ${name} for the host to open`,
      );
    }
    files[name] = at;
  }
  return { root, files };
}

function projectSources(project, root, target) {
  const source = join(root, 'src');
  if (!existsSync(source)) {
    fail(`${project.id}: the taken tree carries no ${source}, so the landed copy would carry no source for the patches to land on`);
  }
  const face = shellFace(project);
  const projected = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir).sort()) {
      if (prefix === 'src' && entry === face) continue;
      const full = join(dir, entry);
      const stat = statSync(full);
      const relative = `${prefix}/${entry}`;
      if (stat.isDirectory()) {
        walk(full, relative);
        continue;
      }
      const destination = join(target, ...relative.split('/'));
      mkdirSync(join(destination, '..'), { recursive: true });
      writeFileSync(destination, readFileSync(full));
      projected.push(relative);
    }
  };
  walk(source, 'src');
  return projected;
}

function treeEntry(root, name, target) {
  const path = join(root, ...name.split('/'));
  if (!existsSync(path)) return false;
  const destination = join(target, ...name.split('/'));
  mkdirSync(join(destination, '..'), { recursive: true });
  writeFileSync(destination, readFileSync(path));
  return true;
}

function rootEntry(payload) {
  return [
    '<!doctype html>',
    `<html lang="${payload.language}">`,
    '  <head>',
    '    <meta charset="UTF-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `    <title>${payload.appId}</title>`,
    '    <link rel="stylesheet" href="./source/style.css" />',
    '  </head>',
    '  <body>',
    '    <div id="root"></div>',
    '    <script type="module">',
    "      import { mount } from './source/ui.js';",
    "      mount(document.getElementById('root')).catch((error) => {",
    "        document.getElementById('root').textContent = String(error && error.message ? error.message : error);",
    '      });',
    '    </script>',
    '  </body>',
    '</html>',
    '',
  ].join('\n');
}

function identityCard(payload) {
  return JSON.stringify(
    {
      id: payload.appId,
      name: payload.appId,
      description: `${payload.appId}, landed from the absorbed tree as a MiniApp: no Tauri shell, no window.`,
      icon: 'ChartCandlestick',
      category: 'finance',
      tags: [payload.appId],
      version: 1,
      created_at: 0,
      updated_at: 0,
      permissions: {
        fs: { read: ['{appdata}'], write: ['{appdata}'] },
        shell: { allow: [] },
        net: { allow: [] },
        node: { enabled: false, max_memory_mb: 128, timeout_ms: 5000 },
      },
      ai_context: null,
    },
    null,
    2,
  );
}

function bootModule(payload) {
  return [
    `const BUNDLE = ${JSON.stringify(`./${BUILT_APP_DIR}/index.html`)};`,
    '',
    "export async function mount(element) {",
    "  element.setAttribute('data-openalgo-mounted', 'pending');",
    '  const frame = document.createElement(\'iframe\');',
    '  frame.src = new URL(BUNDLE, import.meta.url).href;',
    '  frame.style.border = \'0\';',
    '  frame.style.width = \'100%\';',
    '  frame.style.height = \'100%\';',
    '  frame.setAttribute(\'title\', ' + JSON.stringify(payload.appId) + ');',
    '  element.appendChild(frame);',
    "  frame.addEventListener('load', () => {",
    "    element.setAttribute('data-openalgo-mounted', 'ready');",
    '  });',
    '}',
    '',
  ].join('\n');
}

const FRONTEND_INPUTS = [
  'package.json',
  'vite.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  'index.html',
  'openscript-runner.html',
  'biome.json',
  'components.json',
  'src',
  'public',
];

const INPUT_SKIP = new Set(['node_modules', 'dist', 'build', 'target', '.turbo', 'coverage', '.git', '.vite']);

function shellFace(project) {
  const absence = strippedAbsence(project);
  return absence === null ? null : absence.segment('');
}

function copyFrontendInputs(project, from, into, skipped) {
  const face = shellFace(project);
  for (const name of FRONTEND_INPUTS) {
    const source = join(from, name);
    if (!existsSync(source)) continue;
    const target = join(into, name);
    if (statSync(source).isDirectory()) {
      const walk = (at, to) => {
        mkdirSync(to, { recursive: true });
        for (const entry of readdirSync(at).sort()) {
          if (INPUT_SKIP.has(entry) || (skipped !== null && skipped.includes(entry))) continue;
          if (face !== null && entry === face) continue;
          const full = join(at, entry);
          const next = join(to, entry);
          if (statSync(full).isDirectory()) {
            walk(full, next);
            continue;
          }
          writeFileSync(next, readFileSync(full));
        }
      };
      walk(source, target);
      continue;
    }
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, readFileSync(source));
  }
}

export function buildFrontend(project, payload) {
  const root = payloadRootPath(project, payload);
  if (frontendMembership(project, payload.root) !== 'mini-app-payload') {
    fail(
      `${project.id} declares its frontend root ${JSON.stringify(payload.root)} as ${frontendMembership(project, payload.root)}, ` +
        'and a root this chain builds for the MiniApp is the one that is a payload',
    );
  }
  const own = join(root, 'package.json');
  /// The card is read where the merge wrote it in the mirror: a tree holds no card of its own after the strip, and the
  /// mirror carries the one the merge wrote, which is what this frontend is resolved and built by.
  if (!existsSync(own)) {
    fail(`${project.id}: ${own} stands nowhere, so nothing declares how its frontend is built`);
  }
  const kept = own;
  const taken = readFileSync(kept, 'utf8');
  let declared;
  try {
    declared = JSON.parse(taken);
  } catch (error) {
    fail(`${project.id}: ${kept} is not readable as JSON (${error.message}), so nothing says how its frontend is built`);
  }
  const script = declared.scripts?.build;
  if (typeof script !== 'string' || script === '') {
    fail(`${project.id}: its package.json names no \`build\` script, so this chain cannot produce its frontend`);
  }
  if (!/\bvite\s+build\b/.test(script)) {
    fail(`${project.id}: its \`build\` script is ${JSON.stringify(script)} and carries no \`vite build\`, so this chain cannot say which step of it writes the static frontend`);
  }
  if (!existsSync(join(root, 'src'))) {
    fail(`${project.id}: the mirror carries no ${join(root, 'src')}, so there is no frontend source to build`);
  }
  const workspace = targetPath(FRONTEND_WORKSPACE, project.id);
  const keyPath = join(workspace, '.lvpa-frontend-source.json');
  const recorded = () => {
    if (!existsSync(keyPath)) return null;
    let held;
    try {
      held = JSON.parse(readFileSync(keyPath, 'utf8')).source;
    } catch {
      fail(`${project.id}: ${keyPath} stands but does not read as JSON, so this step cannot say which sources the workspace holds`);
    }
    if (typeof held !== 'string') {
      fail(`${project.id}: ${keyPath} carries no \`source\` string, so this step cannot say which sources the workspace holds`);
    }
    return held;
  };
  const settled = recorded();
  const sourceKey = () => createHash('sha256')
    .update(taken)
    .update(script)
    .update(sourceDigest(join(root, 'src')))
    .digest('hex');
  /// The key a bench is read by is the mirror's own: a bench's copy says which mirror sources it was copied from and
  /// nothing about whether the mirror still holds those, so a bench that answers for itself would keep a build of a
  /// tree an earlier take landed.
  if (settled === sourceKey() && existsSync(join(workspace, 'src')) && existsSync(join(workspace, OWN_WORKSPACE)) && existsSync(join(workspace, 'dist', 'index.html'))) {
    process.stdout.write(
      `[sync-openalgo-frontend] ${project.id}: ${workspace} holds ${FRONTEND_INPUTS.join(', ')} built from the sources now on disk, ` +
        'so this step neither copies nor resolves nor rebuilds\n',
    );
    return join(workspace, 'dist');
  }
  /// The key a bench is recorded by is read off the mirror, and it is written here rather than recomputed: the install
  /// and the build run in the bench, so a key recomputed over it afterwards would state the bench's own sources.
  const builtFrom = sourceKey();
  rmSync(workspace, { recursive: true, force: true });
  mkdirSync(workspace, { recursive: true });
  copyFrontendInputs(project, root, workspace, buildConfigFiles(project));
  for (const name of buildConfigFiles(project)) treeEntry(root, name, workspace);
  writeFileSync(join(workspace, OWN_WORKSPACE), `${OWN_WORKSPACE_BODY}\n${ownBuilds()}`);
  pnpmIn(workspace, ['install', '--lockfile-only', ...RESOLUTION], `${project.id}'s resolution`);
  pnpmIn(workspace, ['install', '--frozen-lockfile', ...RESOLUTION], `${project.id}'s install`);
  pnpmIn(workspace, ['exec', 'vite', 'build'], `${project.id}'s build`);
  const out = join(workspace, 'dist');
  if (!existsSync(join(out, 'index.html'))) {
    fail(`${project.id}: \`${script}\` finished and ${join(out, 'index.html')} stands nowhere, so the build wrote outside the place this chain reads`);
  }
  writeFileSync(keyPath, `${JSON.stringify({ source: builtFrom }, null, 2)}\n`);
  return out;
}

/// The build decisions this repository's own workspace card states, carried onto the frontend's card: one
/// repository answers a build once, and a frontend resolved under a card that answers nothing would stop on a
/// script the repository it was merged into already decided. The frontend is laid on a bench of its own, so
/// the card it reads is the one written beside it rather than the repository's, which pnpm's walk never reaches.
function ownBuilds() {
  const lines = readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === 'allowBuilds:');
  if (start === -1) return '';
  const held = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line) && line.trim() !== '') break;
    if (line.trim() === '' || !/^\s+\S/.test(line)) continue;
    held.push(line.trimEnd());
  }
  return held.length === 0 ? '' : `allowBuilds:\n${held.join('\n')}\n`;
}

function sourceDigest(dir) {
  const hash = createHash('sha256');
  const walk = (at) => {
    for (const entry of readdirSync(at).sort()) {
      const full = join(at, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        walk(full);
        continue;
      }
      hash.update(full.slice(dir.length)).update(readFileSync(full));
    }
  };
  walk(dir);
  return hash.digest('hex');
}

function copyBuiltApp(from, into) {
  const copied = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir).sort()) {
      const full = join(dir, entry);
      const stat = statSync(full);
      const relative = `${prefix}/${entry}`;
      if (stat.isDirectory()) {
        walk(full, relative);
        continue;
      }
      const destination = join(into, ...relative.split('/'));
      mkdirSync(join(destination, '..'), { recursive: true });
      writeFileSync(destination, readFileSync(full));
      copied.push(relative);
    }
  };
  walk(from, '');
  return copied;
}

export function landBundle(payload, project, target, built) {
  const facts = landingFacts(payload, project);
  if (existsSync(target)) rmSync(target, { recursive: true });
  mkdirSync(join(target, 'source'), { recursive: true });

  const bundle = join(target, 'source');
  const projected = [...projectSources(project, facts.root, target), ...copyBuiltApp(built, join(bundle, BUILT_APP_DIR))];
  for (const name of buildConfigFiles(project)) treeEntry(facts.root, name, target);
  writeFileSync(join(bundle, 'index.html'), readFileSync(facts.files['index.html']));
  writeFileSync(join(bundle, 'style.css'), readFileSync(join(facts.root, 'src', 'index.css')));
  writeFileSync(join(bundle, 'ui.js'), bootModule(payload));
  writeFileSync(join(bundle, 'worker.js'), 'export {};\n');
  writeFileSync(join(bundle, 'esm_dependencies.json'), '[]\n');
  writeFileSync(
    join(bundle, 'package.json'),
    `${JSON.stringify({ name: `miniapp-${payload.appId}`, private: true, dependencies: {} }, null, 2)}\n`,
  );

  writeFileSync(join(target, 'meta.json'), identityCard(payload));
  writeFileSync(join(target, 'index.html'), rootEntry(payload));
  writeFileSync(join(target, 'package.json'), `${JSON.stringify({ name: `miniapp-${payload.appId}`, private: true, dependencies: {} }, null, 2)}\n`);
  writeFileSync(join(target, 'storage.json'), '{}\n');
  writeFileSync(join(target, 'compiled.html'), '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>Loading...</body></html>');
  return { projected, facts };
}

export function replayPatches(project, target, patches) {
  const written = [];
  for (const { path, patch } of patches) {
    if (typeof patch.file !== 'string' || !patch.file.startsWith(`${project.root}/`)) {
      fail(`${path} targets ${JSON.stringify(patch.file)}, which does not stand in ${project.root}`);
    }
    const inside = patch.file.slice(project.root.length + 1);
    const file = join(target, ...inside.split('/'));
    const replacements = patch.replacements ?? [];
    const carried = patch.creates;
    if (replacements.length === 0 && carried === undefined) {
      fail(`${path} carries neither a replacement nor a file, so it changes nothing on the landed copy`);
    }
    if (replacements.length > 0) {
      if (!existsSync(file)) {
        fail(`${path} targets ${inside}, which the landed copy does not carry, so an anchor there names nothing`);
      }
      let text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
      const source = text;
      const anchors = [];
      for (const [index, replacement] of replacements.entries()) {
        if (typeof replacement.find !== 'string' || replacement.find === '') {
          fail(`${path} carries an empty find at replacement ${index + 1}, and a file the host lands carries its own body rather than one a patch spells whole`);
        }
        if (replacement.find === replacement.replace) {
          fail(`${path} has the same find and replace at replacement ${index + 1}, so it changes no byte`);
        }
        const hits = source.split(replacement.find).length - 1;
        if (hits === 0) {
          fail(
            `${path} finds no occurrence of its find text at replacement ${index + 1} in ${inside} of the landed copy, so the ` +
              'premise it stands on does not hold in this copy and this chain lands nothing on a premise it cannot read',
          );
        }
        if (hits > 1) {
          fail(`${path} finds ${hits} occurrences of its find text at replacement ${index + 1} in ${inside}, and one anchor names one place`);
        }
        const at = source.indexOf(replacement.find);
        anchors.push({ index, at, end: at + replacement.find.length, find: replacement.find, replace: replacement.replace });
      }
      for (const [position, one] of anchors.entries()) {
        for (const other of anchors.slice(position + 1)) {
          if (one.at < other.end && other.at < one.end) {
            fail(
              `${path} anchors replacement ${one.index + 1} and replacement ${other.index + 1} on overlapping text of ${inside}, ` +
                'and two anchors over one span state no order the file can be assembled in',
            );
          }
        }
      }
      for (const anchor of [...anchors].sort((one, other) => other.at - one.at)) {
        text = `${text.slice(0, anchor.at)}${anchor.replace}${text.slice(anchor.end)}`;
      }
      writeFileSync(file, text);
      written.push(inside);
    }
    for (const created of carried === undefined ? [] : [carried]) {
      if (typeof created.path !== 'string' || created.path === '') {
        fail(`${path} carries a file and names no path for it, so nothing says where its body is written`);
      }
      if (typeof created.body !== 'string' || created.body === '') {
        fail(`${path} carries ${created.path} and states no body for it, so the file it declares would be written empty`);
      }
      if (!created.path.startsWith(`${project.root}/`)) {
        fail(`${path} carries ${JSON.stringify(created.path)}, which does not stand in ${project.root}`);
      }
      const at = created.path.slice(project.root.length + 1);
      const destination = resolve(join(target, ...at.split('/')));
      const relativeTo = relative(resolve(target), destination).split('\\').join('/');
      if (relativeTo === '' || relativeTo === '..' || relativeTo.startsWith('../') || isAbsolute(relativeTo)) {
        fail(`${path} carries ${created.path}, which does not stand under the landed copy, so nothing in it imports that file`);
      }
      if (existsSync(destination)) {
        fail(`${path} carries ${created.path}, and the landed copy already stands there at ${destination}`);
      }
      mkdirSync(join(destination, '..'), { recursive: true });
      writeFileSync(destination, created.body);
      written.push(at);
    }
  }
  return written;
}

export function syncOpenAlgoFrontend() {
  const payload = payloadDeclaration();
  const project = payloadProject(payload);
  const target = resolveLanding(payload);
  const runtime = join(mirrorRoot(absorbedProjects()[0]), ...TREE_RUNTIME.split('/').slice(1));
  if (!existsSync(runtime)) {
    fail(`${runtime} stands nowhere, so the payload has no window to run in`);
  }
  const patches = declaredPatches(project);
  const landed = landBundle(payload, project, target, buildFrontend(project, payload));
  const patched = replayPatches(project, target, patches);
  return [{ id: project.id, target, projected: landed.projected.length, patched, root: landed.facts.root }];
}
