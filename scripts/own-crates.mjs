export const OWN_CRATES = [
  'crates/seams/codebuddy-adapter',
  'crates/seams/qoder-adapter',
  'crates/seams/rustc-wrapper',
  'crates/wiring/shape',
];

export const SEAM_CRATES = OWN_CRATES.filter((crate) => crate.startsWith('crates/seams/'));

export const OWN_DEPENDENCIES = new Map([
  ['crates/seams/rustc-wrapper', [
    ['syn', '{ version = "2", features = ["visit", "full", "parsing", "printing", "proc-macro", "derive"] }'],
    ['proc-macro2', '"1"'],
    ['quote', '"1"'],
    ['serde', '{ version = "1", features = ["derive"] }'],
    ['serde_json', '"1"'],
  ]],
]);
