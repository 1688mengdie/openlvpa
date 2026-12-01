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
        id: "capture_prints_the_rate_through_the_win_rt_bool",
        file: "platform/capture.rs",
        from: "windows_core::BOOL(self.rate > 0.0)",
        to: "windows::core::BOOL::from(self.rate > 0.0)",
    }],
};
