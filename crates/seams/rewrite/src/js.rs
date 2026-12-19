use std::fs;
use std::ops::Range;
use std::path::Path;

use crate::rewrite::{indent, reindent};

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
        if laid(&opened[at].1, one) {
            continue;
        }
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

fn ending(line: &str) -> &'static str {
    if line.ends_with("\r\n") {
        "\r\n"
    } else {
        "\n"
    }
}

fn placed(text: &str, after: &str) -> Result<Range<usize>, String> {
    let wanted = after.trim();
    let mut found = None;
    let mut many = 0usize;
    let mut at = 0usize;
    for line in text.split_inclusive('\n') {
        if line.trim() == wanted {
            many += 1;
            found = Some(at..at + line.len());
        }
        at += line.len();
    }
    match (found, many) {
        (Some(range), 1) => Ok(range),
        (None, _) => Err(format!("states no line standing `{wanted}`")),
        (_, many) => Err(format!("holds {many} lines standing `{wanted}`")),
    }
}

pub fn laid(text: &str, one: &Insert) -> bool {
    let Some(wanted) = one.insert.as_ref() else {
        return placed(text, &one.after).is_ok();
    };
    let wanted: Vec<&str> = wanted.iter().map(|held| held.trim()).collect();
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let at = one.after.trim();
    lines.iter().enumerate().any(|(index, line)| {
        line.trim() == at
            && wanted.iter().enumerate().all(|(step, held)| {
                lines
                    .get(index + 1 + step)
                    .is_some_and(|line| line.trim() == *held)
            })
    })
}

pub fn insert(text: &str, one: &Insert) -> Result<String, String> {
    let landing = placed(text, &one.after)?;
    let Some(replacement) = one.insert.as_ref() else {
        return Ok(text.to_string());
    };
    let line = &text[landing.clone()];
    let spaces = indent(line);
    let written = reindent(&replacement.join("\n"), &spaces);
    let mut out = String::with_capacity(text.len() + written.len() + spaces.len() + 4);
    out.push_str(&text[..landing.end]);
    out.push_str(&spaces);
    out.push_str(&written);
    out.push_str(ending(line));
    out.push_str(&text[landing.end..]);
    Ok(out)
}
