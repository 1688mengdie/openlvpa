//! What this backend owes the window the shell opened for it: the page, its
//! grant, and the microphone the page asks for.
//!
//! Upstream the crate built that window itself — the builder, the title, the
//! size, the frame — and that is the shell's now, with the close hand-shake
//! the shell puts on it. What stands below is the rest: the page a trader
//! sees is this backend's server, the grant follows the port that server is
//! live at, and a page asking for the microphone is answered from this
//! backend's own voice setting.

use super::agent;
use super::commands;
use super::state::AppState;
use std::sync::Arc;
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{AppHandle, Manager, WebviewUrl};

/// What the shell's main window shows: the server's page, or the start-up
/// page explaining why the server is not running.
pub fn main_window_url(ctx: &AppState, server_running: bool) -> WebviewUrl {
    if !server_running {
        // Start-up page explaining why the server is not running.
        WebviewUrl::App("index.html".into())
    } else if cfg!(debug_assertions) {
        // Development: Vite (devUrl) proxies to the Rust server.
        WebviewUrl::App("index.html".into())
    } else {
        match commands::window_url(ctx) {
            Some(u) => WebviewUrl::External(u),
            None => WebviewUrl::App("index.html".into()),
        }
    }
}

/// Hand the shell's main window its permissions for `url`'s server.
///
/// The page the shell loads on this computer is this backend's own, on the
/// port the server is live at, and the grant follows that port: a window sent
/// to another local port gets nothing (security review S-08). The pages the
/// bundle serves need no grant.
pub fn allow_page(app: &AppHandle, url: &WebviewUrl, live: u16) {
    match url {
        WebviewUrl::App(_) => {}
        WebviewUrl::External(u) => {
            if commands::main_window_may_load(u, live, cfg!(debug_assertions)) {
                commands::trust_app_origin(app, live);
            }
        }
        _ => {}
    }
}

/// Ask the shell to hold the window it is about to close: this backend has
/// work running that a close would leave unwatched (ARCH-03).
pub fn hold_close(handle: &AppHandle) -> bool {
    commands::quit::hold_close(handle)
}

/// The microphone the pages in the shell's window are granted.
///
/// The window answers for its own permissions and asks here what this
/// backend's setting is: only while voice is on
/// (`agent::voice::window_may_listen`); otherwise the platform's own answer
/// stands (a prompt on Windows and macOS, a refusal on Linux), so a refusal
/// is never saved into the web view.
pub fn microphone(app: &AppHandle, kind: PermissionKind) -> PermissionResponse {
    let voice_on = app
        .try_state::<Arc<AppState>>()
        .is_some_and(|state| agent::voice::window_may_listen(&state));
    match kind {
        PermissionKind::Microphone if voice_on => PermissionResponse::Allow,
        _ => PermissionResponse::Default,
    }
}
