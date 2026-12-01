use super::{Carry, CrateSpec};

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
