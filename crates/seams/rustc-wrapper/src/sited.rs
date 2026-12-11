use std::ops::Range;

/// What a declaration names: a unit a source carries by its own name, never a stretch of that source.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Located {
    Fn,
    Type,
    Field,
    Variant,
    Call,
    Const,
    TraitMethod,
    Use,
    UnitMember,
    TomlKey,
    TsFn,
    TsType,
    TsConst,
    JsonKey,
    JsxElement,
}

impl Located {
    pub fn stated(self) -> &'static str {
        match self {
            Located::Fn => "rs-fn",
            Located::Type => "rs-type",
            Located::Field => "rs-field",
            Located::Variant => "rs-variant",
            Located::Call => "rs-call",
            Located::Const => "rs-const",
            Located::TraitMethod => "rs-trait-method",
            Located::Use => "rs-use",
            Located::UnitMember => "rs-unit-member",
            Located::TomlKey => "toml-key",
            Located::TsFn => "ts-fn",
            Located::TsType => "ts-type",
            Located::TsConst => "ts-const",
            Located::JsonKey => "json-key",
            Located::JsxElement => "jsx-element",
        }
    }
}

/// Why a named unit stands nowhere this source carries: the source carries no such name as a unit of that kind, or it
/// carries the name more than once and a declaration names a unit standing there once.
pub enum Missing {
    Absent { name: String, kind: Located },
    Repeated { name: String, kind: Located, count: usize },
}

impl std::fmt::Display for Missing {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Missing::Absent { name, kind } => write!(formatter, "`{name}` stands as no {} this source carries", kind.stated()),
            Missing::Repeated { name, kind, count } => write!(
                formatter,
                "`{name}` stands as a {} {count} times in this source, and a declaration names a unit standing there once",
                kind.stated()
            ),
        }
    }
}

/// The one place a named unit of a landed source is found: `source` is the text the unit is read off, `name`/`kind` the
/// unit itself, and `host` the unit a member of that kind stands in.
pub fn state_at(source: &str, name: &str, kind: Located, host: Option<&str>) -> Result<Range<usize>, Missing> {
    let held = match kind {
        Located::TomlKey => toml_rows(source, name),
        Located::JsonKey => json_keys(source, name),
        Located::JsxElement => jsx_elements(source, name),
        Located::TsFn | Located::TsType | Located::TsConst => ts_units(source, name, kind),
        Located::UnitMember => host.map_or_else(Vec::new, |host| members_in(source, host, name)),
        Located::Use => use_statements(source, name),
        _ => rust_units(source, name, kind),
    };
    one(held, name, kind)
}

/// The whole of the statement a named unit opens, read off the same parse the unit itself was found by. A unit a source
/// carries is a statement of that source, so the span a seam takes is the statement's and never a stretch of it read by
/// text: the unit is named, the statement is what `syn` says opens it.
pub fn statement_at(source: &str, name: &str, kind: Located) -> Result<Range<usize>, Missing> {
    use syn::spanned::Spanned;
    let Ok(parsed) = syn::parse_file(source) else {
        return Err(Missing::Absent { name: name.to_string(), kind });
    };
    let mut held = Vec::new();
    for item in &parsed.items {
        let opens = match (item, kind) {
            (syn::Item::Fn(function), Located::Fn) if function.sig.ident == name => true,
            (syn::Item::Const(item), Located::Const) if item.ident == name => true,
            (syn::Item::Static(item), Located::Const) if item.ident == name => true,
            (syn::Item::Struct(item), Located::Type) if item.ident == name => true,
            (syn::Item::Enum(item), Located::Type) if item.ident == name => true,
            (syn::Item::Trait(item), Located::Type) if item.ident == name => true,
            (syn::Item::Union(item), Located::Type) if item.ident == name => true,
            (syn::Item::Type(item), Located::Type) if item.ident == name => true,
            _ => false,
        };
        if opens {
            held.push(item.span().byte_range());
        }
    }
    one(held, name, kind)
}

fn one(mut held: Vec<Range<usize>>, name: &str, kind: Located) -> Result<Range<usize>, Missing> {
    match held.len() {
        0 => Err(Missing::Absent { name: name.to_string(), kind }),
        1 => Ok(held.remove(0)),
        count => Err(Missing::Repeated { name: name.to_string(), kind, count }),
    }
}

/// A statement a module writes to introduce a name: the binding it states is the name, and the range is the whole
/// statement, so a seam takes its place and every name the statement introduces with it.
fn use_statements(source: &str, name: &str) -> Vec<Range<usize>> {
    use syn::spanned::Spanned;
    let Ok(parsed) = syn::parse_file(source) else {
        return Vec::new();
    };
    let mut held = Vec::new();
    for item in &parsed.items {
        let syn::Item::Use(statement) = item else { continue };
        if names_in(&statement.tree, name) {
            held.push(statement.span().byte_range());
        }
    }
    held
}

fn names_in(tree: &syn::UseTree, name: &str) -> bool {
    match tree {
        syn::UseTree::Path(path) => path.ident == name || names_in(&path.tree, name),
        syn::UseTree::Name(leaf) => leaf.ident == name,
        syn::UseTree::Rename(leaf) => leaf.ident == name || leaf.rename == name,
        syn::UseTree::Group(group) => group.items.iter().any(|one| names_in(one, name)),
        syn::UseTree::Glob(_) => false,
    }
}

/// The units a member stands in: the function the host names, the type of that name, and the `mod` of that name, whose
/// body is the area of the file it stands in — through it the file's own items are the members the host carries. A host
/// read off a unit's own name stands once inside another, so the owners kept are the ones that stand in no other owner
/// of this set: one name inside a `mod` and inside the type that name is reads as one member, off the outer unit.
fn owners_of(source: &str, host: &str) -> Vec<Range<usize>> {
    let mut held = rust_units(source, host, Located::Fn);
    held.extend(rust_units(source, host, Located::Type));
    for read in rust_units(source, host, Located::Fn) {
        let Some(body) = module_body(source, read.start) else { continue };
        held.push(body);
    }
    held.sort_by_key(|one| (one.start, std::cmp::Reverse(one.end)));
    held.dedup();
    held.iter()
        .copied()
        .filter(|one| {
            !held.iter().any(|other| {
                other.start <= one.start && one.end <= other.end && (other.start, other.end) != (one.start, one.end)
            })
        })
        .collect()
}

fn module_body(source: &str, name: usize) -> Option<Range<usize>> {
    let head = source[..name].rfind('\n').map_or(0, |at| at + 1);
    let opens = source[head..].find('{').map(|at| head + at)?;
    source[head..opens]
        .split_whitespace()
        .last()
        .filter(|word| matches!(*word, "mod" | "namespace"))
        .map(|_| {
            let mut depth = 0usize;
            for (at, character) in source[opens..].char_indices() {
                match character {
                    '{' => depth += 1,
                    '}' => {
                        depth -= 1;
                        if depth == 0 {
                            return opens..opens + at + 1;
                        }
                    }
                    _ => {}
                }
            }
            opens..source.len()
        })
}

/// A member stands once inside the named unit it belongs to: the unit stands once, and the range is the member alone, so
/// the text a seam states takes the member's place and not the unit's.
fn members_in(source: &str, host: &str, name: &str) -> Vec<Range<usize>> {
    let owners = owners_of(source, host);
    let mut held = Vec::new();
    for owner in owners {
        let inner = &source[owner.start..owner.end];
        for reading in readings(inner, name) {
            held.push(owner.start + reading.start..owner.start + reading.end);
        }
    }
    held
}

fn readings(text: &str, name: &str) -> Vec<Range<usize>> {
    let mut held = Vec::new();
    let mut from = 0;
    while let Some(found) = text[from..].find(name) {
        let at = from + found;
        let before = text[..at].chars().next_back();
        let after = text[at + name.len()..].chars().next();
        let whole = |one: Option<char>| !matches!(one, Some(c) if c.is_alphanumeric() || c == '_');
        if whole(before) && whole(after) {
            held.push(at..at + name.len());
        }
        from = at + name.len();
    }
    held
}

fn rust_units(source: &str, name: &str, kind: Located) -> Vec<Range<usize>> {
    let Ok(parsed) = syn::parse_file(source) else {
        return Vec::new();
    };
    let mut held = Vec::new();
    walk_items(&parsed.items, name, kind, &mut held);
    held
}

fn walk_items(items: &[syn::Item], name: &str, kind: Located, held: &mut Vec<Range<usize>>) {
    use syn::spanned::Spanned;
    for item in items {
        match item {
            syn::Item::Fn(function) if kind == Located::Fn && function.sig.ident == name => {
                held.push(function.sig.ident.span().byte_range());
            }
            syn::Item::Const(item) if kind == Located::Const && item.ident == name => {
                held.push(item.ident.span().byte_range());
            }
            syn::Item::Static(item) if kind == Located::Const && item.ident == name => {
                held.push(item.ident.span().byte_range());
            }
            syn::Item::Struct(item) if kind == Located::Type && item.ident == name => {
                held.push(item.ident.span().byte_range());
            }
            syn::Item::Enum(item) if kind == Located::Type && item.ident == name => {
                held.push(item.ident.span().byte_range());
            }
            syn::Item::Trait(item) if kind == Located::Type && item.ident == name => {
                held.push(item.ident.span().byte_range());
            }
            syn::Item::Union(item) if kind == Located::Type && item.ident == name => {
                held.push(item.ident.span().byte_range());
            }
            syn::Item::Type(item) if kind == Located::Type && item.ident == name => {
                held.push(item.ident.span().byte_range());
            }
            syn::Item::Fn(function) if kind == Located::Call => walk_stmts(&function.block.stmts, name, kind, held),
            syn::Item::Impl(block) if kind == Located::Call => {
                walk_items(&block.items, name, kind, held);
            }
            syn::Item::Enum(item) if kind == Located::Variant => {
                for variant in &item.variants {
                    if variant.ident == name {
                        held.push(variant.ident.span().byte_range());
                    }
                }
            }
            syn::Item::Struct(item) if kind == Located::Field => {
                for field in &item.fields {
                    if let Some(ident) = &field.ident {
                        if ident == name {
                            held.push(ident.span().byte_range());
                        }
                    }
                }
            }
            syn::Item::Trait(item) if kind == Located::TraitMethod => {
                for member in &item.items {
                    if let syn::TraitItem::Fn(function) = member {
                        if function.sig.ident == name {
                            held.push(function.sig.ident.span().byte_range());
                        }
                    }
                }
            }
            syn::Item::Impl(block) if kind == Located::TraitMethod => {
                for member in &block.items {
                    if let syn::ImplItem::Fn(function) = member {
                        if function.sig.ident == name {
                            held.push(function.sig.ident.span().byte_range());
                        }
                    }
                }
            }
            syn::Item::Mod(module) => {
                if let Some((_, inner)) = &module.content {
                    walk_items(inner, name, kind, held);
                }
            }
            syn::Item::Trait(item) => walk_items(&item.items, name, kind, held),
            _ => {}
        }
    }
}

fn walk_stmts(stmts: &[syn::Stmt], name: &str, kind: Located, held: &mut Vec<Range<usize>>) {
    use syn::spanned::Spanned;
    for statement in stmts {
        let expression = match statement {
            syn::Stmt::Expr(expression, _) => Some(expression),
            syn::Stmt::Local(local) => local.init.as_ref().map(|init| &init.expr),
            _ => None,
        };
        let Some(expression) = expression else { continue };
        if let syn::Expr::Call(call) = expression {
            if let syn::Expr::Path(path) = call.func.as_ref() {
                if let Some(segment) = path.path.segments.last() {
                    if segment.ident == name {
                        held.push(segment.ident.span().byte_range());
                    }
                }
            }
            for argument in &call.args {
                walk_expression(argument, name, kind, held);
            }
        }
        if let syn::Expr::MethodCall(call) = expression {
            if call.method == name {
                held.push(call.method.span().byte_range());
            }
        }
    }
}

fn walk_expression(expression: &syn::Expr, name: &str, kind: Located, held: &mut Vec<Range<usize>>) {
    use syn::spanned::Spanned;
    match expression {
        syn::Expr::Call(call) => {
            if let syn::Expr::Path(path) = call.func.as_ref() {
                if let Some(segment) = path.path.segments.last() {
                    if segment.ident == name {
                        held.push(segment.ident.span().byte_range());
                    }
                }
            }
            for argument in &call.args {
                walk_expression(argument, name, kind, held);
            }
        }
        syn::Expr::MethodCall(call) => {
            if call.method == name {
                held.push(call.method.span().byte_range());
            }
            walk_expression(&call.receiver, name, kind, held);
        }
        syn::Expr::Block(block) => walk_stmts(&block.block.stmts, name, kind, held),
        syn::Expr::Match(one) => {
            for arm in &one.arms {
                walk_expression(&arm.body, name, kind, held);
            }
        }
        syn::Expr::If(one) => {
            walk_expression(&one.cond, name, kind, held);
            walk_stmts(&one.then_branch.stmts, name, kind, held);
            if let Some((_, otherwise)) = &one.else_branch {
                walk_expression(otherwise, name, kind, held);
            }
        }
        syn::Expr::ForLoop(one) => {
            walk_expression(&one.expr, name, kind, held);
            walk_stmts(&one.body.stmts, name, kind, held);
        }
        syn::Expr::Closure(one) => walk_expression(&one.body, name, kind, held),
        syn::Expr::Try(one) => walk_expression(&one.expr, name, kind, held),
        syn::Expr::Await(one) => walk_expression(&one.base, name, kind, held),
        syn::Expr::Paren(one) => walk_expression(&one.expr, name, kind, held),
        _ => {}
    }
}

fn toml_rows(source: &str, name: &str) -> Vec<Range<usize>> {
    let mut held = Vec::new();
    let mut at = 0;
    for line in source.split_inclusive('\n') {
        let body = line.trim_end_matches(['\n', '\r']);
        let trimmed = body.trim_start();
        let key = if trimmed.starts_with('[') {
            trimmed
                .trim_matches(|character| character == '[' || character == ']')
                .trim()
                .rsplit('.')
                .next()
                .unwrap_or("")
                .trim()
        } else {
            trimmed.split('=').next().unwrap_or("").trim()
        };
        let key = key.trim_matches(|character| character == '"' || character == '\'');
        if key == name {
            held.push(at..at + body.len());
        }
        at += line.len();
    }
    held
}

fn json_keys(source: &str, name: &str) -> Vec<Range<usize>> {
    let mut held = Vec::new();
    let quoted = format!("\"{name}\"");
    let mut from = 0;
    while let Some(found) = source[from..].find(&quoted) {
        let start = from + found;
        let rest = source[start + quoted.len()..].trim_start();
        if rest.starts_with(':') {
            held.push(start..start + quoted.len());
        }
        from = start + quoted.len();
    }
    held
}

fn jsx_elements(source: &str, name: &str) -> Vec<Range<usize>> {
    let mut held = Vec::new();
    for open in ['<', '/'] {
        let spelled = format!("{open}{name}");
        let mut from = 0;
        while let Some(found) = source[from..].find(&spelled) {
            let start = from + found;
            from = start + spelled.len();
            let rest = &source[from..];
            let boundary = rest.starts_with(char::is_whitespace) || rest.starts_with('>') || rest.starts_with('/');
            if boundary {
                held.push(start..start + spelled.len());
            }
        }
    }
    held
}

fn ts_units(source: &str, name: &str, kind: Located) -> Vec<Range<usize>> {
    let leads: &[&str] = match kind {
        Located::TsFn => &["function ", "async function ", "export function ", "export async function ", "export default function ", "const ", "export const "],
        Located::TsType => &["type ", "interface ", "enum ", "class ", "export type ", "export interface ", "export enum ", "export class "],
        _ => &["const ", "let ", "var ", "export const ", "export let ", "export var "],
    };
    let mut held = Vec::new();
    for lead in leads {
        let spelled = format!("{lead}{name}");
        let mut from = 0;
        while let Some(found) = source[from..].find(&spelled) {
            let start = from + found;
            from = start + spelled.len();
            let before = source[..start].chars().next_back();
            if matches!(before, Some(one) if one.is_alphanumeric() || one == '_' || one == '$') {
                continue;
            }
            let rest = &source[from..];
            if !rest.starts_with(|one: char| !one.is_alphanumeric() && one != '_' && one != '$') {
                continue;
            }
            held.push(start + lead.len()..start + spelled.len());
        }
    }
    held
}
