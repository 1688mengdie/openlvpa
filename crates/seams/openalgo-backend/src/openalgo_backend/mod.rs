//! The backend of `openalgo-desktop`, held as the module the mirror keeps it
//! in.
//!
//! The product runs one desktop shell and that shell is `obf`. Upstream,
//! `openalgo-desktop` builds a `tauri::Builder` of its own, calls
//! `app.run(on_run_event)` and answers `CloseRequested`, `Destroyed` and
//! `RunEvent::Exit` itself: a window, a run loop and an exit path beside the
//! shell's. The backend — the server, the feed, the brokers and the state —
//! is upstream's and stays where upstream put it, in the crate; this module
//! is what the pass writes in beside it, and what it holds is the three
//! things that were that lifecycle, asked by the shell instead of run beside
//! it.
//!
//! `main_window` is the page the shell's window loads and the grant and
//! microphone that page has. `lifecycle` is what a `CloseRequested` of that
//! window, a `Destroyed` of it and the process leaving owe this backend.
//! Nothing here opens a window, takes a run loop or ends the process.

pub mod lifecycle;
pub mod main_window;
pub mod setup;

pub use lifecycle::window_event;
pub use setup::setup;
