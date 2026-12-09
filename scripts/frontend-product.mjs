import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LANDING,
  absorbedProjects,
  frontendProduct,
  frontendProductRoot,
  frontendSourceRoot,
  landedPlace,
  patchSource,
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
  const prefix = `${LANDING}${place}/`;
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
  for (const name of readdirSync(PATCH_DIR).filter((entry) => entry.endsWith(PATCH_SUFFIX)).sort()) {
    const face = readJsonText(readFileSync(join(PATCH_DIR, name), 'utf8'), `[frontend-product] patches/${name}`);
    const place = landedPlace(name, face?.landed, absorbedProjects());
    if (place.tree === null) continue;
    const root = `${place.tree}/${place.root}`;
    const files = patchFaceFiles(root, face);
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
    held.push({ name, landed: place.landed, place, tree: place.tree, root: place.root, face, files, creates });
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
  const kept = [];
  for (const declared of declarations) {
    if (declared.tree !== project.id) continue;
    if (!existsSync(declared.place.files)) {
      throw new Error(
        `[frontend-product] patches/${declared.name} lands ${JSON.stringify(declared.landed)}, and ${declared.place.files} stands ` +
          'nowhere: a frontend declaration lands inside a root its tree carries',
      );
    }
    const carried = declared.files.map((entry) => {
      const at = inside(root, entry.file);
      if (!existsSync(at)) {
        throw new Error(`[frontend-product] patches/${declared.name} lands ${entry.file} and ${at} stands nowhere in ${root}`);
      }
      return { at, entry, text: readFileSync(at, 'utf8').replace(/\r\n/g, '\n') };
    });
    const stated = new Map();
    for (const one of carried) stated.set(one.at, stated.get(one.at) ?? one.text);
    const landed = new Map();
    for (const one of carried) {
      const held = patchSource(
        landed.get(one.at) ?? stated.get(one.at),
        { landed: declared.landed, replacements: one.entry.replacements.map((replacement) => ({ ...replacement, find: replacement.find.replace(/\r\n/g, '\n') })) },
        declared.name,
      );
      for (const missed of held.lost) {
        throw new Error(
          `[frontend-product] patches/${declared.name} lands part of ${one.entry.file} and ${JSON.stringify(missed.find)} stands ` +
            `${missed.count} times, and a declaration lands whole or not at all`,
        );
      }
      landed.set(one.at, held.text);
    }
    kept.push(declared.name);
    for (const [at, text] of landed) writeFileSync(at, text, 'utf8');
    for (const one of declared.creates) {
      const at = inside(root, one.file);
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, one.body, 'utf8');
    }
    console.log(
      `[frontend-product] patches/${declared.name}: ${carried.length} file(s) rewritten and ${declared.creates.length} created in ${root}`,
    );
  }
  return { root, names: kept, declared: landedDeclarations(project) };
}

export function landedDeclarations(project) {
  return frontendDeclarations()
    .filter((declared) => declared.tree === project.id)
    .map((declared) => {
      const at = (inside) => join(frontendSourceRoot(project), ...inside.split('/'));
      const stated = declared.root === '.' ? project.id : `${project.id}/${declared.root}`;
      return {
        name: declared.name,
        landed: declared.landed,
        files: declared.files.map((entry) => ({ place: `${stated}/${entry.file}`, at: at(entry.file), replacements: entry.replacements })),
        creates: declared.creates.map((entry) => ({ place: `${stated}/${entry.file}`, at: at(entry.file), body: entry.body })),
      };
    });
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
