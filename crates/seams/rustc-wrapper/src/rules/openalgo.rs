use super::{
    CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamBody, SeamDependency, SeamHost, SeamSeed,
};

const SEAM: &str = "crates/seams/openalgo-backend/src/lib.rs";

const PAGE: &str = "    let url = main_window_url(&ctx, server.is_some());\n    open_main_window(app, &ctx, url)?;";

const IN_THE_SHELL: &str = "    open_main_window(app, &ctx)?;";

const OWN_RUN: &str = "    app.run(on_run_event);";

const SHELL_RUN: &str = "    drop(app);";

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
            id: "openalgo.main_window.stands_in_the_shell",
            file: "lib.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: PAGE,
                to: IN_THE_SHELL,
                seam: "openalgo_backend",
                assembled: None,
                row: None,
            }),
        },
        Rule {
            id: "openalgo.loop.belongs_to_the_shell",
            file: "lib.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: OWN_RUN,
                to: SHELL_RUN,
                seam: "openalgo_backend",
                assembled: None,
                row: None,
            }),
        },
    ],
    carries: &[],
};
