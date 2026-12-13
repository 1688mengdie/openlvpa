import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { standRun } from './target-dir.mjs';

/** The card a bundled page states its one script in, and the two keys of it that page is read by. */
export const MANIFEST = 'source_manifest.json';

export const ENTRY = 'uiEntry';

export const MODE = 'buildMode';

const BUNDLED = 'bundledEsm';

const OUTPUT = 'ui.bundle.js';

const PAGE = 'index.html';

/** The entry the page states: the one module script it runs, at the one directory the build wrote it to. */
function entryOf(product) {
  const at = join(product, PAGE);
  const found = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["']([^"']+)["']/iu.exec(readFileSync(at, 'utf8'));
  if (found === null) throw new Error(`${at} states no module script, and the app this seed carries runs the one it built`);
  return join(product, ...found[1].split('/').filter((part) => part !== ''));
}

/**
 * The one script the page of a frontend tree runs, built out of the entry that page states: the bundler the product already
 * carries resolves every file the entry reaches and writes them as one module, so the page addresses nothing of its own.
 */
export function bundleFrontend(frontend, product, environment) {
  const entry = entryOf(product);
  const at = join(product, OUTPUT);
  standRun('pnpm', ['exec', 'esbuild', entry, '--bundle', '--format=esm', '--platform=browser', '--target=es2022', `--outfile=${at}`], {
    cwd: frontend,
    environment,
  });
  writeFileSync(join(product, MANIFEST), `${JSON.stringify({ [ENTRY]: OUTPUT, [MODE]: BUNDLED }, null, 2)}\n`, 'utf8');
  return at;
}
