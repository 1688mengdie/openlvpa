use std::path::PathBuf;

use super::CrateSpec;

/// The module every unit a pass holds lands in: this repository's own crate inside the tree's crate, stated by the crate
/// root and the name under it, so an import under the host's crate reads it at the one place it stands.
pub struct Harness {
    pub path: &'static str,
    pub landed: &'static str,
    pub manifest: &'static str,
}

const SEAMS: Harness = Harness {
    path: "crates/wiring/harness",
    landed: "lvpa_landed",
    manifest: "lvpa",
};

impl Harness {
    /// The crate the pass stands: the manifest its card states, and the module its body lands in.
    pub fn crate_of(spec: &CrateSpec) -> PathBuf {
        crate::sources::repository_root().join(spec.harness.path)
    }

    pub fn module_of(spec: &CrateSpec) -> PathBuf {
        Self::crate_of(spec).join("src").join("lib.rs")
    }

    /// The body a unit lands as: the module of this crate, named by the unit it carries.
    pub fn body_of(spec: &CrateSpec) -> String {
        format!("pub use {}::*;\n", Self::landed_name(spec))
    }

    fn landed_name(spec: &CrateSpec) -> &'static str {
        spec.harness.landed
    }
}
