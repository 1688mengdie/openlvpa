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

struct Row<'a> {
    body: &'a str,
    start: usize,
    end: usize,
}

fn rows(text: &str) -> Vec<Row<'_>> {
    let mut held = Vec::new();
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        if !line.trim().is_empty() {
            held.push(Row { body: line.trim(), start: at, end: at + line.len() });
        }
        at += line.len();
    }
    held
}

fn trimmed(text: &str) -> Vec<&str> {
    text.lines().map(str::trim).filter(|line| !line.is_empty()).collect()
}

fn hits(held: &[Row<'_>], wanted: &[&str]) -> Vec<usize> {
    if wanted.is_empty() || wanted.len() > held.len() {
        return Vec::new();
    }
    (0..=held.len() - wanted.len())
        .filter(|&at| held[at..at + wanted.len()].iter().zip(wanted).all(|(row, want)| row.body == *want))
        .collect()
}

fn placed(text: &str, after: &str) -> Result<Range<usize>, String> {
    let held = rows(text);
    let wanted = trimmed(after);
    let found = hits(&held, &wanted);
    match found.as_slice() {
        [one] => Ok(held[*one].start..held[*one + wanted.len() - 1].end),
        [] => Err(format!("states no line standing `{}`", after.trim())),
        many => Err(format!("holds {} lines standing `{}`", many.len(), after.trim())),
    }
}

pub fn laid(text: &str, one: &Insert) -> bool {
    let Some(insert) = one.insert.as_ref() else {
        return placed(text, &one.after).is_ok();
    };
    let held = rows(text);
    let anchor = trimmed(&one.after);
    let wanted: Vec<&str> = insert.iter().map(|line| line.trim()).filter(|line| !line.is_empty()).collect();
    hits(&held, &anchor).into_iter().any(|at| {
        held.get(at + anchor.len()..at + anchor.len() + wanted.len())
            .is_some_and(|tail| tail.iter().zip(&wanted).all(|(row, want)| row.body == *want))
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
    out.push_str(&written);
    out.push_str(ending(line));
    out.push_str(&text[landing.end..]);
    Ok(out)
}
