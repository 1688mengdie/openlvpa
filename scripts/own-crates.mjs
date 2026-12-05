export const OWN_CRATES = [
  'crates/seams/codebuddy-adapter',
  'crates/seams/openalgo-backend',
  'crates/seams/qoder-adapter',
  'crates/seams/relay-service-owner',
  'crates/seams/rustc-wrapper',
  'crates/wiring/shape',
];

export const SEAM_CRATES = OWN_CRATES.filter((crate) => crate.startsWith('crates/seams/'));

export const OWN_DEPENDENCIES = new Map([]);