use std::fs;
use std::ops::Range;
use std::path::Path;

use proc_macro2::{Delimiter, TokenStream, TokenTree};
use quote::ToTokens;
use syn::spanned::Spanned;
use syn::{
    Block, Expr, ExprAsync, ExprBlock, ExprClosure, ExprConst, ExprForLoop, ExprIf, ExprLoop, ExprMatch, ExprTryBlock,
    ExprUnsafe, ExprWhile, ImplItem, Item, Stmt, TraitItem,
};

pub struct Seam {
    pub file: String,
    pub function: String,
    pub head: String,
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

fn statements(block: &Block, held: &mut Vec<Range<usize>>, deeper: &mut Vec<Block>) {
    for stmt in &block.stmts {
        held.push(stmt.span().byte_range());
        match stmt {
            Stmt::Local(local) => {
                if let Some(init) = &local.init {
                    inner_expr(&init.expr, held, deeper);
                    if let Some((_, diverged)) = &init.diverge {
                        inner_expr(diverged, held, deeper);
                    }
                }
            }
            Stmt::Expr(expr, _) => inner_expr(expr, held, deeper),
            Stmt::Item(item) => inner_item(item, held, deeper),
            Stmt::Macro(_) => {}
        }
    }
}

fn inner_item(item: &Item, held: &mut Vec<Range<usize>>, deeper: &mut Vec<Block>) {
    match item {
        Item::Fn(item) => statements(&item.block, held, deeper),
        Item::Mod(item) => {
            if let Some((_, items)) = &item.content {
                for inner in items {
                    inner_item(inner, held, deeper);
                }
            }
        }
        Item::Impl(item) => {
            for member in &item.items {
                if let ImplItem::Fn(member) = member {
                    statements(&member.block, held, deeper);
                }
            }
        }
        Item::Trait(item) => {
            for member in &item.items {
                if let TraitItem::Fn(member) = member {
                    if let Some(block) = &member.default {
                        statements(block, held, deeper);
                    }
                }
            }
        }
        _ => {}
    }
}

fn inner_expr(expr: &Expr, held: &mut Vec<Range<usize>>, deeper: &mut Vec<Block>) {
    match expr {
        Expr::Block(ExprBlock { block, .. })
        | Expr::Unsafe(ExprUnsafe { block, .. })
        | Expr::Async(ExprAsync { block, .. })
        | Expr::Const(ExprConst { block, .. })
        | Expr::TryBlock(ExprTryBlock { block, .. })
        | Expr::Loop(ExprLoop { body: block, .. })
        | Expr::While(ExprWhile { body: block, .. })
        | Expr::ForLoop(ExprForLoop { body: block, .. }) => deeper.push(block.clone()),
        Expr::If(ExprIf { cond, then_branch, else_branch, .. }) => {
            inner_expr(cond, held, deeper);
            deeper.push(then_branch.clone());
            if let Some((_, otherwise)) = else_branch {
                inner_expr(otherwise, held, deeper);
            }
        }
        Expr::Closure(ExprClosure { body, .. }) => inner_expr(body, held, deeper),
        Expr::Match(ExprMatch { expr, arms, .. }) => {
            inner_expr(expr, held, deeper);
            for arm in arms {
                inner_expr(&arm.body, held, deeper);
            }
        }
        _ => {}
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
    let mut ranges = Vec::new();
    let mut pending = vec![body];
    while let Some(block) = pending.pop() {
        let mut deeper = Vec::new();
        statements(&block, &mut ranges, &mut deeper);
        pending.extend(deeper);
    }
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
    let mut opened: Vec<std::path::PathBuf> = Vec::new();
    let mut texts: Vec<String> = Vec::new();
    for seam in seams {
        let file = root.join(&seam.file);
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
        let (range, indent) =
            locate(standing, &seam.function, &seam.head).map_err(|error| format!("{}: {error}", file.display()))?;
        let written = reindent(&seam.replacement, &indent);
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
