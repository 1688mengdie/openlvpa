#!/usr/bin/env node
import { layToolchain, speakRun } from './target-dir.mjs';
import { absorbedProjects, productRoot, workPath } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

const EXPAND = 'expand';

export async function runChain(entranceName, extra = [], host = process.env) {
  const environment = await layToolchain({ ...host });
  environment.OPENBITFUN_DOWNLOAD_DIR ??= workPath('downloads');
  if (entranceName === EXPAND) {
    await compose(absorbedProjects(), environment);
    return;
  }
  await speakRun('pnpm', ['run', entranceName, ...extra], {
    cwd: productRoot(),
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
}

await runChain(process.argv[2], process.argv.slice(3));
