//! The main window `openalgo-desktop` keeps in place of its own entry.
//!
//! The products share one entry: `obf` prints the shell's main window, and a
//! MiniApp is a window that shell prints. `openalgo-desktop` names the entry
//! its frontend lives in, and joining this table is what puts its backend under
//! the shell the product already runs, rather than beside it.
//!
//! The shell hands nothing back here: its main window is a MiniApp view it
//! draws itself, and the close the trader gives that window reaches the shell's
//! own clean-exit sequence. What this entry does when the shell printed no such
//! window is said in `crate::fall_back_to_its_own_window`.

pub fn run() {
    let name = match std::env::args().next() {
        Some(path) => path
            .rsplit(['/', '\\'])
            .next()
            .unwrap_or(path.as_str())
            .to_string(),
        None => String::new(),
    };
    if crate::shell_prints_this_window(&name) {
        return;
    }
    crate::fall_back_to_its_own_window();
}
