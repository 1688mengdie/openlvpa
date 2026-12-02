use std::sync::OnceLock;

use tauri::AppHandle;

type Stop = fn(&AppHandle);

static STOPPER: OnceLock<Stop> = OnceLock::new();

pub fn own_the_lifecycle(app: &AppHandle, stop: Stop) -> bool {
    let held = STOPPER.get_or_init(|| stop);
    if *held as usize != stop as usize {
        return false;
    }
    held(app);
    true
}
