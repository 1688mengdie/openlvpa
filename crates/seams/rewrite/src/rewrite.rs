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

pub fn apply_removals(root: &Path, removals: &[Removal]) -> Result<(), String> {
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
        let cut = locate(&opened[at].1, None, &one.head)
            .map_err(|error| format!("{}: {error}", file.display()))?
            .0;
        opened[at].1.replace_range(cut, "");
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
        let eol = line_ending(standing, &range);
        let written = with_ending(&reindent(written_of(seam), &carry), eol);
        let mut out = String::with_capacity(standing.len() + written.len() + eol.len());
        out.push_str(&standing[..range.start]);
        if !written.trim().is_empty() {
            out.push_str(&written);
            out.push_str(eol);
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

pub fn apply(root: &Path, seams: &[Seam]) -> Result<(), String> {
    apply_seams(
        root,
        seams,
        |one| &one.file,
        |text, one| locate(text, one.function.as_deref(), &one.head),
        |one| &one.replacement,
    )
}

fn trimmed_lines(text: &str) -> Vec<&str> {
    text.lines().map(|line| line.trim()).filter(|line| !line.is_empty()).collect()
}

struct Line<'a> {
    body: &'a str,
    start: usize,
    next: usize,
}

fn seated_lines(text: &str) -> Vec<Line<'_>> {
    let mut held = Vec::new();
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        let body = line.trim();
        if !body.is_empty() {
            held.push(Line { body, start: at, next: at + line.len() });
        }
        at += line.len();
    }
    held
}

fn span(held: &[Line<'_>], index: usize, many: usize) -> Range<usize> {
    held[index].start..held[index + many - 1].next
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
    let range = span(&held, index, wanted.len());
    let spaces = indent(&text[range.clone()]);
    Ok((range, spaces))
}

pub fn line_ending(text: &str, range: &Range<usize>) -> &'static str {
    if text[range.clone()].ends_with("\r\n") {
        "\r\n"
    } else {
        "\n"
    }
}

pub fn with_ending(text: &str, eol: &str) -> String {
    if eol == "\r\n" {
        text.replace('\n', "\r\n")
    } else {
        text.to_string()
    }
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
