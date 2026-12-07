use super::{CrateSpec, Locate, Rule};

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: "src/crates/adapters/webdriver",
    source_dir: "src/crates/adapters/webdriver/src",
    source_tree: "openbitfun",
    package: "openbitfun-webdriver",
    crate_name: "openbitfun_webdriver",
    package_module: None,
    read_edges: &[],
    dependencies: &[],
    seams: &[],
    rules: &[Rule {
        id: "webdriver.capture.prints_the_rate_through_the_core_bool",
        file: "platform/capture.rs",
        hold_back_in: None,
        locate: Locate::Verified(super::passage::Narrowing {
            from: "    use windows_core::BOOL;\n",
            to: "    use windows::core::BOOL;\n",
            seam: "",
        }),
    }],
};
