import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPO_ROOT, frontendSourceRoot, frontendProduct, mirrorRoot, patchSource, patchSourceFiles, payloadFrontendRoot } from './absorbed-sources.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';
import { pnpmEnvironment, standRun } from './target-dir.mjs';
import { readJsonText } from './toml-lines.mjs';

const TREE_PACKAGE_MANIFEST = 'package.json';
const INDEX_HTML = 'index.html';
const ASSETS = 'assets';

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

export function productRoot(project) {
  const root = mirrorRoot(project);
  const held = payloadFrontendRoot(project);
  const { artifact } = frontendProduct(project);
  const base = held === '.' ? root : join(root, ...held.split('/'));
  return join(base, ...artifact.split('/'));
}

export function frontendDeclarations() {
  const dir = join(REPO_ROOT, 'patches');
  if (!existsSync(dir)) return [];
  const held = [];
  for (const name of readdirSync(dir).filter((entry) => entry.endsWith('.patch.json')).sort()) {
    const path = join(dir, name);
    const face = readJsonText(readFileSync(path, 'utf8'), `[absorbed-sources] patches/${name}`);
    const landed = typeof face.landed === 'string' ? face.landed.trim() : '';
    const root = landed.startsWith('frontend:') ? landed.slice('frontend:'.length) : '';
    if (root === '') continue;
    if (!root.includes('/')) {
      throw new Error(
        `[frontend-product] patches/${name} lands ${JSON.stringify(landed)}, and a frontend declaration names the tree root it lands ` +
          'in as `frontend:<tree>/<root>`: no step reads a declaration that names no root',
      );
    }
    const creates = [];
    if (face.creates !== undefined) {
      if (!Array.isArray(face.creates)) {
        throw new Error(`[frontend-product] patches/${name} states \`creates\` as no list of the files it lays`);
      }
      for (const stated of face.creates) {
        if (typeof stated?.file !== 'string' || stated.file === '' || typeof stated.body !== 'string' || stated.body === '') {
          throw new Error(
            `[frontend-product] patches/${name} states a file to create as ${JSON.stringify(stated)}, and a create names the file it ` +
              'lays and the body it lays there',
          );
        }
        creates.push({ file: stated.file.replace(/\\/g, '/'), body: stated.body });
      }
    }
    held.push({ name, path, landed, root, files: patchSourceFiles(name, face), creates });
  }
  return held;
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
  const landing = `frontend:${project.id}/${payloadFrontendRoot(project)}`;
  const kept = [];
  for (const declared of declarations) {
    if (declared.landed !== landing) continue;
    kept.push(declared.name);
    for (const entry of declared.files) {
      const at = inside(root, entry.file);
      const carried = patchSource(readFileSync(at, 'utf8'), { replacements: entry.replacements });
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
  for (const declared of declarations) {
    if (declared.landed === landing || kept.includes(declared.name)) continue;
    throw new Error(
      `[frontend-product] patches/${declared.name} lands ${declared.landed} and is read by no step: ${root} is the one place a ` +
        `declaration of that shape lands, and it lands ${landing}`,
    );
  }
  return { root, names: kept };
}

export function buildFrontend(project, environment) {
  const root = frontendSourceRoot(project);
  const { command } = frontendProduct(project);
  const product = productRoot(project);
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
