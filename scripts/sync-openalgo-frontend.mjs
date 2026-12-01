#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { fail, payloadDeclaration, resolutionEnvironment, resolveLanding, syncOpenAlgoFrontend as land } from './miniapp-entry.mjs';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const report = land();
  for (const line of report) {
    process.stdout.write(
      `[sync-openalgo-frontend] landed ${line.id} at ${line.target}: ${line.files} file(s), ` +
        `${line.patched.length} patched file(s)${line.rebuilt ? ', compiled.html to be rebuilt by the host' : ''}\n`,
    );
  }
}

export { fail, payloadDeclaration, resolutionEnvironment, resolveLanding, land as syncOpenAlgoFrontend };