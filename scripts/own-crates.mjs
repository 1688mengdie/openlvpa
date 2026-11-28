export const OWN_CRATES = [
  'crates/seams/rustc-wrapper',
  'crates/seams/windows-future',
  'crates/seams/desktop-win32-thread',
  'crates/seams/openalgo-backend',
  'crates/wiring/shape',
];

export const SEAM_CRATES = OWN_CRATES.filter((crate) => crate.startsWith('crates/seams/'));

/// The dependencies one own crate reads through `workspace = true`, keyed by the crate's path and
/// carrying the series its card leaves to the workspace: the host side of `[workspace.dependencies]`
/// is written from this table, so a key an own crate resolves stands where the crates stand.
export const OWN_DEPENDENCIES = new Map([
  ['crates/seams/windows-future', [
    ['windows-core', '"0.62"'],
    ['windows-future', '"0.3"'],
  ]],
]);