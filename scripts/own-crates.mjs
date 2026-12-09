export const OWN_CRATES = [
  'crates/seams/codebuddy-adapter',
  'crates/seams/qoder-adapter',
  'crates/seams/rustc-wrapper',
];

export const SEAM_CRATES = OWN_CRATES.filter((crate) => crate.startsWith('crates/seams/'));

export const SEAM_HOST = 'third_party/agent-sdk';

export const SEAM_HOST_PACKAGE = 'src/crates/providers';

const HOST_EDGES = [
  ['anyhow', '"1"'],
  ['async-trait', '"0.1"'],
  ['base64', '"0.22"'],
  ['chrono', '{ version = "0.4", default-features = false, features = ["serde", "clock", "std"] }'],
  ['hex', '"0.4"'],
  ['log', '"0.4"'],
  ['regex', '"1"'],
  ['reqwest', '{ version = "0.13", default-features = false }'],
  ['rustls', '{ version = "0.23", default-features = false }'],
  ['serde', '{ version = "1", features = ["derive"] }'],
  ['serde_json', '"1"'],
  ['sha2', '"0.10"'],
  ['tempfile', '"3"'],
  ['thiserror', '"2"'],
  ['tokio', '{ version = "1", default-features = false }'],
  ['tokio-stream', '{ version = "0.1", default-features = false }'],
  ['tokio-util', '"0.7"'],
  ['tracing', '{ version = "0.1", default-features = false, features = ["std"] }'],
  ['urlencoding', '"2.1"'],
  ['uuid', '{ version = "1", features = ["v4", "serde"] }'],
];

export function readEdges(keys) {
  const stated = new Set(HOST_EDGES.map(([key]) => key));
  return keys.map((key) => ({ key, workspace: stated.has(key), value: stated.has(key) ? null : (HOST_EDGES.find(([held]) => held === key)?.[1] ?? null) }));
}

const ADAPTER_READS = ['anyhow', 'serde', 'serde_json', 'reqwest', 'rustls', 'tokio', 'wasmi', 'getrandom'];

export const OWN_DEPENDENCIES = new Map([
  ['crates/seams/codebuddy-adapter', [
    ['serde_json', '"1"'],
  ]],
  ['crates/seams/qoder-adapter', [
    ['anyhow', '"1"'],
    ['serde_json', '"1"'],
    ['eventsource-stream', '"0.2"'],
    ['reqwest', '{ version = "0.13.4", default-features = false, features = ["json", "rustls-no-provider"] }'],
    ['rustls', '{ version = "0.23", default-features = false, features = ["ring"] }'],
    ['tokio', '{ version = "1", features = ["rt", "time"] }'],
    ['wasmi', '"0.31.2"'],
    ['getrandom', '"0.2"'],
  ]],
  ['crates/seams/rustc-wrapper', [
    ['syn', '{ version = "2", features = ["visit", "full", "parsing", "printing", "proc-macro", "derive"] }'],
    ['proc-macro2', '"1"'],
    ['quote', '"1"'],
    ['serde', '{ version = "1", features = ["derive"] }'],
    ['serde_json', '"1"'],
  ]],
]);

export function ownDependencyRows(crate) {
  const held = OWN_DEPENDENCIES.get(crate);
  if (held === undefined) {
    throw new Error(`[own-crates] ${crate} stands in no dependents table, so the edges of the crate it states stand written nowhere`);
  }
  return held.map(([key, value]) => `${key} = ${value}`);
}

export function adapterReads() {
  return ADAPTER_READS;
}
