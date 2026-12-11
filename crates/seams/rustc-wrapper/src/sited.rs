use std::ops::Range;

/// What a rule names: a unit a source carries by its own name, never a stretch of that source.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Located {
    Fn,
    Type,
    Const,
    Use,
    TomlKey,
}

impl Located {
    pub fn stated(self) -> &'static str {
        match self {
            Located::Fn => "rs-fn",
            Located::Type => "rs-type",
            Located::Const => "rs-const",
            Located::Use => "rs-use",
            Located::TomlKey => "toml-key",
        }
    }
}

/// Why a named unit stands nowhere this source carries: the source carries no such name as a unit of that kind, or it
/// carries the name more than once and a rule names a unit standing there once.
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
                "`{name}` stands as a {} {count} times in this source, and a rule names a unit standing there once",
                kind.stated()
            ),
        }
    }
}

/// The whole of the unit a rule names, read off the parse rather than off the text around it: the span `syn` states for
/// the item, so brackets, generics, attributes, and a body closing on `];` are all the item's own and none is read here.
pub fn item_at(source: &str, name: &str, kind: Located) -> Option<Range<usize>> {
    use syn::spanned::Spanned;
    if kind == Located::TomlKey {
        return toml_row(source, name);
    }
    let parsed = syn::parse_file(source).ok()?;
    let mut held = Vec::new();
    for item in &parsed.items {
        let named = match (item, kind) {
            (syn::Item::Fn(item), Located::Fn) => item.sig.ident == name,
            (syn::Item::Const(item), Located::Const) => item.ident == name,
            (syn::Item::Static(item), Located::Const) => item.ident == name,
            (syn::Item::Struct(item), Located::Type) => item.ident == name,
            (syn::Item::Enum(item), Located::Type) => item.ident == name,
            (syn::Item::Trait(item), Located::Type) => item.ident == name,
            (syn::Item::Union(item), Located::Type) => item.ident == name,
            (syn::Item::Type(item), Located::Type) => item.ident == name,
            (syn::Item::Use(item), Located::Use) => names_in(&item.tree, name),
            _ => false,
        };
        if named {
            held.push(item.span().byte_range());
        }
    }
    match held.len() {
        1 => held.pop(),
        _ => None,
    }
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

/// The one row of a TOML card that states the key, whole: the key, the value, and every line the value stands over.
fn toml_row(source: &str, name: &str) -> Option<Range<usize>> {
    let bare = name.trim_matches(|one| one == '"' || one == '\'');
    let mut at = 0usize;
    let mut held = Vec::new();
    for line in source.split_inclusive('\n') {
        let body = line.trim_end_matches(['\n', '\r']);
        let trimmed = body.trim_start();
        let key = if trimmed.starts_with('[') {
            trimmed
                .trim_matches(|one| one == '[' || one == ']')
                .trim()
                .rsplit('.')
                .next()
                .unwrap_or("")
                .trim()
                .trim_matches(|one| one == '"' || one == '\'')
                .to_string()
        } else {
            trimmed
                .split('=')
                .next()
                .unwrap_or("")
                .trim()
                .trim_matches(|one| one == '"' || one == '\'')
                .to_string()
        };
        if key == bare {
            let first = at + (body.len() - trimmed.len());
            let last = at + body.len();
            held.push((first, last));
        }
        at += line.len();
    }
    if held.len() != 1 {
        return None;
    }
    let (start, mut end) = held.pop()?;
    let mut cursor = end;
    let mut depth = bracket_depth(&source[start..end]);
    while depth > 0 && cursor < source.len() {
        let next = source[cursor..].find('\n').map_or(source.len(), |found| cursor + found + 1);
        depth += bracket_depth(&source[cursor..next]);
        end = source[cursor..next].trim_end_matches(['\n', '\r']).len() + cursor;
        cursor = next;
    }
    Some(start..end)
}

fn bracket_depth(text: &str) -> i64 {
    let mut depth = 0i64;
    let mut quote = None;
    let mut escaped = false;
    for one in text.chars() {
        match quote {
            Some(held) => {
                if escaped {
                    escaped = false;
                } else if one == '\\' {
                    escaped = true;
                } else if one == held {
                    quote = None;
                }
            }
            None => match one {
                '"' | '\'' => quote = Some(one),
                '[' | '{' => depth += 1,
                ']' | '}' => depth -= 1,
                _ => {}
            },
        }
    }
    depth
}
