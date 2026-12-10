export const OWN_CRATES = [
  'crates/seams/codebuddy-adapter',
  'crates/seams/qoder-adapter',
  'crates/seams/rustc-wrapper',
];

export const SEAM_CRATES = OWN_CRATES.filter((crate) => crate.startsWith('crates/seams/'));

export const SEAM_HOST = 'third_party/agent-sdk';

export const SEED_ROOT = SEAM_HOST.split('/')[0];
export const SEAM_HOST_PACKAGE = 'src/crates/providers';
