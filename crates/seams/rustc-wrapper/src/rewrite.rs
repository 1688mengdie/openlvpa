use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::process::Command;

/// One module of a crate this build carries: the file it stands at, and the text written in its place.
pub struct Seam {
    pub at: &'static str,
    pub body: &'static str,
}

/// Write every module this card states, each file once: a module is a unit of the tree, so two rows naming one file would be
/// two writers of it, and the card is read as one map before a byte is written.
pub fn apply(root: &Path, seams: &[Seam]) -> Result<(), String> {
    let mut held: HashMap<&str, &str> = HashMap::new();
    for seam in seams {
        if held.insert(seam.at, seam.body).is_some() {
            return Err(format!("{} stands stated twice, and a module stands answered once", seam.at));
        }
    }
    for (at, body) in held {
        let file = root.join(at);
        if !file.exists() {
            return Err(format!("{} stands in the card and nowhere in the crate", file.display()));
        }
        fs::write(&file, body).map_err(|error| format!("{} stands unwritten ({error})", file.display()))?;
    }
    Ok(())
}

/// The compiler this invocation stands for, run over the tree as this pass left it.
pub fn forward(program: &std::ffi::OsString, rest: &[std::ffi::OsString]) -> Option<i32> {
    Command::new(program)
        .args(rest)
        .status()
        .ok()
        .and_then(|status| status.code())
}
