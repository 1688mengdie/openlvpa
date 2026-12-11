use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::process::Command;

/// One module of a crate this build carries: the file it stands at, and the text written in its place.
pub struct Seam {
    pub at: &'static str,
    pub body: &'static str,
}

/// Write every module this card states, each file once, and only a file still holding the host's text: a module is a unit
/// of the tree, so two rows naming one file would be two writers of it, and a file already carrying its body is read as
/// taken rather than written again — a compiler pass runs once per invocation, and the second one over a tree this pass
/// already answered writes nothing.
pub fn apply(root: &Path, seams: &[Seam]) -> Result<(), String> {
    let mut held: HashMap<&str, &str> = HashMap::new();
    for seam in seams {
        if held.insert(seam.at, seam.body).is_some() {
            return Err(format!("{} stands stated twice, and a module stands answered once", seam.at));
        }
    }
    for (at, body) in held {
        let file = root.join(at);
        let standing = fs::read_to_string(&file)
            .map_err(|error| format!("{} stands in the card and nowhere in the crate ({error})", file.display()))?;
        if standing == body {
            continue;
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
