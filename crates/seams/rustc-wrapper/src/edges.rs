use std::collections::BTreeSet;
use std::path::Path;

use crate::rewrite::Footprint;

pub const TABLE: &str = "scripts/extended-dependencies.json";

pub const PATCHES: &str = "patches";

/// A crate of the trees, named as its own card names it.
#[derive(Clone, PartialEq, Eq)]
pub struct CrateName(String);

impl CrateName {
    pub fn of(name: &str) -> Option<Self> {
        (!name.is_empty()).then(|| Self(name.to_string()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The package an edge settles, read as the edge settles it rather than as the key it stands under.
#[derive(Clone, PartialEq, Eq)]
pub struct Package(String);

impl Package {
    pub fn of(name: &str) -> Option<Self> {
        (!name.is_empty()).then(|| Self(name.to_string()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A name read as dotted segments: a table a card states an edge under, or a row naming table and key at once.
#[derive(Clone, PartialEq, Eq)]
pub struct Dotted(Vec<String>);

impl Dotted {
    fn of(stated: &str) -> Option<Self> {
        let segments: Vec<String> = stated.split('.').map(|one| one.trim().to_string()).collect();
        let named = |one: &String| !one.is_empty() && one.chars().all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-');
        segments.iter().all(named).then_some(Self(segments))
    }

    fn states_a_dependency(&self) -> bool {
        self.0
            .last()
            .is_some_and(|name| DEPENDENCY_TABLES.contains(&name.as_str()))
    }

    fn stated(&self) -> String {
        self.0.join(".")
    }

    fn holding(&self) -> Option<(&Self, Key)> {
        let (key, table) = self.0.split_last()?;
        Some((&Self(table.to_vec()), Key(key.clone())))
    }
}

/// A table a card states an edge under, and the key it states there.
#[derive(Clone)]
pub struct TableName {
    pub segments: Dotted,
    pub key: String,
}

/// A key of a table, as a row or a card states it.
#[derive(Clone, PartialEq, Eq)]
pub struct Key(String);

impl Key {
    fn of(name: &str) -> Option<Self> {
        Dotted::of(name).filter(|held| held.0.len() == 1).map(|held| Self(held.stated()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The place an edge stands at, read whole: a card states a table with the key it holds, and a row states the two in one
/// name, so both sides answer the same pair of values.
#[derive(Clone)]
pub struct Scope {
    pub table: Dotted,
    pub key: Key,
}

impl Scope {
    /// `workspace.dependencies.libsqlite3-sys` reads as the table `workspace.dependencies` holding the key
    /// `libsqlite3-sys`, and a card's `[workspace.dependencies]` holding `libsqlite3-sys` reads as the same pair.
    pub fn parse(stated: &str) -> Option<Self> {
        let (table, key) = Dotted::of(stated)?.holding()?;
        Some(Self { table, key })
    }

    pub fn states(&self) -> String {
        format!("{}.{}", self.table.stated(), self.key.0)
    }
}

/// One row of the table, as the table writes it: a row names the crate it settles, or names none and states only the series
/// it answers to, and every row names the package it settles.
pub struct TableEdge {
    pub card: Option<CrateName>,
    pub package: Package,
    pub scope: Option<Scope>,
    pub version: String,
    pub features: Vec<String>,
    pub path: Option<String>,
}

/// One row of a card, as the card writes it: a card states an edge under a table with a key, and the edge settles the package
/// that key stands for.
pub struct CardEdge {
    pub package: Package,
    pub table: TableName,
    pub path: Option<String>,
    pub version: String,
    pub features: Vec<String>,
    pub origin: Option<String>,
}

impl CardEdge {
    pub fn key(&self) -> &str {
        &self.table.key
    }
}

/// The rows the cards of the trees state, and the name each of those cards states itself under.
pub struct CardAnchors {
    pub crate_name: CrateName,
    pub rows: Vec<CardEdge>,
}

impl CardAnchors {
    /// The key a row states, where the card states it under the table that row names.
    pub fn key_at(&self, scope: &Scope) -> Option<&Key> {
        self.rows
            .iter()
            .find(|row| row.table.segments == scope.table && row.key() == scope.key.0)
            .map(|_| &scope.key)
    }
}

pub const RELAY_KEY: &str = "openbitfun-relay-service";

pub fn same_crate(card_name: &str, table_name: &str) -> bool {
    card_name.replace('-', "_") == table_name.replace('-', "_")
}

/// The rows the table states, each as one row of the table.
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
    let mut out: Vec<TableEdge> = Vec::new();
    for row in rows_of(table.get("features")).iter().chain(rows_of(table.get("series")).iter()) {
        let field = |key: &str| row.get(key).and_then(|one| one.as_str()).map(str::to_string);
        let Some(package) = field("package").and_then(|one| Package::of(&one)) else {
            continue;
        };
        let card = field("crate").as_deref().and_then(CrateName::of);
        let scope = field("scope").as_deref().and_then(Scope::parse);
        let features = features_of_a_row(row);
        let (version, path) = (field("version").unwrap_or_default(), field("path"));
        match out.iter_mut().find(|edge| edge.card == card && edge.package == package) {
            Some(edge) => {
                if edge.version.is_empty() {
                    edge.version = version;
                }
                if edge.scope.is_none() {
                    edge.scope = scope;
                }
                for feature in features {
                    if !edge.features.contains(&feature) {
                        edge.features.push(feature);
                    }
                }
            }
            None => out.push(TableEdge { card, package, scope, version, features, path }),
        }
    }
    out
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

fn features_of_a_row(row: &serde_json::Value) -> Vec<String> {
    row.get("features")
        .and_then(|one| one.as_array())
        .map(|names| names.iter().filter_map(|one| one.as_str().map(str::to_string)).collect())
        .unwrap_or_default()
}

pub fn card_name(card: &Path) -> Option<String> {
    read_the_name(&std::fs::read_to_string(card).ok()?)
}

/// The name a card states in `[package]`.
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
        return Some(value.trim().trim_matches(|one| one == '"' || one == '\'').to_string());
    }
    None
}

/// The rows one card states, read off the card itself.
pub fn anchors_of(crate_name: &str, card: &Path) -> CardAnchors {
    CardAnchors {
        crate_name: CrateName(crate_name.to_string()),
        rows: edges_of(card),
    }
}

/// The rows a card states: a line under a table that holds dependencies, under a key that is the package it settles, and
/// beside no place. Any other line is no edge of the card.
fn edges_of(card: &Path) -> Vec<CardEdge> {
    let Ok(text) = std::fs::read_to_string(card) else {
        return Vec::new();
    };
    let mut out: Vec<CardEdge> = Vec::new();
    let mut table: Option<Dotted> = None;
    for line in rows_stated(&text) {
        let trimmed = line.trim_start_matches('\u{feff}').trim();
        if trimmed.starts_with('[') {
            table = Dotted::of(trimmed.trim_matches(['[', ']']).trim());
            continue;
        }
        let Some(segments) = table.clone().filter(Dotted::states_a_dependency) else {
            continue;
        };
        let Some(key) = key_of(trimmed) else {
            continue;
        };
        let Some(row) = edge_of(trimmed, key, segments) else {
            continue;
        };
        out.push(row);
    }
    out
}

/// One row of a card, where the line states a key that settles itself and stands beside no place.
fn edge_of(line: &str, key: String, table: Dotted) -> Option<CardEdge> {
    let package = Package::of(&edge_package_of(line, &key))?;
    package.as_str().eq(&key).then(|| CardEdge {
        package,
        origin: Some(line.to_string()),
        version: stated_version(line),
        features: features_of(line),
        table: TableName { segments: table, key },
        path: None,
    })
}

fn rows_stated(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let mut at = 0;
    while at < lines.len() {
        let mut held = String::from(lines[at]);
        at += 1;
        while inline_holds(&held) && at < lines.len() {
            held.push_str(lines[at]);
            at += 1;
        }
        out.push(held);
    }
    out
}

/// The crates the table lands one row on: the crate the row names, or the crates whose cards state the key the row's scope
/// names where the row names none, and no crate where no card states it.
pub fn cards_of_a_row(row: &TableEdge, anchors: &[CardAnchors]) -> BTreeSet<&str> {
    match &row.card {
        Some(card) => std::iter::once(card.as_str()).collect(),
        None => anchors
            .iter()
            .filter(|one| row.scope.as_ref().is_none_or(|scope| one.key_at(scope).is_some()))
            .map(|one| one.crate_name.as_str())
            .collect(),
    }
}

/// The card's text with the table's series landed on the one line the row states: the table's version and features beside the
/// fields the card states there.
pub fn landed(text: &str, row: &CardEdge, version: &str, features: &[String]) -> Option<String> {
    let named = match features.is_empty() {
        true => row.features.clone(),
        false => features.to_vec(),
    };
    Some(land_the_line(text, row.key(), &[("version", version), ("features", &named)]))
}

fn quoted(value: &str) -> String {
    format!("\"{value}\"").filter(|_| !value.is_empty()).unwrap_or_default()
}

fn quoted_in_a_list(names: &[String]) -> String {
    let quoted: Vec<String> = names.iter().map(|name| quoted(name)).collect();
    format!("[{}]", quoted.join(", ")).filter(|_| !names.is_empty()).unwrap_or_default()
}

fn land_the_line(text: &str, key: &str, fields: &[(&str, &[String])]) -> String {
    let landed = fields
        .iter()
        .filter_map(|(name, names)| {
            let value = match *name {
                "version" => quoted(names.first()?),
                _ => quoted_in_a_list(names),
            };
            (!value.is_empty()).then(|| format!("{name} = {value}"))
        })
        .collect::<Vec<String>>()
        .join(", ");
    let replacement = format!("{key} = {{ {landed} }}");
    let mut out = String::with_capacity(text.len() + landed.len());
    let mut standing = false;
    for line in rows_stated(text) {
        let opening = line.trim_start_matches('\u{feff}').trim();
        match !opening.starts_with(['[', '#']) && opening.starts_with(key) && !standing {
            true => {
                standing = true;
                out.push_str(&replacement);
                if line.ends_with('\n') {
                    out.push('\n');
                }
            }
            false => out.push_str(&line),
        }
    }
    out
}

/// The place an edge stands at on a line: the table the line states under, and the key it states there.
pub fn place_of(line: &str, table: &Dotted) -> Option<Scope> {
    Some(Scope {
        table: table.clone(),
        key: Key::of(&key_of(line)?)?,
    })
}

pub fn edge_key_of(line: &str) -> Option<&str> {
    let body = line.split_once('=')?.1;
    if let Some(named) = body.split("package").nth(1).and_then(|rest| {
        let open = rest.find('"')?;
        let close = rest[open + 1..].find('"')?;
        Some(&rest[open + 1..open + 1 + close])
    }) {
        return Some(named);
    }
    let key = line.split('=').next()?.trim().split('.').next()?.trim();
    key.chars().all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-').then_some(key).filter(|one| !one.is_empty())
}

pub fn edge_package_of(line: &str, key: &str) -> String {
    fields_beside(line)
        .into_iter()
        .find(|(name, _)| name == "package")
        .map(|(_, value)| value.trim_start_matches(['"', '\'']).split(['"', '\'']).next().unwrap_or_default().to_string())
        .unwrap_or_else(|| key.to_string())
}

/// The feature names a list states, read as the quoted names between its brackets.
fn features_of(line: &str) -> Vec<String> {
    let Some(bracketed) = line.split_once("features").and_then(|(_, rest)| {
        let open = rest.find('[')?;
        let after = &rest[open + 1..];
        Some(&after[..after.find(']')?])
    }) else {
        return Vec::new();
    };
    bracketed.split('"').skip(1).step_by(2).map(str::to_string).collect()
}

/// The fields a card states beside its key, as the card wrote them; the place and the version are restated by the landing,
/// so neither is a field beside.
pub fn fields_beside(line: &str) -> Vec<(String, String)> {
    split_fields(value_of(line))
        .into_iter()
        .filter_map(|field| field.split_once('=').map(|(name, held)| (name.trim().to_string(), held.trim().to_string())))
        .filter(|(name, _)| !matches!(name.as_str(), "" | "version" | "workspace" | "path"))
        .collect()
}

/// The version a card states on a line; the line's value is the version where the line states no table.
pub fn stated_version(line: &str) -> String {
    let body = value_of(line);
    let fields = match body.starts_with('{') {
        true => split_fields(body.trim_start_matches('{').rsplit_once('}').map_or(body, |(head, _)| head)),
        false => vec![format!("version = {body}")],
    };
    stated_field(&fields, "version")
}

fn stated_field(fields: &[String], wanted: &str) -> String {
    fields
        .iter()
        .filter_map(|field| field.split_once('=').map(|(name, held)| (name.trim(), held.trim())))
        .find(|(name, _)| *name == wanted)
        .map(|(_, held)| held.trim_matches(|one| one == '"' || one == '\'').to_string())
        .unwrap_or_default()
}

fn value_of(line: &str) -> &str {
    line.split_once('=').map(|(_, value)| value.trim()).unwrap_or_default()
}

pub fn single_line(key: &str, version: &str, features: &[String]) -> String {
    land_the_line(&format!("{key} = {{ }}"), key, &[("version", version), ("features", features)])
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

/// Lands the series on the line of one crate the card states, `name` naming the table that holds the line.
pub fn land_one_edge(text: &str, name: &str, version: &str, features: &[String]) -> Option<String> {
    let key = Scope::parse(name)?.key;
    let stated = rows_stated(text).into_iter().find(|line| {
        let whole = line.trim_start_matches('\u{feff}').trim();
        key_of(whole).is_some_and(|held| crate::edges::same_crate(&held, key.as_str()))
            && !whole.split_once('=').map(|(_, value)| value).unwrap_or_default().contains("path =")
    })?;
    let beside = fields_beside(&stated);
    let fields: Vec<(&str, &[String])> = vec![("version", version), ("features", features)]
        .into_iter()
        .chain(beside.iter().map(|(name, held)| (name.as_str(), std::slice::from_ref(held))))
        .collect();
    Some(land_the_line(text, key.as_str(), &fields))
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

pub fn keep() -> Footprint {
    let mut footprint = Footprint::default();
    crate::rules::relay_service::land_every_card(&mut footprint);
    footprint
}

const DEPENDENCY_TABLES: [&str; 3] = ["dependencies", "dev-dependencies", "build-dependencies"];
