use std::fs;
use std::path::Path;
use std::process::Command;

/// One address in one file of a crate this build carries: the item it names, and the text written in its place.
pub struct Seam {
    pub at: &'static str,
    pub item: &'static str,
    pub body: &'static str,
}

/// Write every seam into the crate whose root the invocation was handed.
pub fn apply(root: &Path, seams: &[Seam]) -> Result<(), String> {
    for seam in seams {
        let at = root.join(seam.at);
        let text = fs::read_to_string(&at).map_err(|error| format!("{} stands unread ({error})", at.display()))?;
        let found = locate(&text, seam.item)?;
        fs::write(&at, format!("{}{}{}", &text[..found.0], seam.body, &text[found.1..]))
            .map_err(|error| format!("{} stands unwritten ({error})", at.display()))?;
    }
    Ok(())
}

/// The span an item's declaration covers: its name, the `fn` ahead of it, and its own closing brace.
fn locate(text: &str, item: &str) -> Result<(usize, usize), String> {
    let end_of_name = named(text, item)?;
    let start = text[..end_of_name]
        .rfind("fn")
        .ok_or_else(|| format!("{item} stands named with no declaration ahead of it"))?;
    let body = end_of_name
        + text[end_of_name..]
            .find('{')
            .ok_or_else(|| format!("{item} stands declared with no body below it"))?;
    Ok((start, lines::end_after(text, body)?))
}

fn named(text: &str, item: &str) -> Result<usize, String> {
    let at = text
        .find(item)
        .ok_or_else(|| format!("{item} stands nowhere in the file"))?;
    let boundary = |one: Option<char>| one.is_none_or(|held| !(held.is_alphanumeric() || held == '_'));
    let opening = text[..at].chars().next_back();
    let closing = text[at + item.len()..].chars().next();
    if boundary(opening) && closing == Some('(') {
        return Ok(at + item.len());
    }
    Err(format!("{item} stands named with no call of it"))
}

mod lines {
    /// The offset just past the line the brace at `at` closes.
    pub fn end_after(text: &str, at: usize) -> Result<usize, String> {
        let held = &text[at..];
        let mut depth = 0usize;
        let mut quote = None;
        let mut escaped = false;
        for (offset, one) in held.char_indices() {
            match quote {
                Some(_) if escaped => escaped = false,
                Some(_) if one == '\\' => escaped = true,
                Some(mark) => quote = (one != mark).then_some(mark),
                None if one == '"' => quote = Some('"'),
                None if one == '{' => depth += 1,
                None if one == '}' => {
                    depth -= 1;
                    if depth == 0 {
                        let closed = at + offset + one.len_utf8();
                        let line = text[closed..]
                            .find('\n')
                            .map_or(text.len(), |rest| closed + rest + 1);
                        return Ok(line);
                    }
                }
                None => {}
            }
        }
        Err(format!("the body opening at {at} stands unclosed"))
    }
}

/// The compiler this invocation stands for, run over the tree as this pass left it.
pub fn forward(program: &std::ffi::OsString, rest: &[std::ffi::OsString]) -> Option<i32> {
    Command::new(program)
        .args(rest)
        .status()
        .ok()
        .and_then(|status| status.code())
}
