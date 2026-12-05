import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mirrorRoot, snapshotSections } from './absorbed-sources.mjs';
import { nshEnvironment } from './nsh-tool.mjs';
import { targetDir, targetPath } from './target-dir.mjs';

const TREE = 'openbitfun';

export const PROFILE = 'desktop-dev';

const NATIVE_CARD = 'src/apps/desktop-nsh/native/Cargo.toml';

const RUNNER_VERSION = /^\s*nsh-[A-Za-z0-9-]+\s*=\s*\{[^}]*\bversion\s*=\s*"=([^"]+)"/;

const LOCKED = ['pnpm-workspace.yaml', 'pnpm-lock.yaml'];

const PUBLISHED = ['Cargo.toml', 'Cargo.lock', 'package.json'];

const MEMBER = /"(?:version|private)"\s*:/;

function section(where) {
  const held = [...snapshotSections({ id: TREE })].find(([at]) => at === where);
  return held === undefined ? null : held[1].text;
}

export function treeRoot() {
  return mirrorRoot({ root: `.lvpa/mirror/${TREE}` });
}

export function treeModules() {
  return join(treeRoot(), 'node_modules');
}

/// npm answers a package by walking up from the file that imports it, and every directory above a tree belongs to this
/// repository: the directories of the tree's own workspace are the ones pnpm answers from, each with the lock it stands in.
export function packageDirectories() {
  const workspaces = [...snapshotSections({ id: TREE }).keys()]
    .filter((where) => where === 'pnpm-workspace.yaml' || where.endsWith('/pnpm-workspace.yaml'))
    .map((where) => where.slice(0, where.length - 'pnpm-workspace.yaml'.length).replace(/\/$/, ''));
  return ['', ...new Set(workspaces)].sort();
}

/// A tree stands below this repository, and every card above it belongs to this repository: the cards the tree states are the
/// ones laid in the working root, where the tree's own workspace directories and the locks they stand under are the tree's and
/// no card of this repository's answers for one of its members. A lock stands under the directory that locks it, and so does
/// the card of the tree root itself, which states the dependencies its own scripts import; a card of a directory that publishes
/// a name and a version is the member's own card and stands under the tree root as well.
export function treeCards() {
  const root = treeRoot();
  const host = targetPath('tree');
  const written = [];
  for (const dir of packageDirectories()) {
    for (const name of [...LOCKED, ...PUBLISHED]) {
      const where = dir === '' ? name : `${dir}/${name}`;
      const at = join(root, ...where.split('/'));
      if (!existsSync(at)) continue;
      const text = readFileSync(at, 'utf8');
      if (PUBLISHED.includes(name) && dir !== '' && !MEMBER.test(text)) continue;
      const to = join(host, ...where.split('/'));
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, text);
      written.push(where);
    }
  }
  return written;
}

export function runnerTargetDir(target) {
  return targetPath('desktop-nsh-runner', ...(target === undefined ? [] : [target]));
}

export function runnerArgs(target) {
  const triple = target === undefined ? [] : ['--target', target];
  return [
    'build',
    '--manifest-path',
    join(treeRoot(), ...NATIVE_CARD.split('/')),
    '--features',
    'runner,dev-server',
    '--target-dir',
    runnerTargetDir(target),
    '--profile',
    PROFILE,
    ...triple,
  ];
}

export function runnerVersion() {
  const text = section(NATIVE_CARD) ?? readFileSync(join(treeRoot(), ...NATIVE_CARD.split('/')), 'utf8');
  const stated = [...new Set(text.split('\n').map((line) => RUNNER_VERSION.exec(line)?.[1]).filter((version) => version !== undefined))];
  if (stated.length !== 1) {
    throw new Error(
      `[nsh-build-tool] ${NATIVE_CARD} states nsh-* over ${stated.length === 0 ? 'no version' : stated.map((one) => `=${one}`).join(' and ')}, and the runner that talks to the dev server is built against one release of the CLI that starts it`,
    );
  }
  return `v${stated[0]}`;
}

export function runNsh(binary, args) {
  process.stdout.write(`$ nsh ${args.join(' ')}\n`);
  const child = spawn(binary, args, { cwd: targetDir(), env: nshEnvironment(binary), stdio: 'inherit', windowsHide: true });
  return new Promise((resolve) => child.on('close', resolve));
}
