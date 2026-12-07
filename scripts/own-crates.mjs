export const OWN_CRATES = [
  'crates/seams/codebuddy-adapter',
  'crates/seams/qoder-adapter',
  'crates/seams/rustc-wrapper',
];

export const SEAM_CRATES = OWN_CRATES.filter((crate) => crate.startsWith('crates/seams/'));

export const OWN_DEPENDENCIES = new Map([
  ['crates/seams/codebuddy-adapter', [
    ['serde_json', '"1"'],
  ]],
  ['crates/seams/qoder-adapter', [
    ['anyhow', '"1"'],
    ['serde_json', '"1"'],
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
