#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { productRoot, segmentsOf } from './absorbed-sources.mjs';
import { payloadDeclaration, payloadProject } from './miniapp-entry.mjs';
import { REPOSITORY_ROOT } from './target-dir.mjs';

const RUNTIME = join(REPOSITORY_ROOT, 'crates', 'seams', 'openalgo-backend', 'runtime.py');

const ADDRESS = /(http:\/\/[^\s]+)/u;

const backends = new Map();

/** The directory the server of the product stands in: the one its own `app.py` was laid at below the payload. */
function servedAt(project) {
  const stated = segmentsOf(project?.sync?.backend?.served).join('/');
  const root = join(productRoot(), 'openalgo-payload', 'app');
  return stated === '' ? root : join(root, stated);
}

function named(said, resolve, reject) {
  let heard = '';
  said.stdout.setEncoding('utf8');
  said.stdout.on('data', (chunk) => {
    heard += chunk;
    const found = ADDRESS.exec(heard);
    if (found !== null) resolve(found[1]);
  });
  said.stderr.setEncoding('utf8');
  said.stderr.on('data', (chunk) => process.stderr.write(chunk));
  said.on('exit', (code) => reject(new Error(`[openalgo-backend] the server the page calls leaves with ${code ?? 'no code'}, and every call of the page would come back refused`)));
}

/** The payload the server runs on: the product's own, closed by the `requirements.txt` its build read once. */
function payloadAt(project) {
  const stated = project?.sync?.backend?.requirements;
  if (typeof stated !== 'string' || stated === '') {
    throw new Error(`[openalgo-backend] ${project?.id} states no \`sync.backend.requirements\`, and the server this product carries runs on the closure it reads`);
  }
  return join(productRoot(), 'openalgo-payload');
}

/**
 * The address the page calls the server at: the server stands started once for the product on the interpreter this product
 * carries, and every page of it reads the same origin.
 */
export function backendOrigin(projects, runtime) {
  const project = payloadProject(projects, payloadDeclaration());
  const held = backends.get(project.id);
  if (held !== undefined) return held;
  const origin = new Promise((resolve, reject) => {
    const said = spawn(runtime, [RUNTIME, payloadAt(project), servedAt(project)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    said.on('error', reject);
    named(said, resolve, reject);
  });
  backends.set(project.id, origin);
  return origin;
}
