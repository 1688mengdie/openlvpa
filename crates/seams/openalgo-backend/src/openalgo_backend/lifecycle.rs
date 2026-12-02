use crate::commands;
use crate::main_window;
use crate::state::ShellState;
use tauri::{AppHandle, Manager};

/// The shell's run loop, seen from this backend.
///
/// Upstream, `CloseRequested` on the main window, `Destroyed` of it and
/// `RunEvent::Exit` were answered in a handler the crate's own `app.run`
/// took, and the crate opened and ran that window and ended the process
/// itself. The window a trader looks at is the shell's, so what those three
/// owed this backend is asked here, from the shell's loop, and none of it
/// opens a window, refuses a close or ends the process.
pub fn window_event(handle: &AppHandle, event: tauri::RunEvent) {
    if let tauri::RunEvent::WindowEvent {
        ref label,
        event: tauri::WindowEvent::CloseRequested { .. },
        ..
    } = event
    {
        if label == "main" {
            // The page in the shell's window is this backend's, and a close
            // it would lose work over is said here; the shell decides.
            main_window::hold_close(handle);
        }
    }
    if let tauri::RunEvent::WindowEvent {
        ref label,
        event: tauri::WindowEvent::Destroyed,
        ..
    } = event
    {
        if label == "main" {
            if let Some(shell) = handle.try_state::<ShellState>() {
                shell
                    .ctx
                    .trading
                    .runner
                    .pause_all("Paused because OpenAlgo is closing");
            }
        }
    }
    if let tauri::RunEvent::Exit = event {
        if handle.try_state::<ShellState>().is_some() {
            tauri::async_runtime::block_on(commands::stop_app(handle));
            tracing::info!("OpenAlgo Desktop stopped");
        }
    }
}
