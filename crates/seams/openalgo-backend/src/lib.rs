//! The backend of `openalgo-desktop`, held as the module `obf` keeps it in.
//!
//! The product runs one desktop shell and that shell is `obf`. Upstream,
//! `openalgo-desktop` builds a `tauri::Builder` of its own, calls
//! `app.run(on_run_event)` and answers `CloseRequested`, `Destroyed` and
//! `RunEvent::Exit` itself: a window, a run loop and an exit path beside the
//! shell's.
//!
//! The body below is the crate's own `src`, module for module, less the three
//! things that were that lifecycle — the window the crate opened for itself,
//! the `app.run` call that handed it a loop, and the handler that loop took.
//! In their place are `main_window` and `lifecycle`: what those three owed
//! this backend, asked by the shell instead of run beside it. What the crate
//! keeps is the backend — the server, the feed, the brokers and the state the
//! shell does not have.
//!
//! The body's own declaration is its first line, so the pass drops it and
//! writes the module where the crate root reaches it. Every module reaches
//! the rest through `super`: this backend is one module of the product's
//! crate, and that crate's root is where the modules beside it stand.

pub mod openalgo_backend;

pub use openalgo_backend::{lifecycle, main_window, setup};
