use std::path::PathBuf;

use super::CrateSpec;

/// The unit a site names, as the site states it: the form the unit is written in, the name it carries there, and the seed
/// file that states the body landing beside it.
pub struct Site<'a> {
    pub file: &'a str,
    pub form: &'a str,
    pub name: &'a str,
    pub writes: &'a str,
}

type Unit = (usize, usize, String);

const FORMS: [(&str, fn(&str) -> Vec<Unit>); 2] = [("call", calls), ("const", constants)];

const OPENING: &str = "\nmod lvpa_landed {\nuse super::*;\n";

fn form_of(stated: &str) -> Result<fn(&str) -> Vec<Unit>, String> {
    FORMS.iter().find(|held| held.0 == stated).map(|held| held.1).ok_or_else(|| {
        format!(
            "holds `{stated}` states no form of a unit, and the forms a site states are {}",
            FORMS.iter().map(|held| held.0).collect::<Vec<_>>().join(", ")
        )
    })
}

fn calls(text: &str) -> Vec<Unit> {
    let mut held = Vec::new();
    for (open, byte) in text.bytes().enumerate() {
        if byte != b'(' {
            continue;
        }
        let name = called_name(text, open);
        if name.is_empty() {
            continue;
        }
        if let Some(end) = closing(text, open, b'(', b')') {
            held.push((open - name.len(), end, name));
        }
    }
    held
}

fn called_name(text: &str, open: usize) -> String {
    let before = &text[..open];
    let start = before.rfind(|one: char| !(one.is_alphanumeric() || one == '_' || one == ':' || one == '!')).map(|one| one + 1).unwrap_or(0);
    before[start..]
        .trim_end_matches(|one: char| one == '!' || one == ' ')
        .rsplit("::")
        .next()
        .unwrap_or("")
        .to_string()
}

const KEYWORD: &str = "const ";

fn constants(text: &str) -> Vec<Unit> {
    let mut held = Vec::new();
    let mut rest = 0;
    while let Some(found) = text[rest..].find(KEYWORD) {
        let at = rest + found;
        rest = at + KEYWORD.len();
        let head = text[rest..].trim_start_matches(|one: char| one == ' ');
        let name: String = head.chars().take_while(|one| one.is_alphanumeric() || *one == '_').collect();
        if name.is_empty() || !name.starts_with(|one: char| one.is_alphabetic() || one == '_') {
            continue;
        }
        if !head[name.len()..].trim_start().starts_with(':') {
            continue;
        }
        if let Some(end) = initialiser_end(text, rest + name.len()) {
            held.push((at, end, name));
        }
    }
    held
}

fn initialiser_end(text: &str, from: usize) -> Option<usize> {
    let open = from + text[from..].find(|one: char| one == '[' || one == '(' || one == '{')?;
    let start = text.as_bytes()[open];
    closing(text, open, start, closing_of(start))
}

fn closing_of(open: u8) -> u8 {
    match open {
        b'(' => b')',
        b'[' => b']',
        _ => b'}',
    }
}

fn closing(text: &str, open: usize, start: u8, end: u8) -> Option<usize> {
    let mut depth = 0usize;
    for (at, byte) in text.bytes().enumerate().skip(open) {
        if byte == start {
            depth += 1;
        } else if byte == end {
            depth -= 1;
            if depth == 0 {
                return Some(at + 1);
            }
        }
    }
    None
}

/// The text a site lands: the unit the file states stands where it stands, and the body the seed states for that site
/// follows it in a module of its own, so this pass adds a body beside the host's units and rewrites none of them.
pub fn landed(text: &str, site: &Site<'_>, spec: &CrateSpec) -> Result<String, String> {
    let form = form_of(site.form)?;
    let stated = form(text);
    let end = match stated.iter().filter(|(_, _, name)| name == site.name).count() {
        1 => stated.iter().find(|(_, _, name)| name == site.name).map(|(_, end, _)| *end).unwrap_or(0),
        0 => return Err(format!("{} states no `{}` named `{}`", site.file, site.form, site.name)),
        count => {
            return Err(format!(
                "{} states `{}` named `{}` {count} times, and a unit this pass holds stands there once",
                site.file, site.form, site.name
            ))
        }
    };
    let body = std::fs::read_to_string(spec.seed().join(site.writes)).map_err(|error| format!("{} does not read: {error}", site.writes))?;
    let mut out = String::with_capacity(text.len() + body.len() + OPENING.len() + 3);
    out.push_str(&text[..end]);
    if !text[..end].ends_with('\n') {
        out.push('\n');
    }
    out.push_str(OPENING);
    out.push_str(&body);
    if !body.ends_with('\n') {
        out.push('\n');
    }
    out.push_str("}\n");
    out.push_str(&text[end..]);
    Ok(out)
}

pub fn host(spec: &CrateSpec, site: &Site<'_>) -> PathBuf {
    spec.seed().join(site.file)
}
