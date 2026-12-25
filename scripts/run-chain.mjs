#!/usr/bin/env node
import { existsSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { layDeclaredPackageManager, layToolchain, speakRun } from './target-dir.mjs';
import { absorbedProjects, productRoot } from './absorbed-sources.mjs';
import { compose } from './sync-upstream.mjs';

const EXPAND = 'expand';

function hasIscc(environment) {
  const candidates = [
    environment.ISCC_PATH,
    environment['ProgramFiles(x86)'] && join(environment['ProgramFiles(x86)'], 'Inno Setup 6', 'ISCC.exe'),
    environment.ProgramFiles && join(environment.ProgramFiles, 'Inno Setup 6', 'ISCC.exe'),
    environment.LOCALAPPDATA && join(environment.LOCALAPPDATA, 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  ].filter(Boolean);
  for (const directory of (environment.PATH ?? environment.Path ?? '').split(delimiter)) {
    if (directory !== '') candidates.push(join(directory, 'ISCC.exe'));
  }
  return candidates.some((at) => existsSync(at));
}

export async function runChain(entranceName, extra = [], host = process.env) {
  const cleanHost = { ...host };
  delete cleanHost.SSL_CERT_FILE;
  const environment = await layToolchain(cleanHost);
  rmSync(join(cleanHost.APPDATA, 'openbitfun', 'data', 'miniapps', 'openalgo'), { recursive: true, force: true, maxRetries: 3 });
  if (entranceName === EXPAND) {
    await compose(absorbedProjects(), environment);
    return;
  }
  await layDeclaredPackageManager(environment);
  environment.OPENBITFUN_DOWNLOAD_DIR ??= join(homedir(), '.openlvpa', 'downloads');
  if (entranceName === 'desktop:build' && !hasIscc(environment)) {
    await speakRun('winget', [
      'install', '--id', 'JRSoftware.InnoSetup', '-e', '--silent',
      '--accept-package-agreements', '--accept-source-agreements',
    ], { environment, stdio: 'inherit', windowsHide: true });
  }
  await speakRun('pnpm', ['run', entranceName, ...extra], {
    cwd: productRoot(),
    environment,
    stdio: 'inherit',
    windowsHide: true,
  });
}

await runChain(process.argv[2], process.argv.slice(3));
