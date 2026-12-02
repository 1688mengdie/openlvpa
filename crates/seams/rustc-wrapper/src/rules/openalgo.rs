use super::{
    Carry, CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamBody, SeamDependency, SeamHost,
    SeamSeed,
};

const SEAM: &str = "crates/seams/openalgo-backend/src/lib.rs";

/// The crate's own declaration, which is where the module that carries this
/// backend is written in beside it.
const CRATE_ROOT: &str = "//! OpenAlgo Desktop: a single-user desktop port of OpenAlgo web.";

const CARRIED_ROOT: &str = "//! OpenAlgo Desktop: a single-user desktop port of OpenAlgo web.\n//!\n//! The window a trader looks at, the run loop behind it and the exit path out\n//! of it are the shell's. `openalgo_backend` stands in the place of them: the\n//! page that window shows, the answer to its close and to the process\n//! leaving.";

/// Where the application is built, which is what the shell runs.
const BUILD: &str = "let app = match app {";

const CARRIED_BUILD: &str = "openalgo_backend::setup(&mut app);\n\n    let app = match app {";

const EVENT_HANDLER: &str = "fn on_run_event(handle: &tauri::AppHandle, event: RunEvent)";

const SHELL_HANDS_OVER: &str = "fn on_run_event(handle: &tauri::AppHandle, event: RunEvent) {\n    openalgo_backend::lifecycle::window_event(handle, event);";

const LOOP: &str = "app.run(on_run_event);";

const SHELL_RUN: &str = "drop(app);\n    tracing::info!(\"The shell runs the application OpenAlgo Desktop is set up in\");";

/// Where this crate starts building a window of its own.
const OPENING: &str = "    let _window = builder\n        .on_navigation(";

/// The window a trader looks at is the shell's, so this statement keeps the
/// page it was handed and the window's policy callbacks there, and returns
/// before the builder this crate would have opened.
const IN_THE_SHELL: &str = "    let _ = microphone_permission;\n    #[cfg(target_os = \"linux\")]\n    let _ = enable_voice_webview;\n    return Ok(());\n    let _window = builder\n        .on_navigation(";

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

/// What the covered crate declares at its root, carried into the mirror by
/// the pass: the module that stands there beside its own items, and the
/// set-up of this backend where the application is built.
pub static CARRIES: &[Carry] = &[
    Carry {
        id: "openalgo.backend.stands_beside_the_crate_root",
        file: "lib.rs",
        from: CRATE_ROOT,
        to: CARRIED_ROOT,
    },
    Carry {
        id: "openalgo.backend.is_set_up_by_the_shell",
        file: "lib.rs",
        from: BUILD,
        to: CARRIED_BUILD,
    },
];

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
            locate: Locate::Verified(super::passage::Narrowing {
                from: OPENING,
                to: IN_THE_SHELL,
                seam: "openalgo_backend",
            }),
        },
        Rule {
            id: "openalgo.loop.belongs_to_the_shell",
            file: "lib.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: LOOP,
                to: SHELL_RUN,
                seam: "openalgo_backend",
            }),
        },
        Rule {
            id: "openalgo.window_events.reach_the_backend",
            file: "lib.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: EVENT_HANDLER,
                to: SHELL_HANDS_OVER,
                seam: "openalgo_backend",
            }),
        },
    ],
    carries: CARRIES,
};
