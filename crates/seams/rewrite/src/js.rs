use std::fs;
use std::path::Path;

use crate::rewrite::indent;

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
        if !laid(&opened[at].1, one) {
            opened[at].1 = insert(&opened[at].1, one)
                .map_err(|error| format!("{}: {error}", opened[at].0.display()))?;
        }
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

pub fn laid(text: &str, one: &Insert) -> bool {
    let wanted = one.after.trim();
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let hits: Vec<usize> = lines
        .iter()
        .enumerate()
        .filter(|(_, line)| line.trim() == wanted)
        .map(|(index, _)| index)
        .collect();
    let [hit] = hits.as_slice() else { return false };
    match one.insert.as_ref() {
        None => true,
        Some(replacement) => replacement.iter().enumerate().all(|(at, held)| {
            lines
                .get(*hit + 1 + at)
                .is_some_and(|line| line.trim() == held.trim())
        }),
    }
}

pub fn insert(text: &str, one: &Insert) -> Result<String, String> {
    let wanted = one.after.trim();
    let mut found = Vec::new();
    for (index, line) in text.split_inclusive('\n').enumerate() {
        if line.trim() == wanted {
            found.push(index);
        }
    }
    let hit = match found.as_slice() {
        [one] => *one,
        [] => return Err(format!("states no line standing `{wanted}`")),
        many => return Err(format!("holds {} lines standing `{wanted}`", many.len())),
    };
    let mut begin = 0usize;
    for (index, line) in text.split_inclusive('\n').enumerate() {
        if index != hit {
            begin += line.len();
            continue;
        }
        let Some(replacement) = one.insert.as_ref() else {
            return Ok(text.to_string());
        };
        let opening = line
            .strip_suffix('\n')
            .map_or(line, |head| head.strip_suffix('\r').map_or(head, |head| head));
        let end_of_line = if opening.len() + 2 > line.len() { "\n" } else { "\r\n" };
        let spaces = indent(opening);
        let mut written = String::with_capacity(
            text.len() + replacement.iter().map(|held| held.len() + spaces.len() + 2).sum::<usize>(),
        );
        written.push_str(&text[..begin + line.len()]);
        for held in replacement {
            written.push_str(&spaces);
            written.push_str(held.trim());
            written.push_str(end_of_line);
        }
        written.push_str(&text[begin + line.len()..]);
        return Ok(written);
    }
    Ok(text.to_string())
}
