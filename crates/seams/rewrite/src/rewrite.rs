use std::fs;
use std::ops::Range;
use std::path::Path;

pub struct Seam {
    pub file: String,
    pub function: Option<String>,
    pub head: String,
    pub replacement: String,
}

pub struct Removal {
    pub file: String,
    pub head: String,
}

fn removed(text: &str, head: &str) -> Result<String, String> {
    let at = text.find(head).ok_or_else(|| format!("this file states no `{head}`"))?;
    let start = text[..at].rfind('\n').map_or(0, |at| at + 1);
    let end = text[at..].find('\n').map_or(text.len(), |line| at + line + 1).min(text.len());
    Ok(format!("{}{}", &text[..start], &text[end..]))
}

fn apply_removals(root: &Path, removals: &[Removal]) -> Result<(), String> {
    let mut opened: Vec<(std::path::PathBuf, String)> = Vec::new();
    for one in removals {
        let file = root.join(&one.file);
        let at = match opened.iter().position(|(held, _)| held == &file) {
            Some(index) => index,
            None => {
                opened.push((
                    file.clone(),
                    fs::read_to_string(&file)
                        .map_err(|error| format!("{} stands unread ({error})", file.display()))?,
                ));
                opened.len() - 1
            }
        };
        if !opened[at].1.contains(&one.head) {
            continue;
        }
        opened[at].1 = removed(&opened[at].1, &one.head).map_err(|error| format!("{}: {error}", file.display()))?;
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

pub fn removals_laid(root: &Path, removals: &[Removal]) -> Vec<bool> {
    removals
        .iter()
        .map(|one| match fs::read_to_string(root.join(&one.file)) {
            Ok(text) => !text.contains(&one.head),
            Err(_) => false,
        })
        .collect()
}

pub fn apply_removed(root: &Path, removals: &[Removal]) -> Result<(), String> {
    apply_removals(root, removals)
}

fn apply_seams<T>(
    root: &Path,
    seams: &[T],
    file_of: fn(&T) -> &str,
    edit: fn(&str, &T) -> Result<(Range<usize>, String), String>,
    written_of: fn(&T) -> &str,
) -> Result<(), String> {
    let mut opened: Vec<std::path::PathBuf> = Vec::new();
    let mut texts: Vec<String> = Vec::new();
    for seam in seams {
        let file = root.join(file_of(seam));
        let at = match opened.iter().position(|held| held == &file) {
            Some(index) => index,
            None => {
                opened.push(file.clone());
                texts.push(
                    fs::read_to_string(&file)
                        .map_err(|error| format!("{} stands in the card and nowhere in the crate ({error})", file.display()))?,
                );
                opened.len() - 1
            }
        };
        let standing = &texts[at];
        let (range, carry) = edit(standing, seam).map_err(|error| format!("{}: {error}", file.display()))?;
        if range.start == range.end && carry.is_empty() {
            continue;
        }
        let written = reindent(written_of(seam), &carry);
        let mut out = String::with_capacity(standing.len() + written.len());
        out.push_str(&standing[..range.start]);
        out.push_str(&written);
        if !written.is_empty() && !written.ends_with('\n') && range.end > range.start {
            out.push('\n');
        }
        out.push_str(&standing[range.end..]);
        texts[at] = out;
    }
    for (file, text) in opened.iter().zip(texts.iter()) {
        let standing = fs::read_to_string(file).map_err(|error| format!("{} stands unread ({error})", file.display()))?;
        if &standing == text {
            continue;
        }
        fs::write(file, text).map_err(|error| format!("{} stands unwritten ({error})", file.display()))?;
    }
    Ok(())
}

pub fn laid(root: &Path, seams: &[Seam]) -> Vec<bool> {
    seams
        .iter()
        .map(|one| {
            let Ok(text) = fs::read_to_string(root.join(&one.file)) else {
                return false;
            };
            matches!(seated(&text, one), Ok((range, carry)) if range.start == range.end && carry.is_empty())
        })
        .collect()
}

pub fn apply(root: &Path, seams: &[Seam]) -> Result<(), String> {
    apply_seams(root, seams, |one| &one.file, |text, one| seated(text, one), |one| &one.replacement)
}

fn trimmed_lines(text: &str) -> Vec<&str> {
    text.lines().map(|line| line.trim()).filter(|line| !line.is_empty()).collect()
}

fn occurrences(text: &str, wanted: &[&str]) -> Vec<Range<usize>> {
    let held: Vec<&str> = text.lines().collect();
    let mut starts = Vec::with_capacity(held.len());
    let mut at = 0usize;
    for line in &held {
        starts.push(at);
        at += line.len() + 1;
    }
    let mut found = Vec::new();
    if wanted.is_empty() {
        return found;
    }
    for index in 0..=held.len().saturating_sub(wanted.len()) {
        if held[index..index + wanted.len()]
            .iter()
            .zip(wanted)
            .all(|(line, want)| line.trim() == *want)
        {
            let last = index + wanted.len() - 1;
            let tail = starts[last] + held[last].len();
            let close = match text.as_bytes().get(tail) {
                Some(b'\n') => tail + 1,
                _ => tail,
            };
            found.push(starts[index]..close);
        }
    }
    found
}

fn seated_in(text: &str, one: &Seam) -> bool {
    let wanted = trimmed_lines(&one.replacement);
    wanted.is_empty() || !occurrences(text, &wanted).is_empty()
}

fn landed(text: &str, one: &Seam) -> bool {
    occurrences(text, &trimmed_lines(&one.head)).is_empty() && seated_in(text, one)
}

fn seated(text: &str, one: &Seam) -> Result<(Range<usize>, String), String> {
    if landed(text, one) {
        return Ok((0..0, String::new()));
    }
    locate(text, one.function.as_deref(), &one.head)
}

pub fn indent(text: &str) -> String {
    text[..text
        .char_indices()
        .find_map(|(at, one)| (one != ' ' && one != '\t').then_some(at))
        .unwrap_or(text.len())]
    .to_string()
}

pub fn locate(text: &str, function: Option<&str>, head: &str) -> Result<(Range<usize>, String), String> {
    let found = occurrences(text, &trimmed_lines(head));
    match found.as_slice() {
        [one] => Ok(indented(text, one.clone())),
        [] => Err(missed(function, head)),
        many => Err(stated_many(function, head, many.len())),
    }
}

fn missed(function: Option<&str>, head: &str) -> String {
    match function {
        Some(function) => format!("`fn {function}` holds no element stating `{head}`"),
        None => format!("this file holds no item stating `{head}`"),
    }
}

fn stated_many(function: Option<&str>, head: &str, many: usize) -> String {
    match function {
        Some(function) => format!("`fn {function}` holds {many} elements stating `{head}`"),
        None => format!("this file declares {many} items stating `{head}`"),
    }
}

fn indented(text: &str, range: Range<usize>) -> (Range<usize>, String) {
    let at = text[..range.start].rfind('\n').map_or(0, |at| at + 1);
    let spaces = indent(&text[at..]);
    (at..range.end, spaces)
}

pub fn reindent(replacement: &str, spaces: &str) -> String {
    let mut lines = replacement.lines();
    let first = lines.next().unwrap_or("");
    let meeting = lines
        .clone()
        .filter(|line| !line.trim().is_empty())
        .fold(indent(first), |at, line| {
            let one = indent(line);
            shared(&at, &one).to_string()
        });
    let own = indent(first);
    let lead = shared(&own, &meeting);
    let mut written = String::from(spaces);
    written.push_str(&own[lead.len()..]);
    written.push_str(&first[own.len()..]);
    for line in lines {
        written.push('\n');
        if line.trim().is_empty() {
            continue;
        }
        written.push_str(spaces);
        written.push_str(&line[meeting.len()..]);
    }
    written
}

fn shared<'a>(one: &'a str, other: &str) -> &'a str {
    let shared = one
        .bytes()
        .zip(other.bytes())
        .take_while(|(one, other)| one == other)
        .count();
    &one[..shared]
}
