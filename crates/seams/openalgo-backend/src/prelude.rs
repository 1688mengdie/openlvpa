//! The host's own copy of the seam, landed beside the entry it replaces.
//!
//! The shell `openalgo-desktop` falls back to is the `obf` desktop shell, and
//! this is the host side of that hand-off: the window it opens for the trader
//! is the shell's main window, and the exit path it returns to is the shell's.
//!
//! `pub mod openalgo_backend` is its own module declaration: the pass drops
//! that line from the body it lands and writes the module on the crate root
//! beside `main.rs`, so that both entries reach this one copy.

mod dispatch;

pub use dispatch::run;
