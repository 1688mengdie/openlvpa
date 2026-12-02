//! OpenAlgo Desktop: a single-user desktop port of OpenAlgo web.
//!
//! The Rust process owns everything: one HTTP server (UI, session routes,
//! broker callbacks, `/api/v1`, Socket.IO), the services, the event bus and
//! the databases. The Tauri window is a browser pointed at that server.

// Code health (CLAUDE.md): no unwrap, expect, todo or print macros in
// production code. Tests may use them. CI runs clippy with -D warnings, so
// these warnings fail the build.
#![cfg_attr(
    not(test),
    warn(
        clippy::unwrap_used,
        clippy::expect_used,
        clippy::dbg_macro,
        clippy::print_stdout,
        clippy::print_stderr,
        clippy::todo,
        clippy::unimplemented
    )
)]

pub mod agent;
pub mod analytics;
pub mod brokers;
pub mod cache;
pub mod chartink;
pub mod clock;
pub mod commands;
pub mod config;
pub mod db;
// CI's native E2E test build only; see src/e2e.rs. Its features do not
// build outside a debug build unless build.rs saw OPENALGO_E2E_BUILD=1.
#[cfg(all(
    any(feature = "e2e-debug-port", feature = "e2e-broker"),
    not(any(e2e_build_allowed, debug_assertions))
))]
compile_error!(
    "The e2e-debug-port and e2e-broker features (a WebView2 debugging port, a scripted broker) \
     are only for CI's native E2E test build: build it with OPENALGO_E2E_BUILD=1, never for a \
     release."
);
#[cfg(any(all(windows, feature = "e2e-debug-port"), feature = "e2e-broker"))]
mod e2e;
pub mod error;
pub mod events;
pub mod feed;
pub mod flow;
pub mod historify;
pub mod mcp;
pub mod messaging;
pub mod risk;
pub mod sandbox;
pub mod scalping;
pub mod security;
pub mod server;
pub mod services;
pub mod session;
pub mod state;
pub mod strategy;
pub mod trading;
pub mod updater;
pub mod websocket;

use super::commands::ShellState;
use super::state::AppState;
use std::sync::Arc;
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

/// The fixed log filter (no environment read): info in release, debug in
/// development. The socket libraries are pinned at info whatever the
/// catch-all says: tungstenite traces the whole handshake request, path and
/// query included, and some brokers (mStock, Kite) carry their API key and
/// session token on the socket address.
pub(crate) fn log_filter(development: bool) -> &'static str {
    if development {
        "openalgo_desktop_lib=debug,openalgo_desktop=debug,tauri=info,tungstenite=info,tokio_tungstenite=info,warn"
    } else {
        "openalgo_desktop_lib=info,openalgo_desktop=info,tauri=warn,tungstenite=info,tokio_tungstenite=info,warn"
    }
}

/// The data folder was not opened: show the start-up page with the reason
/// (the `startup_status` command reads it) and start nothing else.
fn show_data_refusal(
    app: &mut tauri::App,
    refusal: db::upgrade::Refusal,
) -> std::result::Result<(), Box<dyn std::error::Error>> {
    tracing::error!(
        "OpenAlgo did not open its data folder: {}",
        refusal.detail()
    );
    app.manage(commands::DataRefusal(refusal.message()));
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("OpenAlgo Desktop")
        .inner_size(900.0, 640.0)
        .min_inner_size(640.0, 480.0)
        .center()
        .build()?;
    Ok(())
}

/// Open the data folder for this version (REL-02, `db::upgrade`): one
/// running copy per folder; a folder from a newer version is refused; an
/// older one is backed up before its migrations and put back if they fail.
/// `None` when it was refused: the start-up page then shows why and nothing
/// else starts. The folder lock is held for the life of the app.
fn open_data_folder(
    app: &mut tauri::App,
) -> std::result::Result<Option<Arc<AppState>>, Box<dyn std::error::Error>> {
    let data_dir = app.path().app_data_dir()?;
    let lock = match db::upgrade::DataFolderLock::acquire(&data_dir) {
        Ok(lock) => lock,
        Err(refusal) => {
            show_data_refusal(app, refusal)?;
            return Ok(None);
        }
    };
    // `AppState::open` spawns its subscribers, so it runs on the runtime.
    let opened = tauri::async_runtime::block_on(async {
        AppState::open_upgrading(&data_dir, open_options(), env!("CARGO_PKG_VERSION"))
    });
    match opened {
        Ok(ctx) => {
            app.manage(commands::DataFolderHold(lock));
            Ok(Some(ctx))
        }
        Err(db::upgrade::OpenError::Refused(r)) => {
            show_data_refusal(app, r)?;
            Ok(None)
        }
        Err(db::upgrade::OpenError::Open(e)) => Err(e.into()),
    }
}

/// The stores and brokers the app opens with: the installed app's.
fn open_options() -> state::OpenOptions {
    with_test_brokers(state::OpenOptions::production())
}

/// `options` as they are, except in CI's native E2E test build, which puts
/// its scripted broker in the Dhan (Sandbox) slot (src/e2e.rs).
fn with_test_brokers(options: state::OpenOptions) -> state::OpenOptions {
    #[cfg(feature = "e2e-broker")]
    let options = e2e::with_scripted_broker(options);
    options
}

fn init_logging() {
    let _ = tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::new(log_filter(cfg!(
            debug_assertions
        ))))
        .with(tracing_subscriber::fmt::layer())
        .with(services::error_log::CaptureLayer)
        .try_init();
}

/// Build the backend on the shell's application and hand it back.
///
/// A Tauri application runs once per process, and in this product that run
/// is the shell's: it owns the tray, the close hand-shake and the exit path.
/// Here the application is built and set up; a `run` of its own would be a
/// second lifecycle beside the shells, which is what the seam takes away.
pub fn run() {
    init_logging();
    tracing::info!("Starting OpenAlgo Desktop {}", env!("CARGO_PKG_VERSION"));

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        // Rust-side native dialogs only (account reset); no JS permission.
        .plugin(tauri_plugin_dialog::init())
        // In-app updates, driven from Rust only (`updater`): no page is
        // granted the plugin's own commands.
        .plugin(updater::plugin())
        .setup(setup)
        .invoke_handler(commands::handler())
        .build(tauri::generate_context!());

    let app = match app {
        Ok(a) => a,
        Err(e) => {
            tracing::error!("OpenAlgo Desktop could not start: {}", e);
            return;
        }
    };

    drop(app);
