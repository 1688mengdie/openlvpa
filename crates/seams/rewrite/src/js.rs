use std::fs;
use std::path::Path;

use crate::rewrite::{line_ending, locate, reindent, with_ending};

pub struct Insert {
    pub file: String,
    pub after: String,
    pub insert: Option<Vec<String>>,
}

pub fn apply(root: &Path, inserts: &[Insert]) -> Result<(), String> {
    let mut opened: Vec<(std::path::PathBuf, String)> = Vec::new();
    for one in inserts {
        let file = root.join(&one.file);
        let at = match opened.iter().position(|(held, _)| held == &file) {
            Some(index) => index,
            None => {
                let text = fs::read_to_string(&file)
                    .map_err(|error| format!("{} stands unread ({error})", file.display()))?;
                opened.push((file, text));
                opened.len() - 1
            }
        };
        opened[at].1 = insert(&opened[at].1, one)
            .map_err(|error| format!("{}: {error}", opened[at].0.display()))?;
    }
    for (file, text) in &opened {
        let standing =
            fs::read_to_string(file).map_err(|error| format!("{} stands unread ({error})", file.display()))?;
        if &standing == text {
            continue;
        }
        fs::write(file, text).map_err(|error| format!("{} stands unwritten ({error})", file.display()))?;
    }
    Ok(())
}

pub fn insert(text: &str, one: &Insert) -> Result<String, String> {
    let (landing, spaces) = locate(text, None, &one.after)?;
    let Some(replacement) = one.insert.as_ref() else {
        return Ok(text.to_string());
    };
    let eol = line_ending(text, &landing);
    let written = with_ending(&reindent(&replacement.join("\n"), &spaces), eol);
    let mut out = String::with_capacity(text.len() + written.len() + eol.len() * 2);
    out.push_str(&text[..landing.end]);
    if !text[..landing.end].ends_with('\n') {
        out.push_str(eol);
    }
    out.push_str(&written);
    out.push_str(eol);
    out.push_str(&text[landing.end..]);
    Ok(out)
}
