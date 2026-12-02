//! The backend of `openalgo-desktop`, held as the module `obf` keeps it in.
//!
//! The product runs one desktop shell and that shell is `obf`: its `app.run`
//! holds the tray, the frontend's close hand-shake and the clean-exit sequence,
//! and a MiniApp window is drawn inside that same run.
//!
//! Upstream, `openalgo-desktop` builds a `tauri::Builder` of its own, calls
//! `app.run(on_run_event)`, and answers `CloseRequested`, `Destroyed` and
//! `RunEvent::Exit` itself — a lifecycle beside that shell's. What stands
//! beside this file is the crate's own `src`, module for module, less the
//! three things that were that lifecycle: the event handler, the `app.run`
//! call that handed it the loop, and the window the crate opened for itself.
//!
//! The body's own declaration is its first line, so the pass drops it and
//! writes the module where `main.rs` and the crate root both reach it.

pub mod openalgo_backend;

pub use openalgo_backend::run;
