//! The backend of `openalgo-desktop`, held as the module the mirror keeps it
//! in.
//!
//! The product runs one desktop shell and that shell is `obf`. Upstream,
//! `openalgo-desktop` builds a `tauri::Builder` of its own, calls
//! `app.run(on_run_event)` and answers `CloseRequested`, `Destroyed` and
//! `RunEvent::Exit` itself: a window, a run loop and an exit path beside the
//! shell's.
//!
//! The backend itself — the server, the feed, the brokers, the state — is
//! upstream's and stays where upstream wrote it, in the covered crate. What
//! this crate holds is the three things that were that lifecycle, in place of
//! running them beside the shell: `main_window` is the page the shell's window
//! loads and the grant that page has, `lifecycle` is what a close, a
//! destroy and a departure owe this backend, and `setup` is where the shell
//! sets it up. None of them opens a window, takes a run loop or ends the
//! process.
//!
//! The pass writes this as one module at the crate's root and drops the
//! declaration that opens this file, so every module here reaches the crate's
//! own items through `crate`.

pub mod openalgo_backend;

pub use openalgo_backend::{lifecycle, main_window, setup};
