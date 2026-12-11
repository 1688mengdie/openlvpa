/** The crate every crate of the product is built with: the module this repository's crates read the face of a provider through. */
export const EDGE_CRATE = 'crates/seams/edge';

/** Every crate of this repository the sources of a build of the product read: the module every crate of it is built with, and
 *  the wrapper every build of it runs. A crate here stands below the same relative path in the product. */
export const CARRIED_CRATES = Object.freeze({
  lvpa_edge: EDGE_CRATE,
  lvpa_rustc_wrapper: 'crates/seams/rustc-wrapper',
});

/** Every crate a crate of the product names the face of: the module of the transport, and the two adapters of a provider. */
export const PROVIDER_CRATES = Object.freeze([EDGE_CRATE, 'crates/seams/codebuddy-adapter', 'crates/seams/qoder-adapter']);
