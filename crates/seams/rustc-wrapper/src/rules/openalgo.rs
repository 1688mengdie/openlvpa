use super::{CrateSpec, Landing, Managed, SeamDependency};

pub static SEAM_DEPENDENCIES: &[SeamDependency] = &[];

pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src-tauri/src",
    source_tree: "openalgo-desktop",
    package: "openalgo-desktop",
    crate_name: "openalgo_desktop_lib",
    package_module: None,
    root: None,
    dependencies: SEAM_DEPENDENCIES,
    seams: &[],
    rules: &[],
};
