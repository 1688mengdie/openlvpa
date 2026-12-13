import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The card a bundled page states its one script in, and the two keys of it that page is read by. */
export const MANIFEST = 'source_manifest.json';

export const ENTRY = 'uiEntry';

export const MODE = 'buildMode';

const BUNDLED = 'bundledEsm';

const OUTPUT = 'ui.bundle.js';

const PAGE = 'index.html';

const PAGE_SCRIPT = /<script\b[^>]*\btype\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["']([^"']+)["']/iu;

/**
 * The one script the page of a frontend tree runs, built out of the entry that page states: the bundler that tree already
 * builds by resolves every file the entry reaches and writes them as one module, so the page addresses nothing of its own.
 */
export async function bundleFrontend(frontend, artifact) {
  const page = readFileSync(join(artifact, PAGE), 'utf8');
  const stated = PAGE_SCRIPT.exec(page);
  if (stated === null) throw new Error(`${join(artifact, PAGE)} states no module script, and the app this seed carries runs the one it built`);
  const { build } = await import(pathToFileURL(join(frontend, 'node_modules', 'esbuild', 'lib', 'main.js')).href);
  const at = join(artifact, OUTPUT);
  await build({
    entryPoints: [join(artifact, ...stated[1].split('/').filter((part) => part !== ''))],
    outfile: at,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
  });
  writeFileSync(join(artifact, MANIFEST), `${JSON.stringify({ [ENTRY]: OUTPUT, [MODE]: BUNDLED }, null, 2)}\n`, 'utf8');
  return at;
}
