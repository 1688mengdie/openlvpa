/** The crate every crate of the product is built with: the module this repository's crates read the face of a provider through. */
export const EDGE_CRATE = 'crates/seams/edge';

/**
 * Every crate of this repository a build of the product reads the sources of: the module every crate of it is built with,
 * and the wrapper every build of it runs. A crate here stands below the same relative path in the product.
 */
export const CARRIED_CRATES = Object.freeze({
  lvpa_edge: EDGE_CRATE,
  lvpa_rustc_wrapper: 'crates/seams/rustc-wrapper',
});
