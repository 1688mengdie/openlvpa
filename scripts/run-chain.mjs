#!/usr/bin/env node
import { clearBridgedTrust, layToolchain, speakRun } from './target-dir.mjs';
import { absorbedProjects, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

const EXPAND = 'expand';

export async function runChain(entranceName, extra = [], host = process.env) {
  try {
    const environment = await layToolchain({ ...host });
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
  } finally {
    clearBridgedTrust();
  }
}

await runChain(process.argv[2], process.argv.slice(3));