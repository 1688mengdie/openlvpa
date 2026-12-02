use std::sync::Arc;
use tauri::Manager;
use url::Url;

/// What the shell sets this backend up with, in the place of the application
/// the crate used to build and run for itself.
///
/// Upstream, `run` built a `tauri::Builder`, set it up and ran it. The
/// application here is the shell's, and the crate's own set-up is still the
/// crate's: it opens the data folder, starts the server and the services and
/// opens its window on them. What stands in the place of the build is what
/// this backend owes the window the shell opened — the page it shows, on the
/// live port, and the grant that page has.
pub fn setup(app: &mut tauri::App) {
    let state = match app.try_state::<Arc<crate::state::AppState>>() {
        Some(state) => state.inner().clone(),
        None => return,
    };
    let url: Url = match crate::commands::window_url(&state) {
        Some(url) => url,
        None => return,
    };
    let live = match url.port() {
        Some(port) => port,
        None => return,
    };
    let page = crate::main_window::main_window_url(&state, true);
    crate::main_window::allow_page(app.handle(), &page, live);
}
