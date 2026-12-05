use syn::visit::Visit;

use super::{search_in, Landed, TextRange};

pub struct Surround {
    pub from: &'static str,
    pub to: &'static str,
    pub seam: &'static str,
}

fn entry(shape: &Surround) -> &'static str {
    shape.to.strip_suffix('(').unwrap_or(shape.to)
}

struct Place {
    site: TextRange,
    indent: &'static str,
}

struct Places<'a> {
    text: &'a str,
    from: &'static str,
    sites: Vec<Place>,
}

impl Places<'_> {
    fn place(&mut self, statement: &syn::Stmt) {
        let syn::Stmt::Local(local) = statement else {
            return;
        };
        let spelled = quote::ToTokens::to_token_stream(&local.let_token).to_string();
        let Some(start) = search_in(self.text, &spelled, 0) else {
            return;
        };
        let Some(opened) = line_start_of(self.text, start) else {
            return;
        };
        let indent = self.indent_at(opened);
        if !self.text[opened + indent.len()..].starts_with(self.from) {
            return;
        }
        let Some(end) = statement_end_of(self.text, local) else {
            return;
        };
        let Ok(site) = TextRange::of_text(opened, end) else {
            return;
        };
        if self.sites.iter().any(|known| known.site == site) {
            return;
        }
        let indent: &'static str = Box::leak(indent.into_boxed_str());
        self.sites.push(Place { site, indent });
    }

    fn indent_at(&self, opened: usize) -> String {
        let after = &self.text[opened..];
        after[..after.len() - after.trim_start_matches([' ', '\t']).len()].to_string()
    }
}

impl<'ast> Visit<'ast> for Places<'_> {
    fn visit_stmt(&mut self, statement: &'ast syn::Stmt) {
        self.place(statement);
        syn::visit::visit_stmt(self, statement);
    }
}

fn line_start_of(text: &str, at: usize) -> Option<usize> {
    let mut opened = at;
    while opened > 0 && text.as_bytes()[opened - 1] != b'\n' {
        opened -= 1;
    }
    Some(opened)
}

/// The byte the statement a local opens ends at: the semicolon of the local closes a statement whose braces are all closed
/// by then, and the statement covers that byte.
fn statement_end_of(text: &str, local: &syn::Local) -> Option<usize> {
    let semi = quote::ToTokens::to_token_stream(&local.semi_token).to_string();
    let at = search_in(text, &semi, 0)?;
    let mut depth = 0i64;
    for (offset, ch) in text.get(at..)?.char_indices() {
        match ch {
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth -= 1,
            ';' if depth == 0 => return Some(at + offset),
            _ => {}
        }
    }
    None
}

fn place(written: &str, shape: &Surround) -> Option<Vec<Place>> {
    let file = syn::parse_file(written).ok()?;
    let mut places = Places {
        text: Box::leak(written.to_owned().into_boxed_str()),
        from: shape.from,
        sites: Vec::new(),
    };
    syn::visit::Visit::visit_file(&mut places, &file);
    let places = places.sites;
    (!places.is_empty()).then_some(places)
}

fn rewrite(text: &str, shape: &Surround, places: &[Place]) -> Option<String> {
    let mut found: Vec<(usize, usize, String)> = places
        .iter()
        .map(|place| {
            let (opened, end) = place.site.bytes();
            if end > text.len() || !text.is_char_boundary(opened) || !text.is_char_boundary(end) {
                return None;
            }
            let body = entry(shape).replace('\n', &format!("\n{}", place.indent));
            Some((opened, end, format!("{}{}", place.indent, body)))
        })
        .collect::<Option<Vec<_>>>()?;
    found.sort_unstable_by_key(|(opened, _, _)| *opened);
    let mut out = String::with_capacity(text.len() + found.len() * 64);
    let mut reached = 0usize;
    for (opened, end, body) in found {
        if opened < reached || end > text.len() {
            return None;
        }
        out.push_str(text.get(reached..opened)?);
        out.push_str(&body);
        reached = end;
    }
    out.push_str(text.get(reached..)?);
    Some(out)
}

pub fn surround(text: &str, shape: &Surround) -> Landed {
    match place(text, shape).and_then(|places| rewrite(text, shape, &places)) {
        Some(rewritten) => Landed::Rewritten(rewritten),
        None => Landed::Unlanded,
    }
}
