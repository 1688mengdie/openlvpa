//! The window lifecycle `openalgo-desktop` is handed to the `obf` backend.
//!
//! Upstream hands the process back to `windows_subsystem`, not to Tauri: its
//! entry prints the main window on screen and returns, so the run loop and the
//! exit path of the product belong to the `obf` desktop shell. This module is
//! what the host's own entry calls in that entry's place.

mod prelude;

pub use prelude::*;
