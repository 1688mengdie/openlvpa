use super::{CrateSpec, Landing, Managed, Seam, SeamBody, SeamDependency, SeamHost, SeamSeed};

const SEAM: &str = "crates/seams/codebuddy-adapter/src/lib.rs";

pub static SEAM_DEPENDENCIES: &[SeamDependency] = &[SeamDependency {
    name: "lvpa-codebuddy-adapter",
    package: "lvpa-codebuddy-adapter",
    version: None,
    path: "crates/seams/codebuddy-adapter",
    declared: "",
    features: &[],
    stands_down: false,
    landing: Landing::HostManifest,
    managed: Managed::Consolidated,
}];

pub static SEAMS: &[Seam] = &[Seam {
    module: "codebuddy_adapter",
    host: SeamHost::of(SEAM),
    body: SeamBody::of(SEAM),
    seed: SeamSeed::Module,
    seeds: &[SEAM],
    dependencies: SEAM_DEPENDENCIES,
}];

pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src/crates/adapters/ai-adapters/src",
    source_tree: "openbitfun",
    package: "openbitfun-ai-adapters",
    crate_name: "openbitfun_ai_adapters",
    package_module: None,
    root: None,
    dependencies: SEAM_DEPENDENCIES,
    seams: SEAMS,
    rules: &[],
};
