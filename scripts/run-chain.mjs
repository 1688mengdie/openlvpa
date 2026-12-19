#!/usr/bin/env node
import { clearBridgedTrust, layToolchain, speakRun } from './target-dir.mjs';
import { absorbedProjects, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

export async function runChain(entranceName, extra = [], host = process.env) {
  try {
    const environment = await layToolchain({ ...host });
    const spoken = { cwd: productRoot(), environment, stdio: 'inherit', windowsHide: true };
    await compose(absorbedProjects(), environment);
    await speakRun('pnpm', ['run', entranceName, ...extra], spoken);
  } finally {
    clearBridgedTrust();
  }
}

await runChain(process.argv[2], process.argv.slice(3));
