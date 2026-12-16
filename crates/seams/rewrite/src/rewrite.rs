use std::fs;
use std::ops::Range;
use std::path::Path;

use proc_macro2::{Delimiter, TokenStream, TokenTree};
use quote::ToTokens;
use syn::spanned::Spanned;
use syn::visit::Visit;
use syn::{Block, Expr, ImplItem, Item, Stmt, TraitItem};

pub struct Seam {
    pub file: String,
    pub function: Option<String>,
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
        let (range, carry) = edit(standing, seam).map_err(|error| format!("{}: {error}", file.display()))?;
        let written = reindent(written_of(seam), &carry);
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
    apply_seams(root, seams, |one| &one.file, |text, one| locate(text, one.function.as_deref(), &one.head), |one| &one.replacement)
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

fn attribute(held: &[Atom], at: usize) -> Option<usize> {
    let mut cursor = at;
    if matches!(held.get(cursor), Some(Atom::Punct('!', _))) {
        cursor += 1;
    }
    if !matches!(held.get(cursor), Some(Atom::Punct('#', _)))
        || !matches!(held.get(cursor + 1), Some(Atom::Open(Delimiter::Bracket)))
    {
        return None;
    }
    cursor += 1;
    let mut depth = 0usize;
    while let Some(atom) = held.get(cursor) {
        match atom {
            Atom::Open(Delimiter::Bracket) => depth += 1,
            Atom::Close(Delimiter::Bracket) if depth > 0 => {
                depth -= 1;
                if depth == 0 {
                    return Some(cursor + 1);
                }
            }
            _ => {}
        }
        cursor += 1;
    }
    None
}

fn trunk(held: &[Atom]) -> Range<usize> {
    let mut at = 0usize;
    while let Some(next) = attribute(held, at) {
        at = next;
    }
    let mut end = held.len();
    while end > at && matches!(held.get(end - 1), Some(Atom::Punct(';', _)) | Some(Atom::Close(Delimiter::Brace))) {
        end -= 1;
    }
    at..end
}

pub fn indent(text: &str) -> String {
    text[..text
        .char_indices()
        .find_map(|(at, one)| (one != ' ' && one != '\t').then_some(at))
        .unwrap_or(text.len())]
    .to_string()
}

fn within(text: &str, body: &Block, function: &str, kind: &Anchor, head: &str) -> Result<Option<Range<usize>>, String> {
    let stated = kind.tokens();
    let mut collected = Body { held: Vec::new() };
    collected.visit_block(body);
    let mut ranges = collected.held;
    ranges.sort_by_key(|range| range.start);
    ranges.dedup();
    let mut found = Vec::new();
    for range in &ranges {
        let Ok(held) = kind.parse(&text[range.clone()]) else {
            continue;
        };
        if same(&held[trunk(&held)], &stated[trunk(&stated)]) {
            found.push(range.clone());
        }
    }
    match found.as_slice() {
        [one] => Ok(Some(one.clone())),
        [] => Ok(None),
        many => Err(format!("`fn {function}` holds {} elements stating `{head}`", many.len())),
    }
}

pub fn locate(text: &str, function: Option<&str>, head: &str) -> Result<(Range<usize>, String), String> {
    let file = syn::parse_file(text).map_err(|error| format!("this file parses as no Rust ({error})"))?;
    let kind = anchor(head)?;
    if let Some(function) = function {
        let mut bodies = Vec::new();
        scan(&file.items, function, &mut bodies);
        let body = match bodies.as_slice() {
            [one] => one.clone(),
            [] => return Err(format!("no `fn {function}` stands in this file")),
            many => return Err(format!("{} `fn {function}` items stand in this file", many.len())),
        };
        return match within(text, &body, function, &kind, head)? {
            Some(one) => Ok(indented(text, one)),
            None => {
                if let Some(range) = whole(text, &file, &kind, head)? {
                    return Ok(indented(text, range));
                }
                Err(format!("`fn {function}` holds no element stating `{head}`"))
            }
        };
    }
    if let Some(range) = whole(text, &file, &kind, head)? {
        return Ok(indented(text, range));
    }
    Err(format!("this file holds no item stating `{head}`"))
}

enum Anchor {
    Item(Item),
    Stmt(Stmt),
    Expr(Expr),
}

impl Anchor {
    fn parse(&self, text: &str) -> Result<Vec<Atom>, String> {
        let held = match self {
            Anchor::Item(_) => sequence(parse_str::<Item>(text)?.to_token_stream()),
            Anchor::Stmt(_) => sequence(parse_str::<Stmt>(text)?.to_token_stream()),
            Anchor::Expr(_) => sequence(parse_str::<Expr>(text)?.to_token_stream()),
        };
        Ok(held)
    }

    fn tokens(&self) -> Vec<Atom> {
        match self {
            Anchor::Item(one) => sequence(one.to_token_stream()),
            Anchor::Stmt(one) => sequence(one.to_token_stream()),
            Anchor::Expr(one) => sequence(one.to_token_stream()),
        }
    }
}

fn parse_str<T: syn::parse::Parse>(text: &str) -> Result<T, String> {
    syn::parse_str::<T>(text).map_err(|error| error.to_string())
}

fn anchor(head: &str) -> Result<Anchor, String> {
    if let Ok(one) = parse_str::<Item>(head) {
        return Ok(Anchor::Item(one));
    }
    if let Ok(one) = parse_str::<Stmt>(head) {
        return Ok(Anchor::Stmt(one));
    }
    if let Ok(one) = parse_str::<Expr>(head) {
        return Ok(Anchor::Expr(one));
    }
    Err(format!("`{head}` stands as no item, no statement and no expression"))
}

fn indented(text: &str, range: Range<usize>) -> (Range<usize>, String) {
    let line = text[..range.start].rfind('\n').map_or(0, |at| at + 1);
    let leading = indent(&text[line..range.start]);
    (range, leading)
}

fn whole(text: &str, file: &syn::File, kind: &Anchor, head: &str) -> Result<Option<Range<usize>>, String> {
    let Anchor::Item(_) = kind else {
        return Err(format!("`{head}` stands as no item"));
    };
    let stated = kind.tokens();
    let stated = &stated[trunk(&stated)];
    let mut found = Vec::new();
    for range in declared(file) {
        let Ok(held) = kind.parse(&text[range.clone()]) else {
            continue;
        };
        if same(&held[trunk(&held)], stated) {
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
