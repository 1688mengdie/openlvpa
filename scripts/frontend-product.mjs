import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPO_ROOT, frontendProduct, frontendProductRoot, frontendSourceRoot, patchSource, treeMember } from './absorbed-sources.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';
import { pnpmEnvironment, standRun } from './target-dir.mjs';
import { readJsonText } from './toml-lines.mjs';

const TREE_PACKAGE_MANIFEST = 'package.json';
const INDEX_HTML = 'index.html';
const ASSETS = 'assets';
const PATCH_DIR = join(REPO_ROOT, 'patches');
const PATCH_SUFFIX = '.patch.json';
const LANDING = 'frontend:';

function run(command, args, cwd, environment) {
  const settled = standRun(command, args, { cwd, environment, encoding: 'utf8' });
  if (settled.said !== '') process.stderr.write(`${settled.said}\n`);
  return settled;
}

export function statesTree(project) {
  const declared = project?.sync?.frontend;
  if (declared === undefined || declared === null) return false;
  return declared.roots.some((root) => root.membership === 'mini-app-payload');
}

export function frontendDeclarations() {
  if (!existsSync(PATCH_DIR)) return [];
  const held = [];
  for (const name of readdirSync(PATCH_DIR).filter((entry) => entry.endsWith(PATCH_SUFFIX)).sort()) {
    const face = readJsonText(readFileSync(join(PATCH_DIR, name), 'utf8'), `[frontend-product] patches/${name}`);
    const landed = typeof face?.landed === 'string' ? face.landed.trim() : '';
    if (!landed.startsWith(LANDING)) continue;
    const root = treeMember(landed.slice(LANDING.length));
    if (!root.includes('/')) {
      throw new Error(
        `[frontend-product] patches/${name} lands ${JSON.stringify(landed)}, and a frontend declaration names the tree root it lands ` +
          'in as `frontend:<tree>/<root>`: no step reads a declaration that names no root',
      );
    }
    const files = faceSourceFiles(root, face);
    const creates = [];
    for (const stated of face.creates ?? []) {
      if (typeof stated?.file !== 'string' || stated.file === '' || typeof stated.body !== 'string' || stated.body === '') {
        throw new Error(
          `[frontend-product] patches/${name} states a file to create as ${JSON.stringify(stated)}, and a create names the file it ` +
            'lays and the body it lays there',
        );
      }
      creates.push({ file: insideRoot(root, stated.file), body: stated.body });
    }
    if (files.length === 0 && creates.length === 0) {
      throw new Error(
        `[frontend-product] patches/${name} lands on frontend and states no file it rewrites and none it lays, so no step of this chain ` +
          'carries it anywhere',
      );
    }
    held.push({ name, landed, tree: root.split('/')[0], files, creates });
  }
  return held;
}

function insideRoot(root, stated) {
  const prefix = `${LANDING}${root}/`;
  const at = stated.indexOf(prefix);
  if (at === -1) {
    throw new Error(
      `[frontend-product] ${JSON.stringify(stated)} names no file below ${JSON.stringify(prefix)}, and a file a declaration touches is ` +
        'one it names inside the root it lands in',
    );
  }
  return treeMember(stated.slice(at + prefix.length));
}

function faceSourceFiles(root, face) {
  const stated = Array.isArray(face?.files) ? face.files : [face];
  return stated
    .filter((entry) => typeof entry?.file === 'string' && entry.file !== '')
    .map((entry) => ({ file: insideRoot(root, entry.file), replacements: entry.replacements ?? [] }));
}

function inside(root, stated) {
  const kept = stated.split('/').filter((part) => part !== '' && part !== '.');
  if (kept.length === 0 || kept.includes('..')) {
    throw new Error(`[frontend-product] ${stated} names a place outside ${root}, and a patch lands inside the tree it names`);
  }
  return join(root, ...kept);
}

export function landFrontend(project, declarations) {
  const root = frontendSourceRoot(project);
  const kept = [];
  for (const declared of declarations) {
    if (declared.tree !== project.id) continue;
    kept.push(declared.name);
    for (const entry of declared.files) {
      const at = inside(root, entry.file);
      const carried = patchSource(readFileSync(at, 'utf8').replace(/\r\n/g, '\n'), { replacements: entry.replacements });
      if (carried.lost.length !== 0) {
        const missed = carried.lost.map((one) => `${JSON.stringify(one.find)} stands ${one.count} times`);
        throw new Error(
          `[frontend-product] patches/${declared.name} lands part of ${entry.file} and ${missed.join(', ')}, and a declaration lands ` +
            'whole or not at all',
        );
      }
      writeFileSync(at, carried.text, 'utf8');
    }
    for (const carried of declared.creates) {
      const at = inside(root, carried.file);
      if (existsSync(at)) {
        throw new Error(`[frontend-product] patches/${declared.name} creates ${carried.file}, and the tree carries that file already`);
      }
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, carried.body, 'utf8');
    }
    console.log(
      `[frontend-product] patches/${declared.name}: ${declared.files.length} file(s) rewritten and ${declared.creates.length} created in ${root}`,
    );
  }
  return { root, names: kept };
}

export function buildFrontend(project, environment) {
  const root = frontendSourceRoot(project);
  const { command } = frontendProduct(project);
  const product = frontendProductRoot(project);
  const card = readJsonText(readFileSync(join(root, TREE_PACKAGE_MANIFEST), 'utf8'), join(root, TREE_PACKAGE_MANIFEST));
  if (typeof card.scripts?.[command] !== 'string' || card.scripts[command].trim() === '') {
    throw new Error(
      `[frontend-product] ${join(root, TREE_PACKAGE_MANIFEST)} states no \`${command}\` script, and the step that builds the page the ` +
        'host runs is the one the declaration names',
    );
  }
  const held = pnpmEnvironment(environment);
  run(process.execPath, [pnpmEntry(held), 'install', '--ignore-scripts', '--config.node-linker=hoisted'], root, held);
  rmSync(product, { recursive: true, force: true });
  run(process.execPath, [pnpmEntry(held), 'run', command], root, held);
  if (!existsSync(join(product, INDEX_HTML)) || readdirSync(join(product, ASSETS)).length === 0) {
    throw new Error(
      `[frontend-product] ${product} carries no page or no asset once \`${command}\` ran in ${root}, and the page the host runs is one ` +
        'that step lays',
    );
  }
  return product;
}
