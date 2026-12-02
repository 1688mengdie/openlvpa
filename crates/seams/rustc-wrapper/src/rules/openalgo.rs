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
const OWN_WINDOW: &str = "fn open_main_window(app: &tauri::App, ctx: &Arc<AppState>, url: WebviewUrl) -> tauri::Result<()> {\n    let live = Arc::downgrade(ctx);\n    let listening = Arc::downgrade(ctx);\n    let builder = WebviewWindowBuilder::new(app, \"main\", url);\n    // CI's Windows native E2E build only (src/e2e.rs).\n    #[cfg(all(windows, feature = \"e2e-debug-port\"))]\n    let builder = match e2e::debug_port() {\n        Some(port) => builder.additional_browser_args(&e2e::browser_args(port)),\n        None => builder,\n    };\n    let _window = builder\n        .on_navigation(move |to| {\n            let port = live.upgrade().map(|c| c.live_port());\n            let ok =\n                port.is_some_and(|p| commands::main_window_may_load(to, p, cfg!(debug_assertions)));\n            if !ok {\n                tracing::warn!(\n                    \"Kept the OpenAlgo window from loading a page on another local port\"\n                );\n            }\n            ok\n        })\n        .on_permission_request(move |_, kind| microphone_permission(&listening, kind))\n        .title(\"OpenAlgo Desktop\")\n        .inner_size(1400.0, 900.0)\n        .min_inner_size(1024.0, 768.0)\n        .center()\n        .build()?;\n    #[cfg(target_os = \"linux\")]\n    enable_voice_webview(&_window);\n    Ok(())\n}";

const SHELL_WINDOW: &str = "fn open_main_window(app: &tauri::App, ctx: &Arc<AppState>) -> tauri::Result<()> {\n    let live = Arc::downgrade(ctx);\n    let listening = Arc::downgrade(ctx);\n    let url = main_window_url(ctx, ctx.live_port().is_some());\n    let builder = WebviewWindowBuilder::new(app, \"main\", url);\n    // CI's Windows native E2E build only (src/e2e.rs).\n    #[cfg(all(windows, feature = \"e2e-debug-port\"))]\n    let builder = match e2e::debug_port() {\n        Some(port) => builder.additional_browser_args(&e2e::browser_args(port)),\n        None => builder,\n    };\n    let _window = builder\n        .on_navigation(move |to| {\n            let port = live.upgrade().map(|c| c.live_port());\n            let ok =\n                port.is_some_and(|p| commands::main_window_may_load(to, p, cfg!(debug_assertions)));\n            if !ok {\n                tracing::warn!(\n                    \"Kept the OpenAlgo window from loading a page on another local port\"\n                );\n            }\n            ok\n        })\n        .on_permission_request(move |_, kind| microphone_permission(&listening, kind))\n        .build()?;\n    #[cfg(target_os = \"linux\")]\n    enable_voice_webview(&_window);\n    Ok(())\n}";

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
