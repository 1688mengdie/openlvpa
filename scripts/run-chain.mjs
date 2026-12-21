#!/usr/bin/env node
import { layToolchain, speakRun } from './target-dir.mjs';
import { absorbedProjects, productRoot, workPath } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

const EXPAND = 'expand';

export async function runChain(entranceName, extra = [], host = process.env) {
  const environment = await layToolchain({ ...host });
  for (const key of [
    'SSL_CERT_FILE',
    'SSL_CERT_DIR',
    'NODE_EXTRA_CA_CERTS',
    'CURL_CA_BUNDLE',
    'REQUESTS_CA_BUNDLE',
    'UV_TLS_CA_STORE',
    'npm_config_cafile',
  ])
    delete environment[key];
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
