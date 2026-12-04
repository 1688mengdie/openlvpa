use syn::spanned::Spanned;
use syn::visit::Visit;

use super::{Landed, RuleUnit, TextRange};

pub struct Surround {
    pub from: &'static str,
    pub to: &'static str,
    pub seam: &'static str,
    pub assembled: Option<&'static str>,
    pub row: Option<&'static str>,
}

impl Surround {
    pub fn unit(&self) -> RuleUnit {
        RuleUnit::Library
    }

    fn entry(&self) -> &'static str {
        self.to.strip_suffix('(').unwrap_or(self.to)
    }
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
        let Some(after) = self.text.get(opened..) else {
            return;
        };
        let indent = &after[..after.len() - after.trim_start_matches([' ', '\t']).len()];
        if !after[indent.len()..].starts_with(self.from) {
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
        let indent: &'static str = Box::leak(indent.to_owned().into_boxed_str());
        self.sites.push(Place { site, indent });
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

fn places_of(written: &str, shape: &Surround) -> Option<Vec<Place>> {
    let file = match syn::parse_file(written) {
        Ok(file) => file,
        Err(error) => {
            let point = error.span().start();
            eprintln!("[lvpa-wrapper] unreadable {} at {}+{}: {}", shape.from, point.line, point.column, error);
            return None;
        }
    };
    let mut places = Places {
        text: Box::leak(written.to_owned().into_boxed_str()),
        from: shape.from,
        sites: Vec::new(),
    };
    syn::visit::Visit::visit_file(&mut places, &file);
    let places = places.sites;
    if places.is_empty() || places.iter().any(|place| place.site.bytes(written).is_none()) {
        return None;
    }
    Some(places)
}

fn rewrite(text: &str, shape: &Surround, places: &[Place]) -> Option<String> {
    let mut found: Vec<(usize, usize, String)> = places
        .iter()
        .map(|place| {
            let (opened, end) = place.site.bytes(text)?;
            let body = shape.entry().replace('\n', &format!("\n{}", place.indent));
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
    let Some(places) = places_of(text, shape) else {
        return Landed::Unlanded;
    };
    match rewrite(text, shape, &places) {
        Some(rewritten) => Landed::Rewritten(rewritten),
        None => Landed::Unlanded,
    }
}
