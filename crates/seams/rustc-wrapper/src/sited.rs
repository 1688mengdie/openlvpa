use std::ops::Range;

/// What a declaration names: a unit a source carries by its own name, never a stretch of that source.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Located {
    Fn,
    Type,
    Field,
    Variant,
    Call,
    TomlKey,
    TsFn,
    TsType,
    JsonKey,
    JsxElement,
    UnitMember,
    Use,
    Path,
    Filename,
}

impl Located {
    pub fn stated(self) -> &'static str {
        match self {
            Located::Fn => "fn",
            Located::Type => "type",
            Located::Field => "field",
            Located::Variant => "variant",
            Located::Call => "call",
            Located::TomlKey => "toml-key",
            Located::TsFn => "ts-fn",
            Located::TsType => "ts-type",
            Located::JsonKey => "json-key",
            Located::JsxElement => "jsx-element",
            Located::UnitMember => "unit-member",
            Located::Use => "rs-use",
            Located::Path => "path",
            Located::Filename => "filename",
        }
    }
}

/// Why a named unit stands nowhere this source reads: the source carries no such name as a unit of that kind, or it
/// carries the name twice.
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

/// The one place a named unit of a landed source is found: `seed` is the text a declaration lays there, `source` the
/// text the unit is read off, `name`/`kind` the unit itself, and `host` the unit a member of that kind stands in.
pub fn state_at(seed: &str, source: &str, name: &str, kind: Located, host: Option<&str>) -> Result<Range<usize>, Missing> {
    let _ = seed;
    let held = match kind {
        Located::Path | Located::Filename => Vec::new(),
        Located::TomlKey => toml_rows(source, name),
        Located::JsonKey => json_keys(source, name),
        Located::JsxElement => jsx_elements(source, name),
        Located::TsFn | Located::TsType => ts_units(source, name),
        Located::UnitMember => host.map_or_else(Vec::new, |host| members_in(source, host, name)),
        Located::Use => use_statements(source, name),
        _ => rust_units(source, name, kind),
    };
    match held.len() {
        0 => Err(Missing::Absent { name: name.to_string(), kind }),
        1 => Ok(held.remove(0)),
        count => Err(Missing::Repeated { name: name.to_string(), kind, count }),
    }
}

/// A statement a module writes to introduce a name: the binding it states is the name, and the range is the whole
/// statement, so a seam takes its place and every name the statement introduces with it.
fn use_statements(source: &str, name: &str) -> Vec<Range<usize>> {
    let Ok(parsed) = syn::parse_file(source) else {
        return Vec::new();
    };
    let mut held = Vec::new();
    for item in &parsed.items {
        let syn::Item::Use(statement) = item else { continue };
        if !names_in(&statement.tree, name) {
            continue;
        }
        held.push(statement.span().byte_range());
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

/// A member stands once inside the named unit it belongs to: the unit carries exactly the one reading of its own name,
/// and the range is the member alone, so the text a seam states takes the member's place and not the unit's.
fn members_in(source: &str, host: &str, name: &str) -> Vec<Range<usize>> {
    let mut owners = rust_units(source, host, Located::Fn);
    owners.extend(rust_units(source, host, Located::Type));
    let mut held = Vec::new();
    for owner in owners {
        let inner = &source[owner.clone()];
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
    walk_items(&parsed.items, None, name, kind, &mut held);
    held
}

fn walk_items(items: &[syn::Item], owner: Option<&str>, name: &str, kind: Located, held: &mut Vec<Range<usize>>) {
    for item in items {
        match item {
            syn::Item::Impl(block) if matches!(kind, Located::Fn) => {
                let stated = match &block.self_ty {
                    syn::Type::Path(path) => path.path.segments.last().map(|one| one.ident.to_string()),
                    _ => None,
                };
                walk_items(&block.items, stated.as_deref(), name, kind, held);
            }
            syn::Item::Fn(function) if matches!(kind, Located::Fn) && function.sig.ident == name => {
                if owner.map_or(true, |stated| stated == name) {
                    held.push(function.sig.ident.span().byte_range());
                }
            }
            syn::Item::Fn(function) if owner.is_some() => {}
            syn::Item::Fn(function) => walk_stmts(&function.block.stmts, name, kind, held),
            syn::Item::Struct(block) if matches!(kind, Located::Type) && block.ident == name => {
                held.push(block.ident.span().byte_range());
            }
            syn::Item::Enum(block) if matches!(kind, Located::Type) && block.ident == name => {
                held.push(block.ident.span().byte_range());
            }
            syn::Item::Trait(block) if matches!(kind, Located::Type) && block.ident == name => {
                held.push(block.ident.span().byte_range());
            }
            syn::Item::Union(block) if matches!(kind, Located::Type) && block.ident == name => {
                held.push(block.ident.span().byte_range());
            }
            syn::Item::Type(block) if matches!(kind, Located::Type) && block.ident == name => {
                held.push(block.ident.span().byte_range());
            }
            syn::Item::Enum(block) if matches!(kind, Located::Variant) => {
                for variant in &block.variants {
                    if variant.ident == name {
                        held.push(variant.ident.span().byte_range());
                    }
                }
            }
            syn::Item::Struct(block) if matches!(kind, Located::Field) => {
                for field in &block.fields {
                    if field.ident.as_ref().is_some_and(|held| held == name) {
                        held.push(field.ident.as_ref().unwrap().span().byte_range());
                    }
                }
            }
            syn::Item::Mod(module) => {
                if let Some((_, inner)) = &module.content {
                    walk_items(inner, owner, name, kind, held);
                }
            }
            syn::Item::Trait(block) => walk_items(&block.items, owner, name, kind, held),
            _ => {}
        }
    }
}

fn walk_stmts(stmts: &[syn::Stmt], name: &str, kind: Located, held: &mut Vec<Range<usize>>) {
    for statement in stmts {
        let expression = match statement {
            syn::Stmt::Expr(expression, _) => Some(expression),
            syn::Stmt::Local(local) => local.init.as_ref().map(|init| &init.expr),
            _ => None,
        };
        if let Some(expression) = expression {
            walk_expression(expression, name, kind, held);
        }
    }
}

fn walk_expression(expression: &syn::Expr, name: &str, kind: Located, held: &mut Vec<Range<usize>>) {
    if matches!(kind, Located::Call) {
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
    }
}

fn toml_rows(source: &str, name: &str) -> Vec<Range<usize>> {
    let mut held = Vec::new();
    let mut at = 0;
    for line in source.split_inclusive('\n') {
        let body = line.trim_end_matches(['\n', '\r']);
        let trimmed = body.trim_start();
        let opens = trimmed.starts_with('[');
        let key = if opens {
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
            if !boundary {
                continue;
            }
            held.push(start..start + spelled.len());
        }
    }
    held
}

fn ts_units(source: &str, name: &str) -> Vec<Range<usize>> {
    let mut held = Vec::new();
    for lead in ["function ", "const ", "let ", "var ", "type ", "interface ", "enum ", "class "] {
        let spelled = format!("{lead}{name}");
        let mut from = 0;
        while let Some(found) = source[from..].find(&spelled) {
            let start = from + found;
            from = start + spelled.len();
            let rest = &source[from..];
            let boundary = rest.is_empty()
                || rest.starts_with(|character: char| !character.is_alphanumeric() && character != '_' && character != '$');
            if !boundary {
                continue;
            }
            if start > 0 {
                let before = source[..start].chars().next_back().unwrap_or(' ');
                if before.is_alphanumeric() || before == '_' || before == '$' {
                    continue;
                }
            }
            held.push(start..start + spelled.len());
        }
    }
    held
}
