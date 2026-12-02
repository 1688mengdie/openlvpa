use super::{
    CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamBody, SeamDependency, SeamHost, SeamSeed,
};

const SEAM: &str = "crates/seams/openalgo-backend/src/lib.rs";

pub static SEAM_DEPENDENCIES: &[SeamDependency] = &[SeamDependency {
    name: "lvpa-openalgo-backend",
    package: "lvpa-openalgo-backend",
    version: None,
    path: "crates/seams/openalgo-backend",
    declared: "",
    features: &[],
    stands_down: false,
    landing: Landing::HostManifest,
    managed: Managed::Consolidated,
}];

pub static SEAMS: &[Seam] = &[Seam {
    module: "openalgo_backend",
    host: SeamHost::checked(SEAM),
    body: SeamBody::checked(SEAM),
    seed: SeamSeed::Module,
    seeds: &[SEAM],
    dependencies: SEAM_DEPENDENCIES,
}];

pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src-tauri/src",
    source_tree: "openalgo-desktop",
    package: "openalgo-desktop",
    crate_name: "openalgo_desktop_lib",
    package_module: None,
    root: None,
    dependencies: SEAM_DEPENDENCIES,
    seams: SEAMS,
    rules: &[
        Rule {
            id: "openalgo.backend.owns_the_lifecycle",
            file: "lib.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: "tauri::async_runtime::block_on(commands::stop_app(handle));",
                to: "openalgo_backend::own_the_lifecycle(handle, |handle| {\n        tauri::async_runtime::block_on(commands::stop_app(handle));\n        true\n    });",
                seam: "openalgo_backend",
                assembled: None,
                row: None,
            }),
        },
    ],
    carries: &[],
};
