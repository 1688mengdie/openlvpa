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

fn gone(text: &str, head: &str) -> bool {
    let wanted = trimmed_lines(head);
    let held = trimmed_lines(text);
    !wanted.is_empty()
        && (held.len() < wanted.len()
            || !held.windows(wanted.len()).any(|found| found == wanted.as_slice()))
}

fn removed(text: &str, at: Range<usize>) -> String {
    let start = text[..at.start].rfind('\n').map_or(0, |line| line + 1);
    let end = text[at.end..].find('\n').map_or(text.len(), |line| at.end + line + 1);
    format!("{}{}", &text[..start], &text[end..])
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
        if gone(&opened[at].1, &one.head) {
            continue;
        }
        let cut = match opened[at].1.find(&one.head) {
            Some(from) => from..from + one.head.len(),
            None => locate(&opened[at].1, None, &one.head)
                .map_err(|error| format!("{}: {error}", file.display()))?
                .0,
        };
        opened[at].1 = removed(&opened[at].1, cut);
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
            Ok(text) => gone(&text, &one.head),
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

struct Line<'a> {
    body: &'a str,
    start: usize,
    close: usize,
}

fn seated_lines(text: &str) -> Vec<Line<'_>> {
    let mut held = Vec::new();
    let mut at = 0;
    for line in text.split('\n') {
        let body = line.trim();
        if !body.is_empty() {
            let start = at + line.len() - line.trim_start().len();
            let close = (start + body.len() + 1).min(text.len());
            held.push(Line { body, start, close });
        }
        at += line.len() + 1;
    }
    held
}

fn span(held: &[Line<'_>], index: usize, many: usize) -> Range<usize> {
    held[index].start..held[index + many - 1].close
}

fn only(held: &[Line<'_>], head: &str) -> Result<usize, String> {
    let wanted = trimmed_lines(head);
    let hits: Vec<usize> = if wanted.is_empty() || wanted.len() > held.len() {
        Vec::new()
    } else {
        (0..=held.len() - wanted.len())
            .filter(|&index| {
                held[index..index + wanted.len()]
                    .iter()
                    .zip(&wanted)
                    .all(|(line, want)| line.body == *want)
            })
            .collect()
    };
    match hits.as_slice() {
        [one] => Ok(*one),
        [] => Err(format!("holds no item stating `{head}`")),
        many => Err(format!("declares {} items stating `{head}`", many.len())),
    }
}

fn landed(text: &str, one: &Seam) -> bool {
    locate(text, one.function.as_deref(), &one.head).is_err()
        && (one.replacement.is_empty()
            || locate(text, one.function.as_deref(), &one.replacement).is_ok())
}

fn seated(text: &str, one: &Seam) -> Result<(Range<usize>, String), String> {
    let standing = locate(text, one.function.as_deref(), &one.head);
    standing.map_or_else(
        |_| {
            if landed(text, one) {
                Ok((0..0, String::new()))
            } else {
                standing
            }
        },
        Ok,
    )
}

pub fn indent(text: &str) -> String {
    text[..text
        .char_indices()
        .find_map(|(at, one)| (one != ' ' && one != '\t').then_some(at))
        .unwrap_or(text.len())]
    .to_string()
}

pub fn locate(text: &str, function: Option<&str>, head: &str) -> Result<(Range<usize>, String), String> {
    let held = seated_lines(text);
    let wanted = trimmed_lines(head);
    let index = only(&held, head).map_err(|said| match function {
        Some(function) => format!("`fn {function}` {said}"),
        None => format!("this file {said}"),
    })?;
    Ok(indented(text, span(&held, index, wanted.len())))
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
