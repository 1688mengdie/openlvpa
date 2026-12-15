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

pub struct ScriptSeam {
    pub file: String,
    pub opening: String,
    pub key: String,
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
        let (range, indent) = edit(standing, seam).map_err(|error| format!("{}: {error}", file.display()))?;
        let written = reindent(written_of(seam), &indent);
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

pub fn apply_scripts(root: &Path, seams: &[ScriptSeam]) -> Result<(), String> {
    apply_seams(root, seams, |one| &one.file, |text, one| locate_in(text, &one.opening, &one.key), |one| &one.replacement)
}

pub struct ScriptSeam {
    pub file: String,
    pub opening: String,
    pub key: String,
    pub replacement: String,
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

struct Collector {
    held: Vec<Range<usize>>,
}

impl<'ast> Visit<'ast> for Collector {
    fn visit_stmt(&mut self, stmt: &'ast Stmt) {
        self.held.push(stmt.span().byte_range());
        syn::visit::visit_stmt(self, stmt);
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

pub fn locate(text: &str, function: &str, head: &str) -> Result<(Range<usize>, String), String> {
    let file = syn::parse_file(text).map_err(|error| format!("this file parses as no Rust ({error})"))?;
    let wanted = syn::parse_str::<Stmt>(head).map_err(|error| format!("`{head}` states no statement ({error})"))?;
    let wanted = sequence(wanted.to_token_stream());
    if wanted.is_empty() {
        return Err(format!("`{head}` states no statement"));
    }
    let mut bodies = Vec::new();
    scan(&file.items, function, &mut bodies);
    let body = match bodies.as_slice() {
        [one] => one.clone(),
        [] => return Err(format!("no `fn {function}` stands in this file")),
        many => return Err(format!("{} `fn {function}` items stand in this file", many.len())),
    };
    let mut collector = Collector { held: Vec::new() };
    collector.visit_block(&body);
    let mut ranges = collector.held;
    ranges.sort_by_key(|range| range.start);
    ranges.dedup();
    let mut found = Vec::new();
    for range in &ranges {
        let Ok(one) = syn::parse_str::<Stmt>(&text[range.clone()]) else {
            continue;
        };
        if same(&sequence(one.to_token_stream()), &wanted) {
            found.push(range.clone());
        }
    }
    let range = match found.as_slice() {
        [one] => one.clone(),
        [] => return Err(format!("`fn {function}` holds no statement stating `{head}`")),
        many => return Err(format!("`fn {function}` holds {} statements stating `{head}`", many.len())),
    };
    let line = text[..range.start].rfind('\n').map_or(0, |at| at + 1);
    let indent: String = text[line..range.start].chars().take_while(|one| *one == ' ' || *one == '\t').collect();
    Ok((range, indent))
}

pub fn locate_in(text: &str, opening: &str, key: &str) -> Result<(Range<usize>, String), String> {
    let mut at = 0;
    let mut found: Vec<Range<usize>> = Vec::new();
    while let Some(offset) = text[at..].find(opening) {
        let start = at + offset;
        at = start + opening.len();
        if text[..start].chars().next_back().is_some_and(|one| one.is_alphanumeric() || one == '_') {
            continue;
        }
        let after = start + opening.len();
        let rest = text[after..].trim_start();
        let Some(named) = rest.strip_prefix(key) else {
            continue;
        };
        let Some(tail) = named.trim_start().strip_prefix(':') else {
            continue;
        };
        found.push(start..after + (rest.len() - tail.len()) + 1);
    }
    let range = match found.as_slice() {
        [one] => one.clone(),
        [] => return Err(format!("no file states `{opening}{key}:`")),
        many => return Err(format!("a file states {} keys `{opening}{key}:`", many.len())),
    };
    let line = text[..range.start].rfind('\n').map_or(0, |at| at + 1);
    let indent: String = text[line..range.start].chars().take_while(|one| *one == ' ' || *one == '\t').collect();
    Ok((range, indent))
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

pub fn apply(root: &Path, seams: &[Seam]) -> Result<(), String> {
    apply_seams(root, seams, |one| &one.file, |text, one| locate(text, &one.function, &one.head), |one| &one.replacement)
}

pub fn apply_scripts(root: &Path, seams: &[ScriptSeam]) -> Result<(), String> {
    apply_seams(root, seams, |one| &one.file, |text, one| locate_in(text, &one.opening, &one.key), |one| &one.replacement)
}
