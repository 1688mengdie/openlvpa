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

function faceSourceFiles(place, face) {
  const stated = Array.isArray(face?.files) ? face.files : [face];
  return stated
    .filter((entry) => typeof entry?.file === 'string' && entry.file !== '')
    .map((entry) => ({ file: insideRoot(place, entry.file), replacements: entry.replacements ?? [] }));
}

export function frontendDeclarations() {
  if (!existsSync(PATCH_DIR)) return [];
  const held = [];
  for (const name of readdirSync(PATCH_DIR).filter((entry) => entry.endsWith(PATCH_SUFFIX)).sort()) {
    const face = readJsonText(readFileSync(join(PATCH_DIR, name), 'utf8'), `[frontend-product] patches/${name}`);
    const place = landedPlace(name, face?.landed, absorbedProjects());
    if (place.tree === null) continue;
    const root = `${place.tree}/${place.root}`;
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
    held.push({ name, landed: place.landed, tree: place.tree, root: place.root, face, files, creates });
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
    const landed = declared.files.map((entry) => {
      const at = inside(root, entry.file);
      if (!existsSync(at)) {
        throw new Error(`[frontend-product] patches/${declared.name} lands ${entry.file} and ${at} stands nowhere in ${root}`);
      }
      const carried = patchSource(
        readFileSync(at, 'utf8').replace(/\r\n/g, '\n'),
        { landed: declared.landed, replacements: entry.replacements },
        declared.name,
      );
      if (carried.lost.length !== 0) {
        const missed = carried.lost.map((one) => `${JSON.stringify(one.find)} stands ${one.count} times`);
        throw new Error(
          `[frontend-product] patches/${declared.name} lands part of ${entry.file} and ${missed.join(', ')}, and a declaration lands ` +
            'whole or not at all',
        );
      }
      return { at, text: carried.text };
    });
    checkAnchors(declared);
    kept.push(declared.name);
    for (const carried of landed) writeFileSync(carried.at, carried.text, 'utf8');
    for (const carried of declared.creates) {
      const at = inside(root, carried.file);
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, carried.body, 'utf8');
    }
    console.log(
      `[frontend-product] patches/${declared.name}: ${landed.length} file(s) rewritten and ${declared.creates.length} created in ${root}`,
    );
  }
  return { root, names: kept };
}

function anchorsOf(declared) {
  return declared.files.flatMap((entry) => entry.replacements);
}

function checkAnchors(declared) {
  const held = declared.files.flatMap((entry) => entry.replacements);
  if (held.length !== 0) return patchSource('', { landed: declared.landed, replacements: held }, declared.name);
  const written = new Set();
  for (const carried of declared.creates) {
    for (const one of carried.body.matchAll(/\blang\s*=\s*"(?<locale>[A-Za-z0-9-]+)"/gu)) written.add(one.groups.locale);
  }
  const stray = [...written].filter((locale) => locale === declared.root);
  if (stray.length !== 0) {
    throw new Error(
      `[frontend-product] patches/${declared.name} writes \`lang="${stray[0]}"\` into a root it lands as ${JSON.stringify(declared.root)}, ` +
        'and the word a document is written in is the locale the payload states rather than a name of the place it lands in',
    );
  }
  return { text: '', stated: 0, lost: [] };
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
