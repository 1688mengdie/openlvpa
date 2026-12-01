use syn::spanned::Spanned;
use syn::visit::Visit;

use super::{Landed, RuleUnit, TextRange};

pub struct Rename {
    pub from: &'static str,
    pub to: &'static str,
}

impl Rename {
    pub fn unit(&self) -> RuleUnit {
        RuleUnit::Library
    }
}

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

    fn tail(&self) -> Vec<&'static str> {
        self.from.strip_suffix("()").unwrap_or(self.from).split("::").collect()
    }
}

struct Seen {
    site: TextRange,
}

struct Written {
    site: TextRange,
}

struct Sees<'a> {
    tail: &'a [&'a str],
    head: Option<&'a str>,
    width: usize,
    written: Vec<Seen>,
    named: Vec<Written>,
}

impl Sees<'_> {
    fn joined(&self) -> String {
        self.tail.join("::")
    }

    fn is_the_tail(&self, names: &[String]) -> bool {
        names.iter().map(String::as_str).eq(self.tail.iter().copied())
    }

    fn names_the_head(&self, names: &[String]) -> bool {
        names.len() == self.tail.len() + 1
            && self.head.is_some_and(|head| names[0] == head)
            && self.is_the_tail(&names[1..])
    }

    fn carries_the_tail(&self, names: &[String]) -> bool {
        names.len() > self.tail.len()
            && self.head.is_some_and(|head| names[names.len() - self.tail.len() - 1] == head)
            && names[names.len() - self.tail.len()..]
                .iter()
                .map(String::as_str)
                .eq(self.tail.iter().copied())
    }

    fn scan_tokens(&mut self, stream: &proc_macro2::TokenStream) {
        let tokens: Vec<proc_macro2::TokenTree> = stream.clone().into_iter().collect();
        if self.width == 0 {
            return;
        }
        let mut index = 0usize;
        while index + self.width <= tokens.len() {
            if self.at_tail(&tokens, index) {
                self.take_tokens(&tokens, index);
                index += self.width;
                continue;
            }
            index += 1;
        }
    }

    fn at_tail(&self, tokens: &[proc_macro2::TokenTree], index: usize) -> bool {
        let tail: String = tokens[index..index + self.width]
            .iter()
            .map(|token| match token {
                proc_macro2::TokenTree::Ident(ident) => ident.to_string(),
                proc_macro2::TokenTree::Punct(punct) if punct.as_char() == ':' => ":".to_string(),
                _ => String::new(),
            })
            .collect();
        tail == self.joined()
    }

    fn take_tokens(&mut self, tokens: &[proc_macro2::TokenTree], index: usize) {
        let start = tokens[index].span().start();
        let end = tokens[index].span().end();
        let Ok(site) = TextRange::between(start, end) else {
            return;
        };
        if !self.named.iter().any(|known| known.site == site) {
            self.named.push(Written { site });
        }
    }

    fn record(&mut self, path: &syn::Path) {
        let names: Vec<String> = path
            .segments
            .iter()
            .map(|segment| segment.ident.to_string())
            .collect();
        let Some(last) = path.segments.last() else {
            return;
        };
        let Ok(site) = TextRange::between(path.span().start(), last.span().end()) else {
            return;
        };
        let shortest = self.tail.len().min(self.width);
        if !self.written.iter().any(|known| known.site == site) && names.len() >= shortest {
            self.written.push(Seen { site });
        }
        if self.is_the_tail(&names) || self.names_the_head(&names) || self.carries_the_tail(&names) {
            if !self.named.iter().any(|known| known.site == site) {
                self.named.push(Written { site });
            }
        }
    }
}

impl<'ast> Visit<'ast> for Sees<'_> {
    fn visit_path(&mut self, path: &'ast syn::Path) {
        self.record(path);
        syn::visit::visit_path(self, path);
    }

    fn visit_expr_call(&mut self, call: &'ast syn::ExprCall) {
        if let syn::Expr::Path(entry) = call.func.as_ref() {
            self.record(&entry.path);
        }
        syn::visit::visit_expr_call(self, call);
    }

    fn visit_local(&mut self, local: &'ast syn::Local) {
        syn::visit::visit_local(self, local);
    }

    fn visit_expr_macro(&mut self, expr: &'ast syn::ExprMacro) {
        self.scan_tokens(&expr.mac.tokens);
        syn::visit::visit_expr_macro(self, expr);
    }

    fn visit_macro(&mut self, mac: &'ast syn::Macro) {
        self.scan_tokens(&mac.tokens);
        syn::visit::visit_macro(self, mac);
    }
}

struct Wrapped {
    tail: &'static [&'static str],
    text: &'static str,
    named_width: usize,
    written: Vec<(TextRange, bool)>,
    assembled: Vec<TextRange>,
    rows: Vec<(TextRange, String)>,
}

impl Wrapped {
    fn row_of(&self, path: &syn::Path) -> Option<String> {
        let segment = path
            .segments
            .iter()
            .zip(self.tail.iter())
            .find(|(segment, name)| segment.ident == **name)?;
        let syn::PathArguments::AngleBracketed(arguments) = &segment.0.arguments else {
            return None;
        };
        let mut type_only = arguments.args.iter().filter(|argument| matches!(argument, syn::GenericArgument::Type(_)));
        let syn::GenericArgument::Type(row) = type_only.next()? else {
            return None;
        };
        let spelled: proc_macro2::TokenStream = syn::parse_quote! { #row };
        Some(spelled.to_string())
    }
}

impl Wrapped {
    fn names(&self, names: Vec<String>) -> bool {
        names.iter().map(String::as_str).eq(self.tail.iter().copied())
    }

    fn covering(&mut self, call: &syn::ExprCall) {
        let callee = match call.func.as_ref() {
            syn::Expr::Path(path) => path,
            _ => return,
        };
        let called = path_without_its_arguments(&callee.path);
        let says = self.names(called);
        if !says {
            return;
        }
        let site = match parenthesis_after(&callee.path, self.text) {
            Ok(site) => site,
            Err(_) => return,
        };
        let stated = call
            .args
            .first()
            .is_some_and(|argument| matches!(argument, syn::Expr::Lit(syn::ExprLit { lit: syn::Lit::Str(_), .. })));
        let width = match site.bytes(self.text) {
            Some((start, end)) if end - start >= self.named_width => self.named_width,
            _ => self.named_width,
        };
        let site = site.widened(width);
        if !self.written.iter().any(|known| known.0 == site) {
            self.written.push((site, stated));
            if let Some(row) = self.row_of(&callee.path) {
                self.rows.push((site, row));
            }
        }
        if let Some(argument) = call.args.first() {
            if stated {
                return;
            }
            if let Ok(held) = TextRange::between(argument.span().start(), argument.span().end()) {
                if !self.assembled.iter().any(|known| *known == held) {
                    self.assembled.push(held);
                }
            }
        }
    }
}

impl<'ast> Visit<'ast> for Wrapped {
    fn visit_expr_call(&mut self, call: &'ast syn::ExprCall) {
        self.covering(call);
        syn::visit::visit_expr_call(self, call);
    }
}

struct Holding<'a> {
    inner: &'a mut Wrapped,
    attribute: &'a str,
    held: bool,
}

impl<'ast> Visit<'ast> for Holding<'_> {
    fn visit_item(&mut self, item: &'ast syn::Item) {
        let carries = match item {
            syn::Item::Mod(module) => {
                module.attrs.iter().any(|attribute| attribute.path().is_ident(self.attribute))
            }
            syn::Item::Fn(function) => {
                function.attrs.iter().any(|attribute| attribute.path().is_ident(self.attribute))
            }
            _ => false,
        };
        if carries {
            let outside = self.held;
            self.held = true;
            syn::visit::visit_item(self, item);
            self.held = outside;
            return;
        }
        syn::visit::visit_item(self, item);
    }

    fn visit_expr_call(&mut self, call: &'ast syn::ExprCall) {
        if self.held {
            return;
        }
        self.inner.covering(call);
        syn::visit::visit_expr_call(self, call);
    }
}

fn parenthesis_after(path: &syn::Path, text: &str) -> Result<TextRange, String> {
    let end = path.span().end();
    let mut at = 0usize;
    for _ in 1..end.line {
        at += text
            .get(at..)
            .and_then(|rest| rest.find('\n'))
            .ok_or_else(|| "a seam site names a line the text it stands in does not carry".to_string())?
            + 1;
    }
    let opening = text
        .get(at + end.column..)
        .and_then(|rest| rest.find('('))
        .ok_or_else(|| "a call of the shape opens no parenthesis after its name".to_string())?;
    TextRange::between(
        end,
        proc_macro2::LineColumn {
            line: end.line,
            column: end.column + opening + 1,
        },
    )
}

struct Places {
    sites: Vec<(usize, usize, &'static str, usize)>,
}

fn places_of(written: &str, shape: &Surround) -> Option<Places> {
    let file = match syn::parse_file(written) {
        Ok(file) => file,
        Err(error) => {
            let point = error.span().start();
            eprintln!("[lvpa-wrapper] unreadable {} at {}+{}: {}", shape.from, point.line, point.column, error);
            return None;
        }
    };
    places_beside(written, shape, &file, None)
}

fn places_outside(written: &str, shape: &Surround, attribute: &str) -> Option<Places> {
    let file = syn::parse_file(written).ok()?;
    places_beside(written, shape, &file, Some(attribute))
}

fn places_beside(written: &str, shape: &Surround, file: &syn::File, outside: Option<&str>) -> Option<Places> {
    let mut shapes = Wrapped {
        tail: Box::leak(shape.tail().into_boxed_slice()),
        text: Box::leak(written.to_owned().into_boxed_str()),
        named_width: shape.tail().iter().map(|name| name.len()).sum::<usize>() + 3,
        assembled: Vec::new(),
        written: Vec::new(),
        rows: Vec::new(),
    };
    match outside {
        Some(attribute) => {
            let mut held = Holding {
                inner: &mut shapes,
                attribute,
                held: false,
            };
            syn::visit::Visit::visit_file(&mut held, file);
        }
        None => syn::visit::Visit::visit_file(&mut shapes, file),
    }
    if shapes.written.is_empty() {
        return None;
    }
    let mut carried = 0usize;
    let sites: Vec<(usize, usize, &'static str, usize)> = shapes
        .written
        .iter()
        .filter_map(|(place, stated)| match place.bytes(written) {
            Some(held) => {
                carried += 1;
                let entry = match (shape.assembled, stated) {
                    (Some(assembled), false) => assembled,
                    _ => shape.entry(),
                };
                Some((held.0, held.1, entry, place.line() + 1))
            }
            None => None,
        })
        .collect();
    if carried != shapes.written.len() || sites.is_empty() {
        return None;
    }
    Some(Places { sites })
}

fn reads_the_file(source: &str) -> Option<String> {
    let mut written = String::with_capacity(source.len());
    for (at, line) in source.split('\n').enumerate() {
        let last = at + 1 == source.split('\n').count();
        let body = line.strip_suffix('\r').unwrap_or(line);
        match body.strip_suffix('\\') {
            Some(carried) => written.push_str(carried),
            None => written.push_str(body),
        }
        if !(body.ends_with('\\') || last) {
            written.push('\n');
        }
    }
    Some(written)
}

fn byte_of(text: &str, at: usize) -> Option<(usize, usize)> {
    let lines: Vec<&str> = text.split('\n').collect();
    let mut kept = at;
    let mut reached = 0usize;
    for written in lines.iter() {
        let width = written.len() - usize::from(written.ends_with('\\'));
        if kept < width || (kept == width && !written.ends_with('\\')) {
            return Some((reached + kept, width - kept));
        }
        kept = kept.checked_sub(width + 1)?;
        reached += written.len() + 1;
    }
    None
}

fn rewrite(text: &str, places: &Places) -> Option<String> {
    let mut found: Vec<(usize, usize, &'static str)> = places
        .sites
        .iter()
        .map(|(start, end, entry, _)| {
            let (at, _) = byte_of(text, *start)?;
            Some((at, at + (end - start), *entry))
        })
        .collect::<Option<Vec<_>>>()?;
    found.sort_unstable_by_key(|(start, _, _)| *start);
    let mut out = String::with_capacity(text.len() + found.len() * 8);
    let mut reached = 0usize;
    for (start, end, entry) in found {
        if start < reached || start > end || end > text.len() {
                return None;
        }
        out.push_str(text.get(reached..start)?);
        out.push_str(entry);
        reached = end;
    }
    out.push_str(text.get(reached..)?);
    Some(out)
}

pub fn surround(text: &str, shape: &Surround) -> Landed {
    if segments_of(shape.from).is_none() || segments_of(shape.to).is_none() {
        return Landed::AnchorMissing;
    }
    let Some(written) = reads_the_file(text) else {
        return Landed::AnchorMissing;
    };
    let Some(places) = places_of(&written, shape) else {
        return Landed::AnchorMissing;
    };
    let landed = rewrite(text, &places);
    match landed {
        Some(rewritten) => Landed::Rewritten(rewritten),
        None => Landed::AnchorMissing,
    }
}

pub fn surround_outside(text: &str, shape: &Surround, attribute: &str) -> Landed {
    if segments_of(shape.from).is_none() || segments_of(shape.to).is_none() {
        return Landed::AnchorMissing;
    }
    let Some(written) = reads_the_file(text) else {
        return Landed::AnchorMissing;
    };
    let Some(places) = places_outside(&written, shape, attribute) else {
        return Landed::AnchorMissing;
    };
    match rewrite(text, &places) {
        Some(rewritten) => Landed::Rewritten(rewritten),
        None => Landed::AnchorMissing,
    }
}

pub fn rename(text: &str, rename: &Rename) -> Landed {
    let Ok(file) = syn::parse_file(text) else {
        return Landed::NotApplicable;
    };
    let Some(tail) = segments_of(rename.from) else {
        return Landed::AnchorMissing;
    };
    let Some(head) = segments_of(rename.to) else {
        return Landed::AnchorMissing;
    };
    let width = tail.len().saturating_mul(2).saturating_sub(1);
    let mut seats = Sees {
        tail: Box::leak(tail.into_boxed_slice()),
        head: head.last().copied(),
        width,
        written: Vec::new(),
        named: Vec::new(),
    };
    syn::visit::Visit::visit_file(&mut seats, &file);
    let mut spans: Vec<(usize, usize)> = seats.named.iter().filter_map(|one| one.site.bytes(text)).collect();
    if spans.is_empty() {
        return Landed::AnchorMissing;
    }
    spans.sort_unstable();
    spans.dedup();
    let mut out = String::with_capacity(text.len() + spans.len() * rename.to.len());
    let mut cursor = 0usize;
    for (start, end) in spans {
        if start < cursor || start >= end || end > text.len() {
            return Landed::AnchorMissing;
        }
        out.push_str(&text[cursor..start]);
        out.push_str(rename.to.strip_suffix('(').unwrap_or(rename.to));
        cursor = end;
    }
    out.push_str(&text[cursor..]);
    Landed::Rewritten(out)
}

fn segments_of(shape: &str) -> Option<Vec<&str>> {
    let shape = shape.strip_suffix("()").unwrap_or(shape);
    let segments: Vec<&str> = shape.split("::").collect();
    if segments.iter().any(|segment| segment.is_empty()) {
        return None;
    }
    Some(segments)
}

fn path_without_its_arguments(path: &syn::Path) -> Vec<String> {
    path.segments
        .iter()
        .map(|segment| segment.ident.to_string())
        .collect()
}
