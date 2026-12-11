use std::collections::BTreeMap;
use std::path::Path;

pub const TABLE: &str = "scripts/extended-dependencies.json";

pub const PATCHES: &str = "patches";

#[derive(Clone, PartialEq, Eq)]
pub struct CrateName(String);

impl CrateName {
    pub fn of(name: &str) -> Option<Self> {
        (!name.is_empty()).then(|| Self(name.to_string()))
    }

    fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Clone, PartialEq, Eq)]
pub struct Package(String);

impl Package {
    fn of(name: &str) -> Option<Self> {
        (!name.is_empty()).then(|| Self(name.to_string()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

fn named(one: &str) -> Option<&str> {
    let one = one.trim();
    (!one.is_empty() && one.chars().all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-')).then_some(one)
}

pub struct Key(String);

impl Key {
    fn of(name: &str) -> Option<Self> {
        named(name).map(|key| Self(key.to_string()))
    }

    fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Clone, PartialEq, Eq)]
pub struct Version(String);

impl Version {
    fn of(stated: &str) -> Version {
        Version(stated.to_string())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl From<Option<&str>> for Stated<Version> {
    fn from(stated: Option<&str>) -> Self {
        stated.map(Version::of).map(Stated::Given).unwrap_or(Stated::None)
    }
}

#[derive(Clone, PartialEq, Eq)]
pub enum Stated<T> {
    Given(T),
    None,
}

impl<T> Stated<T> {
    pub fn given(&self) -> Option<&T> {
        match self {
            Self::Given(held) => Some(held),
            Self::None => None,
        }
    }
}

pub struct TableEdge {
    pub card: Option<CrateName>,
    pub package: Package,
    pub key: Key,
    pub version: Stated<Version>,
    pub features: Vec<String>,
}

pub fn same_crate(card_name: &str, table_name: &str) -> bool {
    card_name.replace('-', "_") == table_name.replace('-', "_")
}

/// The keys a card states for one crate, read under every dependency table it carries: `[dependencies]` and the
/// per-target and per-kind tables beside it all reach the same build, so a card that states the crate under two of them
/// states it twice.
pub fn rows_naming(card: &str, name: &str) -> Vec<String> {
    let mut under = false;
    let mut held = Vec::new();
    for line in card.lines() {
        let body = line.trim();
        if body.starts_with('[') {
            under = matches!(body, "[dependencies]" | "[dev-dependencies]" | "[build-dependencies]")
                || (body.starts_with("[target.") && body.ends_with(".dependencies]"));
            continue;
        }
        if !under {
            continue;
        }
        if let Some(key) = key_of(line) {
            if same_crate(&key, name) {
                held.push(key);
            }
        }
    }
    held
}

pub fn declared() -> Vec<TableEdge> {
    let Some(root) = crate::sources::workspace_root() else {
        return Vec::new();
    };
    let Ok(text) = std::fs::read_to_string(root.join(TABLE)) else {
        return Vec::new();
    };
    let Ok(table) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Vec::new();
    };
    let mut out: BTreeMap<(Option<String>, String), TableEdge> = BTreeMap::new();
    for (face, names_the_crate) in [("features", true), ("series", false)] {
        for row in rows_of(table.get(face)) {
            let field = |name: &str| row.get(name).and_then(|one| one.as_str()).map(str::to_string);
            let Some(origin) = row.get("source").and_then(|one| one.as_object()) else {
                eprintln!(
                    "[lvpa-wrapper] FATAL: a row of {} states {row} and no `source`, so nothing says which card it is read \
                     off and which key it stands under there. Nothing is rewritten.",
                    TABLE
                );
                std::process::exit(97);
            };
            let held = |name: &str| origin.get(name).and_then(|one| one.as_str()).map(str::to_string);
            let (Some(_tree), Some(_crate_card), Some(key)) = (held("tree"), held("crate"), held("key")) else {
                eprintln!(
                    "[lvpa-wrapper] FATAL: a row of {} states {row} and no `source` naming a tree, a crate and a key, so \
                     nothing says which card it is read off. Nothing is rewritten.",
                    TABLE
                );
                std::process::exit(97);
            };
            let Some(key) = Key::of(&key) else {
                eprintln!(
                    "[lvpa-wrapper] FATAL: a row of {} states {row} and no key this pass can read. Nothing is rewritten.",
                    TABLE
                );
                std::process::exit(97);
            };
            let package = field("package").as_deref().and_then(Package::of).unwrap_or(Package(key.as_str().to_string()));
            let card = names_the_crate.then(|| field("crate")).flatten().as_deref().and_then(CrateName::of);
            let features = features_of_a_row(&row.to_string());
            match out.entry((card.as_ref().map(|one| one.as_str().to_string()), package.as_str().to_string())) {
                std::collections::btree_map::Entry::Occupied(mut stood) => {
                    let edge = stood.get_mut();
                    for name in features {
                        if !edge.features.iter().any(|one| &name == one) {
                            edge.features.push(name);
                        }
                    }
                }
                std::collections::btree_map::Entry::Vacant(none) => {
                    none.insert(TableEdge { card, package, key, version: Stated::None, features });
                }
            }
        }
    }
    out.into_values().collect()
}

fn rows_of(face: Option<&serde_json::Value>) -> Vec<serde_json::Value> {
    let Some(held) = face.and_then(|one| one.as_object()) else {
        return Vec::new();
    };
    let mut rows = Vec::new();
    for (at, group) in held {
        if let Some(edges) = group.as_array().filter(|_| !at.starts_with('_')) {
            rows.extend(edges.iter().cloned());
        }
    }
    rows
}

fn features_of_a_row(row: &str) -> Vec<String> {
    let Some(table) = row.strip_prefix('{') else {
        return Vec::new();
    };
    let features = stated_field(&format!("{{ {table}"), "features");
    let Some(names) = features.strip_prefix('[') else {
        return Vec::new();
    };
    names
        .trim_end_matches(']')
        .split(',')
        .map(|one| one.trim().trim_matches(|one| one == '"' || one == '\'').to_string())
        .filter(|one| !one.is_empty())
        .collect()
}

pub fn card_name(card: &Path) -> Option<String> {
    read_the_name(&std::fs::read_to_string(card).ok()?)
}

pub fn read_the_name(body: &str) -> Option<String> {
    let mut inside = false;
    for line in body.lines() {
        let trimmed = line.trim_start_matches('\u{feff}').trim();
        if trimmed.starts_with('[') {
            inside = trimmed == "[package]";
            continue;
        }
        let Some(value) = trimmed.strip_prefix("name").filter(|_| inside).and_then(|rest| rest.trim_start().strip_prefix('=')) else {
            continue;
        };
        let value = value.trim().trim_matches(|one| one == '"' || one == '\'');
        return Some(value).filter(|held| !held.is_empty()).map(str::to_string);
    }
    None
}

pub fn fields_beside(line: &str) -> Vec<(String, String)> {
    split_fields(value_of(line))
        .into_iter()
        .filter_map(|field| field.split_once('=').map(|(name, held)| (name.trim().to_string(), held.trim().to_string())))
        .filter(|(name, _)| !matches!(name.as_str(), "" | "version" | "workspace" | "path"))
        .collect()
}

pub fn stated_field(line: &str, wanted: &str) -> String {
    let Some((_, stated)) = line.split_once('=') else {
        return String::new();
    };
    let stated = stated.trim();
    let bare = |one: &str| one.trim_matches(['"', '\'']).to_string();
    let Some(body) = stated.strip_prefix('{') else {
        return bare(stated);
    };
    split_fields(body)
        .into_iter()
        .filter_map(|field| field.split_once('=').map(|(name, held)| (name.trim().to_string(), held.trim().to_string())))
        .find(|(name, _)| name == wanted)
        .map(|(_, held)| bare(&held))
        .unwrap_or_default()
}

fn value_of(line: &str) -> &str {
    line.split_once('=').map(|(_, value)| value.trim()).unwrap_or_default()
}

pub fn inline_holds(line: &str) -> bool {
    let Some(body) = line.split_once('=').map(|(_, rest)| rest.trim_start()).filter(|one| one.starts_with('{')) else {
        return false;
    };
    let mut depth = 0usize;
    let mut quote: Option<char> = None;
    for one in body.chars() {
        match quote {
            Some(held) if one == held => quote = None,
            Some(_) => {}
            None => match one {
                '"' | '\'' => quote = Some(one),
                '{' | '[' | '(' => depth += 1,
                '}' | ']' | ')' => depth = depth.saturating_sub(1),
                _ => {}
            },
        }
    }
    depth != 0
}

pub fn key_of(line: &str) -> Option<String> {
    Some(line.split_once('=')?.0.split('.').next()?.trim().to_string()).filter(|key| !key.is_empty())
}

fn split_fields(body: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut depth = 0usize;
    let mut quote: Option<char> = None;
    let mut field = String::new();
    for one in body.chars() {
        match quote {
            Some(held) if one == held => {
                quote = None;
                field.push(one);
            }
            Some(_) => field.push(one),
            None => match one {
                '"' | '\'' => {
                    quote = Some(one);
                    field.push(one);
                }
                '[' | '{' | '(' => {
                    depth += 1;
                    field.push(one);
                }
                ']' | '}' | ')' => {
                    depth = depth.saturating_sub(1);
                    field.push(one);
                }
                ',' if depth == 0 => out.push(std::mem::take(&mut field)),
                _ => field.push(one),
            },
        }
    }
    out.extend(Some(field).filter(|held| !held.trim().is_empty()));
    out
}
