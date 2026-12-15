use std::fs;
use std::ops::Range;
use std::path::Path;

use proc_macro2::{Delimiter, TokenStream, TokenTree};
use quote::ToTokens;
use syn::spanned::Spanned;
use syn::visit::Visit;
use syn::{Block, ImplItem, Item, Stmt, TraitItem};

pub struct Seam {
    pub file: String,
    pub function: String,
    pub head: String,
    pub replacement: String,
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
        let (mut range, indent) = edit(standing, seam).map_err(|error| format!("{}: {error}", file.display()))?;
        let written = reindent(written_of(seam), &indent);
        if written.is_empty() {
            range = row(standing, range);
        }
        let mut out = String::with_capacity(standing.len() + written.len());
        out.push_str(&standing[..range.start]);
        out.push_str(&written);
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
    apply_seams(root, seams, |one| &one.file, |text, one| locate(text, &one.function, &one.head), |one| &one.replacement)
}

fn scan(items: &[Item], name: &str, held: &mut Vec<Block>) {
    for item in items {
        match item {
            Item::Fn(item) if item.sig.ident == name => held.push((*item.block).clone()),
            Item::Mod(item) => {
                if let Some((_, items)) = &item.content {
                    scan(items, name, held);
                }
            }
            Item::Impl(item) => {
                for member in &item.items {
                    if let ImplItem::Fn(member) = member {
                        if member.sig.ident == name {
                            held.push(member.block.clone());
                        }
                    }
                }
            }
            Item::Trait(item) => {
                for member in &item.items {
                    if let TraitItem::Fn(member) = member {
                        if member.sig.ident == name {
                            if let Some(block) = &member.default {
                                held.push(block.clone());
                            }
                        }
                    }
                }
            }
            _ => {}
        }
    }
}

struct Body {
    held: Vec<Range<usize>>,
}

impl<'ast> Visit<'ast> for Body {
    fn visit_stmt(&mut self, stmt: &'ast Stmt) {
        self.held.push(stmt.span().byte_range());
        syn::visit::visit_stmt(self, stmt);
    }
}

struct Declared {
    held: Vec<Range<usize>>,
}

impl<'ast> Visit<'ast> for Declared {
    fn visit_item(&mut self, item: &'ast Item) {
        self.held.push(item.span().byte_range());
        syn::visit::visit_item(self, item);
    }
}

enum Atom {
    Ident(String),
    Punct(char, proc_macro2::Spacing),
    Literal(String),
    Open(Delimiter),
    Close(Delimiter),
}

fn atoms(stream: TokenStream, held: &mut Vec<Atom>) {
    for node in stream {
        match node {
            TokenTree::Group(group) => {
                held.push(Atom::Open(group.delimiter()));
                atoms(group.stream(), held);
                held.push(Atom::Close(group.delimiter()));
            }
            TokenTree::Ident(one) => held.push(Atom::Ident(one.to_string())),
            TokenTree::Punct(one) => held.push(Atom::Punct(one.as_char(), one.spacing())),
            TokenTree::Literal(one) => held.push(Atom::Literal(one.to_string())),
        }
    }
}

fn sequence(stream: TokenStream) -> Vec<Atom> {
    let mut held = Vec::new();
    atoms(stream, &mut held);
    held
}

fn same(one: &[Atom], other: &[Atom]) -> bool {
    one.len() == other.len()
        && one.iter().zip(other.iter()).all(|(left, right)| match (left, right) {
            (Atom::Ident(left), Atom::Ident(right)) => left == right,
            (Atom::Punct(left, left_gap), Atom::Punct(right, right_gap)) => left == right && left_gap == right_gap,
            (Atom::Literal(left), Atom::Literal(right)) => left == right,
            (Atom::Open(left), Atom::Open(right)) => left == right,
            (Atom::Close(left), Atom::Close(right)) => left == right,
            _ => false,
        })
}

fn trunk(mut held: Vec<Atom>) -> Vec<Atom> {
    let mut at = 0usize;
    while at + 2 < held.len() {
        if matches!(held[at], Atom::Punct('#', _)) && matches!(held[at + 1], Atom::Open(Delimiter::Bracket)) {
            at += 2;
            continue;
        }
        break;
    }
    held.drain(0..at);
    while matches!(held.last(), Some(Atom::Punct(';', _)) | Some(Atom::Close(Delimiter::Brace))) {
        held.pop();
    }
    held
}

pub fn locate(text: &str, function: &str, head: &str) -> Result<(Range<usize>, String), String> {
    let Some(stated) = head_of(head) else {
        return Err("a card entry states no statement head".to_string());
    };
    let file = syn::parse_file(text).map_err(|error| format!("this file parses as no Rust ({error})"))?;
    let mut ranges = Vec::new();
    if !function.is_empty() {
        let mut bodies = Vec::new();
        scan(&file.items, function, &mut bodies);
        let body = match bodies.as_slice() {
            [one] => one.clone(),
            [] => return Err(format!("no `fn {function}` stands in this file")),
            many => return Err(format!("{} `fn {function}` items stand in this file", many.len())),
        };
        let mut collected = Body { held: Vec::new() };
        collected.visit_block(&body);
        ranges = collected.held;
        ranges.sort_by_key(|range| range.start);
        ranges.dedup();
    }
    let mut found = Vec::new();
    for range in &ranges {
        let Ok(one) = syn::parse_str::<Stmt>(&text[range.clone()]) else {
            continue;
        };
        if same(&sequence(one.to_token_stream()), &stated) {
            found.push(range.clone());
        }
    }
    match found.as_slice() {
        [one] => return Ok(indented(text, one.clone())),
        [] => {}
        many => return Err(format!("`fn {function}` holds {} statements stating `{head}`", many.len())),
    }
    match whole(text, &file, head)? {
        Some(range) => Ok(indented(text, range)),
        None if function.is_empty() => Err(format!("this file holds no statement stating `{head}`")),
        None => Err(format!("`fn {function}` holds no statement stating `{head}`")),
    }
}

fn head_of(head: &str) -> Option<Vec<Atom>> {
    let stated = syn::parse_str::<Stmt>(head).ok()?;
    let stated = sequence(stated.to_token_stream());
    if stated.is_empty() {
        return None;
    }
    Some(stated)
}

fn row(text: &str, range: Range<usize>) -> Range<usize> {
    let line = text[..range.start].rfind('\n').map_or(0, |at| at + 1);
    let blank = text[line..range.start].chars().all(|one| one == ' ' || one == '\t');
    let from = if blank { line } else { range.start };
    let bytes = text.as_bytes();
    let mut to = range.end;
    if blank {
        if bytes.get(to) == Some(&b'\r') {
            to += 1;
        }
        if bytes.get(to) == Some(&b'\n') {
            to += 1;
        }
    }
    from..to
}

fn indented(text: &str, range: Range<usize>) -> (Range<usize>, String) {
    let line = text[..range.start].rfind('\n').map_or(0, |at| at + 1);
    let indent: String = text[line..range.start].chars().take_while(|one| *one == ' ' || *one == '\t').collect();
    (range, indent)
}

fn whole(text: &str, file: &syn::File, head: &str) -> Result<Option<Range<usize>>, String> {
    let Ok(item) = syn::parse_str::<Item>(head) else {
        return Ok(None);
    };
    let stated = trunk(sequence(item.to_token_stream()));
    let mut found = Vec::new();
    for range in declared(file) {
        let Ok(one) = syn::parse_str::<Item>(&text[range.clone()]) else {
            continue;
        };
        if same(&trunk(sequence(one.to_token_stream())), &stated) {
            found.push(range);
        }
    }
    match found.as_slice() {
        [one] => Ok(Some(one.clone())),
        [] => Ok(None),
        many => Err(format!("this file declares {} items stating `{head}`", many.len())),
    }
}

fn declared(file: &syn::File) -> Vec<Range<usize>> {
    let mut declared = Declared { held: Vec::new() };
    declared.visit_file(file);
    declared.held.sort_by_key(|range| range.start);
    declared.held.dedup();
    declared.held
}

pub fn reindent(replacement: &str, indent: &str) -> String {
    let mut lines = replacement.lines();
    let mut written = lines.next().map_or_else(String::new, |first| format!("{indent}{}", first.trim_start()));
    for line in lines {
        written.push('\n');
        if !line.trim().is_empty() {
            written.push_str(indent);
            written.push_str(line);
        }
    }
    written
}
