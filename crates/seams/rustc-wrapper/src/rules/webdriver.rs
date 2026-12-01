use super::{Carry, CrateSpec};

/// The window this crate captures and prints through is compiled at the series the host resolves,
/// and the callback the tree declares states the boolean its completion reports through: the crate
/// the tree names keeps that type below a module a callback cannot reach, and it is named as the
/// crate the series ships it at.
pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src/crates/adapters/webdriver/src",
    source_tree: "openbitfun",
    package: "openbitfun-webdriver",
    crate_name: "openbitfun_webdriver",
    package_module: None,
    root: None,
    dependencies: &[],
    seams: &[],
    rules: &[],
    carries: &[Carry {
        id: "capture_prints_through_the_crate_bool",
        file: "platform/capture.rs",
        from: "    use windows_core::BOOL;\n",
        to: "    use windows::core::BOOL;\n",
    }],
};
