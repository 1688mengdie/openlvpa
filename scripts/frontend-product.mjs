import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LANDING,
  absorbedProjects,
  frontendProduct,
  frontendProductRoot,
  frontendRootPath,
  frontendSourceRoot,
  landedPlace,
  patchSource,
  payloadFrontendRoot,
  treeMember,
} from './absorbed-sources.mjs';
import { pnpmEntry } from './pnpm-entry.mjs';
import { pnpmEnvironment, standRun } from './target-dir.mjs';
import { readJsonText } from './toml-lines.mjs';

const TREE_PACKAGE_MANIFEST = 'package.json';
const INDEX_HTML = 'index.html';
const ASSETS = 'assets';
const PATCH_DIR = join(fileURLToPath(new URL('..', import.meta.url)), 'patches');
const PATCH_SUFFIX = '.patch.json';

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

function insideRoot(place, stated) {
  const prefix = `${place}/`;
  const at = stated.indexOf(prefix);
  if (at === -1) {
    throw new Error(
      `[frontend-product] ${JSON.stringify(stated)} names no file below ${JSON.stringify(prefix)}, and a file a declaration touches is ` +
        'one it names inside the root it lands in',
    );
  }
  return treeMember(stated.slice(at + prefix.length));
}

function patchFaceFiles(place, face) {
  const stated = Array.isArray(face?.files) ? face.files : [face];
  return stated
    .filter((one) => typeof one?.file === 'string' && one.file !== '')
    .map((one) => ({ file: insideRoot(place, one.file), replacements: one.replacements ?? [] }));
}

export function frontendDeclarations() {
  if (!existsSync(PATCH_DIR)) return [];
  const held = [];
  const payloads = new Set(absorbedProjects().filter((project) => statesTree(project)).map((project) => project.id));
  for (const name of readdirSync(PATCH_DIR).filter((entry) => entry.endsWith(PATCH_SUFFIX)).sort()) {
    const face = readJsonText(readFileSync(join(PATCH_DIR, name), 'utf8'), `[frontend-product] patches/${name}`);
    const place = landedPlace(name, face?.landed, absorbedProjects());
    if (!payloads.has(place.tree)) continue;
    const landed = `${LANDING}${place.tree}/${place.root}`;
    const files = patchFaceFiles(landed, face);
    const creates = [];
    for (const stated of face.creates ?? []) {
      if (typeof stated?.file !== 'string' || stated.file === '' || typeof stated.body !== 'string' || stated.body === '') {
        throw new Error(
          `[frontend-product] patches/${name} states a file to create as ${JSON.stringify(stated)}, and a create names the file it ` +
            'lays and the body it lays there',
        );
      }
      creates.push({ file: insideRoot(landed, stated.file), body: stated.body });
    }
    if (files.length === 0 && creates.length === 0) {
      throw new Error(
        `[frontend-product] patches/${name} lands on frontend and states no file it rewrites and none it lays, so no step of this chain ` +
          'carries it anywhere',
      );
    }
    held.push({ name, landed: place.landed, place, tree: place.tree, root: place.root, face, files, creates });
  }
  return held;
}

function inside(root, stated) {
  const kept = stated.split('/').filter((part) => part !== '' && part !== '.');
  if (kept.length === 0 || kept.includes('..')) {
    throw new Error(`[frontend-product] ${stated} names a place outside ${root}, and a patch lands inside the tree it names`);
  }
  return kept.join('/');
}

function declaredFile(root, stated) {
  return join(root, ...inside(root, stated).split('/'));
}

export function landFrontend(project, declarations) {
  const root = frontendSourceRoot(project);
  const kept = [];
  const carried = [];
  for (const face of declarations) {
    if (face.tree !== project.id) continue;
    for (const entry of face.files) {
      const at = declaredFile(root, entry.file);
      if (!existsSync(at)) {
        throw new Error(`[frontend-product] patches/${face.name} lands ${entry.file} and ${at} stands nowhere in ${root}`);
      }
    }
    const landed = new Map();
    const carried0 = [];
    for (const entry of face.files) {
      const at = declaredFile(root, entry.file);
      const source = landed.get(at) ?? readFileSync(at, 'utf8').replace(/\r\n/g, '\n');
      const held = patchSource(
        source,
        { landed: face.landed, replacements: entry.replacements.map((replacement) => ({ ...replacement, find: replacement.find.replace(/\r\n/g, '\n') })) },
        face.name,
      );
      for (const missed of held.lost) {
        throw new Error(
          `[frontend-product] patches/${face.name} lands part of ${entry.file} and ${JSON.stringify(missed.find)} stands ` +
            `${missed.count} times, and a declaration lands whole or not at all`,
        );
      }
      carried0.push({ place: entry.file, at, source, replacements: entry.replacements, landed: held.text });
      landed.set(at, held.text);
    }
    kept.push(face.name);
    for (const [at, text] of landed) writeFileSync(at, text, 'utf8');
    for (const one of face.creates) {
      const at = declaredFile(root, one.file);
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, one.body, 'utf8');
    }
    carried.push({
      name: face.name,
      landed: `${LANDING}${project.id}/${payloadFrontendRoot(project)}`,
      files: carried0.map((one) => ({
        place: one.place,
        at: one.at,
        source: one.source,
        replacements: one.replacements.map((entry) => ({ ...entry, find: entry.find.replace(/\r\n/g, '\n') })),
        landed: one.landed,
      })),
      creates: face.creates.map((entry) => ({
        place: entry.file,
        at: declaredFile(root, entry.file),
        body: readFileSync(declaredFile(root, entry.file), 'utf8').replace(/\r\n/g, '\n'),
      })),
    });
    console.log(
      `[frontend-product] patches/${face.name}: ${face.files.length} file(s) rewritten and ${face.creates.length} created in ${root}`,
    );
  }
  return { root, names: kept, declared: carried };
}

export function landedDeclarations(project) {
  const root = frontendSourceRoot(project);
  return frontendDeclarations()
    .filter((declared) => declared.tree === project.id)
    .map((declared) => ({
      name: declared.name,
      landed: declared.landed,
      files: declared.files.map((entry) => ({ place: entry.file, at: declaredFile(root, entry.file), replacements: entry.replacements })),
      creates: declared.creates.map((entry) => ({ place: entry.file, at: declaredFile(root, entry.file), body: entry.body })),
    }));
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
  run(process.execPath, [pnpmEntry(held), 'install', '--config.node-linker=hoisted'], root, held);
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
