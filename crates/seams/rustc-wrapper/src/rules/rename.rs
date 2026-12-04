use syn::spanned::Spanned;
use syn::visit::Visit;

use super::{Landed, TextRange};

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
        let start = local.let_token.span().start();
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
        let Ok(site) = TextRange::between(
            proc_macro2::LineColumn {
                line: start.line,
                column: 0,
            },
            end,
        ) else {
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

fn line_start_of(text: &str, at: proc_macro2::LineColumn) -> Option<usize> {
    let mut opened = 0usize;
    for _ in 1..at.line {
        opened += text.get(opened..)?.find('\n')? + 1;
    }
    Some(opened)
}

fn statement_end_of(text: &str, local: &syn::Local) -> Option<proc_macro2::LineColumn> {
    let semi = local.semi_token.span().start();
    let opened = line_start_of(text, semi)? + semi.column;
    let mut depth = 0i64;
    let mut line = semi.line;
    let mut column = semi.column;
    for ch in text.get(opened..)?.chars() {
        match ch {
            '\n' => {
                line += 1;
                column = 0;
                continue;
            }
            _ => column += ch.len_utf8(),
        }
        match ch {
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth -= 1,
            ';' if depth == 0 => {
                return Some(proc_macro2::LineColumn { line, column });
            }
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
    match places.is_empty() || places.iter().any(|place| place.site.bytes(written).is_none()) {
        true => None,
        false => Some(places),
    }
}

fn rewrite(text: &str, shape: &Surround, places: &[Place]) -> Option<String> {
    let mut found: Vec<(usize, usize, String)> = places
        .iter()
        .map(|place| {
            let (opened, end) = place.site.bytes(text)?;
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
