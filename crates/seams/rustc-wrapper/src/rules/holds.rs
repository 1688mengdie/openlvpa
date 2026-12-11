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

const MODULE: &str = "mod lvpa_landed";

fn form_of(stated: &str) -> Result<fn(&str) -> Vec<Unit>, String> {
    FORMS.iter().find(|held| held.0 == stated).map(|held| held.1).ok_or_else(|| {
        format!(
            "holds `{stated}` states no form of a unit, and the forms a site states are {}",
            FORMS.iter().map(|held| held.0).collect::<Vec<_>>().join(", ")
        )
    })
}

/// The text as the forms below read it: every comment and every string stands blank, so a bracket or a name inside one is
/// no name of this file.
fn blanked(text: &str) -> Vec<u8> {
    let mut held = text.as_bytes().to_vec();
    let mut at = 0;
    while at < held.len() {
        if held[at] == b'/' && held.get(at + 1) == Some(&b'/') {
            while at < held.len() && held[at] != b'\n' {
                held[at] = b' ';
                at += 1;
            }
            continue;
        }
        if held[at] == b'"' {
            at += 1;
            while at < held.len() && held[at] != b'"' {
                held[at] = b' ';
                at += 1;
            }
        }
        at += 1;
    }
    held
}

fn calls(text: &str) -> Vec<Unit> {
    let plain = blanked(text);
    let mut held = Vec::new();
    for (open, byte) in plain.iter().enumerate() {
        if *byte != b'(' {
            continue;
        }
        let name = called_name(&plain, open);
        if name.is_empty() {
            continue;
        }
        if let Some(end) = closing(&plain, open) {
            held.push((open - name.len(), end, name));
        }
    }
    held
}

/// The name a call carries: the identifier the bracket opens on, a path standing under it read by its last segment.
fn called_name(plain: &[u8], open: usize) -> String {
    let mut at = open;
    while at > 0 && (plain[at - 1].is_ascii_alphanumeric() || matches!(plain[at - 1], b'_' | b'!' | b':')) {
        at -= 1;
    }
    let mut held = String::from_utf8_lossy(&plain[at..open]).trim_end_matches('!').trim_end_matches(':').to_string();
    if let Some(head) = held.rfind("::") {
        held = held[head + 2..].to_string();
    }
    if held.starts_with(|one: char| one.is_alphabetic() || one == '_') { held } else { String::new() }
}

const KEYWORD: &str = "const ";

fn constants(text: &str) -> Vec<Unit> {
    let bare = String::from_utf8_lossy(&blanked(text)).into_owned();
    let mut held = Vec::new();
    let mut rest = 0;
    while let Some(found) = bare[rest..].find(KEYWORD) {
        let at = rest + found;
        rest = at + KEYWORD.len();
        let head = bare[rest..].trim_start_matches(' ');
        let name: String = head.chars().take_while(|one| one.is_alphanumeric() || *one == '_').collect();
        if name.is_empty() || !name.starts_with(|one: char| one.is_alphabetic() || one == '_') {
            continue;
        }
        if !head[name.len()..].trim_start().starts_with(':') {
            continue;
        }
        if let Some(end) = initialiser_end(&bare, rest + name.len()) {
            held.push((at, end, name));
        }
    }
    held
}

fn initialiser_end(text: &str, from: usize) -> Option<usize> {
    let open = from + text[from..].find(['[', '(', '{'])?;
    closing(text.as_bytes(), open)
}

/// The offset just past the bracket pair that opens at `open`: one depth of every bracket the pair holds.
fn closing(plain: &[u8], open: usize) -> Option<usize> {
    let end = match plain[open] {
        b'(' => b')',
        b'[' => b']',
        _ => b'}',
    };
    let mut depth = 0usize;
    for (at, byte) in plain.iter().enumerate().skip(open) {
        if *byte == plain[open] {
            depth += 1;
        } else if *byte == end {
            depth -= 1;
            if depth == 0 {
                return Some(at + 1);
            }
        }
    }
    None
}

/// Where a file states the module a held body landed in, and where that module closes.
fn module_at(text: &str) -> Option<(usize, usize)> {
    let at = text.find(MODULE)?;
    closing(text.as_bytes(), at + text[at..].find('{')?).map(|end| (at, end))
}

/// Every import the seed states, taking what the seed takes and nothing the host file states of its own: a name the file
/// does not import stays a name the file states, so the body lands in the file's own terms.
fn imports(text: &str) -> String {
    let mut held = Vec::new();
    let mut rest = 0;
    while let Some(found) = text[rest..].find("use ") {
        let at = rest + found;
        let line = match text[at..].find(';') {
            Some(end) => &text[at..at + end + 1],
            None => break,
        };
        let inside = &line["use ".len()..line.len() - 1];
        held.push(match inside.split_once(" as ") {
            Some((origin, alias)) => format!("use {} as {};", origin.trim(), alias.trim()),
            None => format!("use {inside};"),
        });
        rest = at + line.len();
    }
    held.join("\n")
}

/// The text a site lands: the unit the file states stands where it stands, and the body the seed states for that site
/// follows it in a module of its own, so this pass adds a body beside the host's units and rewrites none of them. Every
/// site of one file stands inside that one module, and the last site of it closes the module.
pub fn landed(text: &str, site: &Site<'_>, spec: &CrateSpec, more: bool) -> Result<String, String> {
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
    let opening = format!("\nmod lvpa_landed {{\n{}\n", imports(&body));
    let mut out = String::with_capacity(text.len() + body.len() + opening.len() + 3);
    match module_at(text) {
        Some((_, close)) => {
            out.push_str(&text[..close - 1]);
            if !out.ends_with('\n') {
                out.push('\n');
            }
            out.push_str(body.trim_end_matches('\n'));
            out.push('\n');
            if !more {
                out.push('}');
            }
            out.push_str(&text[close..]);
        }
        None => {
            out.push_str(&text[..end]);
            if !text[..end].ends_with('\n') {
                out.push('\n');
            }
            out.push_str(&opening);
            out.push_str(body.trim_end_matches('\n'));
            out.push('\n');
            if !more {
                out.push_str("}\n");
            }
            out.push_str(&text[end..]);
        }
    }
    Ok(out)
}

