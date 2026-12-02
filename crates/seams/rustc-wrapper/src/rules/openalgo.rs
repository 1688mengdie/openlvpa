use super::{
    CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamBody, SeamDependency, SeamHost, SeamSeed,
};

const SEAM: &str = "crates/seams/openalgo-backend/src/lib.rs";

const PAGE: &str = "    let url = main_window_url(&ctx, server.is_some());\n    open_main_window(app, &ctx, url)?;";

const IN_THE_SHELL: &str = "    open_main_window(app, &ctx)?;";

const OWN_RUN: &str = "app.run(on_run_event);";

const SHELL_RUN: &str = "drop(app);";

const SHELL_WINDOW_HEAD: &str = "fn open_main_window(app: &tauri::App, ctx: &Arc<AppState>, url: WebviewUrl) -> tauri::Result<()> {";

const WINDOW_IN_THE_SHELL: &str = "fn open_main_window(app: &tauri::App, ctx: &Arc<AppState>) -> tauri::Result<()> {";

const OWN_SIZE: &str = "        .on_permission_request(move |_, kind| microphone_permission(&listening, kind))\n        .title(\"OpenAlgo Desktop\")\n        .inner_size(1400.0, 900.0)\n        .min_inner_size(1024.0, 768.0)\n        .center()\n        .build()?;";

const SIZE_FROM_THE_SHELL: &str = "        .on_permission_request(move |_, kind| microphone_permission(&listening, kind))\n        .build()?;";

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
            locate: Locate::Kept(super::verdict::Kept {
                when: "tauri-plugin-shell",
                from: PAGE,
                to: IN_THE_SHELL,
                seam: "openalgo_backend",
            }),
        },
        Rule {
            id: "openalgo.loop.belongs_to_the_shell",
            file: "lib.rs",
            hold_back_in: None,
            locate: Locate::Kept(super::verdict::Kept {
                when: "tauri-plugin-shell",
                from: OWN_RUN,
                to: SHELL_RUN,
                seam: "openalgo_backend",
            }),
        },
        Rule {
            id: "openalgo.main_window.draws_no_frame_of_its_own",
            file: "lib.rs",
            hold_back_in: None,
            locate: Locate::Kept(super::verdict::Kept {
                when: "tauri-plugin-shell",
                from: SHELL_WINDOW_HEAD,
                to: WINDOW_IN_THE_SHELL,
                seam: "openalgo_backend",
            }),
        },
        Rule {
            id: "openalgo.main_window.keeps_the_shell_size",
            file: "lib.rs",
            hold_back_in: None,
            locate: Locate::Kept(super::verdict::Kept {
                when: "tauri-plugin-shell",
                from: OWN_SIZE,
                to: SIZE_FROM_THE_SHELL,
                seam: "openalgo_backend",
            }),
        },
    ],
    carries: &[],
};
