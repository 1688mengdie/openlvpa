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

const MAIN_WINDOW: &str = "/// The main window. It loads pages on this computer only from the live\n/// server port (security review S-08): the grant for a port the server has\n/// left cannot be taken back, so no page on it may load here.\nfn open_main_window(app: &tauri::App, ctx: &Arc<AppState>, url: WebviewUrl) -> tauri::Result<()> {\n    let live = Arc::downgrade(ctx);\n    let listening = Arc::downgrade(ctx);\n    let builder = WebviewWindowBuilder::new(app, \"main\", url);\n    // CI's Windows native E2E build only (src/e2e.rs).\n    #[cfg(all(windows, feature = \"e2e-debug-port\"))]\n    let builder = match e2e::debug_port() {\n        Some(port) => builder.additional_browser_args(&e2e::browser_args(port)),\n        None => builder,\n    };\n    let _window = builder\n        .on_navigation(move |to| {\n            let port = live.upgrade().map(|c| c.live_port());\n            let ok =\n                port.is_some_and(|p| commands::main_window_may_load(to, p, cfg!(debug_assertions)));\n            if !ok {\n                tracing::warn!(\n                    \"Kept the OpenAlgo window from loading a page on another local port\"\n                );\n            }\n            ok\n        })\n        .on_permission_request(move |_, kind| microphone_permission(&listening, kind))\n        .title(\"OpenAlgo Desktop\")\n        .inner_size(1400.0, 900.0)\n        .min_inner_size(1024.0, 768.0)\n        .center()\n        .build()?;\n    #[cfg(target_os = \"linux\")]\n    enable_voice_webview(&_window);\n    Ok(())\n}\n\n";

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
                from: MAIN_WINDOW,
                to: "",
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
