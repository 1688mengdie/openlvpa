use std::collections::BTreeSet;
use std::path::Path;

use crate::rewrite::Footprint;

pub const TABLE: &str = "scripts/extended-dependencies.json";

pub const PATCHES: &str = "patches";

/// A crate of the trees, named as its own card names it.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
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
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Package(String);

impl Package {
    pub fn of(name: &str) -> Option<Self> {
        (!name.is_empty()).then(|| Self(name.to_string()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A name stated as dotted segments: a table a card states an edge under, or a row naming table and key at once.
#[derive(Clone, PartialEq, Eq)]
pub struct Dotted(Vec<String>);

impl Dotted {
    fn of(stated: &str) -> Option<Self> {
        let segments: Vec<String> = stated.split('.').map(|one| one.trim().to_string()).collect();
        segments
            .iter()
            .all(|one| !one.is_empty() && one.chars().all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-'))
            .then_some(Self(segments))
    }

    fn states_a_dependency(&self) -> bool {
        self.0
            .last()
            .is_some_and(|name| DEPENDENCY_TABLES.contains(&name.as_str()))
    }

    fn stated(&self) -> String {
        self.0.join(".")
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
        let held = Dotted::of(stated)?;
        let key = held.0.last()?.clone();
        Some(Self {
            table: Dotted(held.0[..held.0.len() - 1].to_vec()),
            key: Key(key),
        })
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
    pub fn key_at(&self, scope: &Scope) -> Option<&Key> {
        self.rows
            .iter()
            .find(|row| row.table.segments == scope.table && row.key() == scope.key.0)
            .map(|_| &scope.key)
    }
}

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
    let features = rows_of(table.get("features"));
    let series = rows_of(table.get("series"));
    let mut out: Vec<TableEdge> = Vec::new();
    for row in features.iter().chain(series.iter()) {
        let field = |key: &str| row.get(key).and_then(|one| one.as_str()).map(str::to_string);
        let Some(package) = field("package").and_then(|one| Package::of(&one)) else {
            continue;
        };
        let held = field("crate").and_then(|one| CrateName::of(&one));
        let scope = field("scope").as_deref().and_then(Scope::parse);
        match out.iter_mut().find(|one| one.card == held && one.package == package) {
            Some(one) => {
                if one.version.is_empty() {
                    one.version = field("version").unwrap_or_default();
                }
                if one.scope.is_none() {
                    one.scope = scope;
                }
                for feature in features_of_a_row(row) {
                    if !one.features.contains(&feature) {
                        one.features.push(feature);
                    }
                }
            }
            None => {
                let mut edge = TableEdge {
                    card: held,
                    package,
                    scope,
                    version: field("version").unwrap_or_default(),
                    features: Vec::new(),
                    path: field("path"),
                };
                edge.features = features_of_a_row(row);
                out.push(edge);
            }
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
        if at.starts_with('_') {
            continue;
        }
        if let Some(edges) = group.as_array() {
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
    let body = std::fs::read_to_string(card).ok()?;
    let mut inside = false;
    for line in body.lines() {
        let trimmed = line.trim_start_matches('\u{feff}').trim();
        if trimmed.starts_with('[') {
            inside = trimmed == "[package]";
            continue;
        }
        if !inside {
            continue;
        }
        let Some(rest) = trimmed.strip_prefix("name") else {
            continue;
        };
        let Some(value) = rest.trim_start().strip_prefix('=') else {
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

/// The rows a card states: a line stated under a table that holds dependencies, under a key that is the package it settles,
/// and beside no place. Any other line is no edge of the card.
fn edges_of(card: &Path) -> Vec<CardEdge> {
    let Ok(text) = std::fs::read_to_string(card) else {
        return Vec::new();
    };
    let mut out: Vec<CardEdge> = Vec::new();
    let mut header: Option<String> = None;
    let mut at = 0;
    let lines: Vec<&str> = text.lines().collect();
    while at < lines.len() {
        let line = lines[at];
        let trimmed = line.trim_start_matches('\u{feff}').trim();
        at += 1;
        if trimmed.starts_with('[') {
            header = Some(trimmed.trim_start_matches('[').trim_end_matches(']').trim().to_string());
            continue;
        }
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with('.') || !trimmed.contains('=') {
            continue;
        }
        let mut whole = String::from(line);
        while inline_holds(&whole) && at < lines.len() {
            whole.push(' ');
            whole.push_str(lines[at]);
            at += 1;
        }
        let Some(segments) = header.as_deref().and_then(Dotted::of).filter(Dotted::states_a_dependency) else {
            continue;
        };
        let Some(key) = key_of(&whole) else {
            continue;
        };
        if whole.contains("path =") || edge_package_of(&whole, &key) != key {
            continue;
        }
        let Some(package) = Package::of(&key) else {
            continue;
        };
        out.push(CardEdge {
            package,
            table: TableName { segments, key },
            path: None,
            version: version_of(&whole),
            features: features_of(&whole),
            origin: Some(whole.trim_end().to_string()),
        });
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

/// The card's text with the table's series landed on the one line the row states: the table's version and features, then the
/// fields the card states beside them.
pub fn landed(text: &str, row: &CardEdge, version: &str, features: &[String]) -> Option<String> {
    let stated = row.origin.as_deref().unwrap_or_default();
    let line = key_of(stated).unwrap_or_else(|| row.key().to_string());
    let mut fields: Vec<String> = Vec::new();
    if !version.is_empty() {
        fields.push(format!("version = \"{version}\""));
    }
    let named = match features.is_empty() {
        true => features_of(stated),
        false => features.to_vec(),
    };
    if !named.is_empty() {
        let quoted: Vec<String> = named.iter().map(|name| format!("\"{name}\"")).collect();
        fields.push(format!("features = [{}]", quoted.join(", ")));
    }
    fields.extend(
        fields_beside(stated)
            .into_iter()
            .map(|(name, value)| format!("{name} = {value}")),
    );
    Some(replace_a_line(text, &line, &fields.join(", ")))
}

pub fn edge_key_of(line: &str) -> Option<&str> {
    if !line.contains('=') {
        return None;
    }
    let body = line.splitn(2, '=').nth(1)?;
    if let Some(named) = body.split("package").nth(1).and_then(|rest| {
        let open = rest.find('"')?;
        let close = rest[open + 1..].find('"')?;
        Some(&rest[open + 1..open + 1 + close])
    }) {
        return Some(named);
    }
    let key = line.split('=').next()?.trim();
    let key = key.split('.').next()?.trim();
    if key.is_empty() || !key.chars().all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-') {
        return None;
    }
    Some(key)
}

pub fn edge_package_of(line: &str, key: &str) -> String {
    let declared = fields_beside(line)
        .into_iter()
        .find(|(name, _)| name == "package")
        .map(|(_, value)| value.trim_start_matches(['"', '\'']).split(['"', '\'']).next().unwrap_or_default().to_string());
    declared.unwrap_or_else(|| key.to_string())
}

fn version_of(line: &str) -> String {
    let declared = fields_beside(line)
        .into_iter()
        .find(|(name, _)| name == "version")
        .map(|(_, value)| value.trim().trim_matches(|one| one == '"' || one == '\'').to_string());
    declared.unwrap_or_default()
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
    let Some((_, value)) = line.split_once('=') else {
        return Vec::new();
    };
    let body = value.trim().trim_start_matches('{');
    let body = body.rsplit_once('}').map_or(body, |(head, _)| head);
    let mut out: Vec<(String, String)> = Vec::new();
    for field in split_fields(body) {
        let Some((name, held)) = field.split_once('=') else {
            continue;
        };
        let name = name.trim();
        match name {
            "" | "version" | "workspace" | "path" => continue,
            _ => out.push((name.to_string(), held.trim().to_string())),
        }
    }
    out
}

pub fn single_line(key: &str, version: &str, features: &[String]) -> String {
    let mut fields: Vec<String> = Vec::new();
    if !version.is_empty() {
        fields.push(format!("version = \"{version}\""));
    }
    if !features.is_empty() {
        let names: Vec<String> = features.iter().map(|name| format!("\"{name}\"")).collect();
        fields.push(format!("features = [{}]", names.join(", ")));
    }
    format!("{key} = {{ {} }}", fields.join(", "))
}

pub fn inline_holds(line: &str) -> bool {
    let Some(body) = line.split_once('=').map(|(_, rest)| rest.trim_start()) else {
        return false;
    };
    if !body.starts_with('{') {
        return false;
    }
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
    let key = line.split_once('=')?.0;
    Some(key.split('.').next()?.trim().to_string()).filter(|key| !key.is_empty())
}

/// Lands the series on the line of one crate the card states, `name` naming the table that holds the line.
pub fn land_one_edge(text: &str, name: &str, version: &str, features: &[String]) -> Option<String> {
    let key = Scope::parse(name)?.key;
    let at_the_line = |held: &str| same_crate(held, key.as_str());
    let mut standing = false;
    let mut beside: Vec<(String, String)> = Vec::new();
    let lines: Vec<&str> = text.lines().collect();
    let mut at = 0;
    while at < lines.len() {
        let opening = lines[at].trim_start_matches('\u{feff}').trim();
        let row = !opening.starts_with(['[', '#']) && key_of(&lines[at]).is_some_and(at_the_line);
        let mut whole = String::from(lines[at]);
        at += 1;
        while inline_holds(&whole) && at < lines.len() {
            whole.push(' ');
            whole.push_str(lines[at]);
            at += 1;
        }
        if row && !standing && !whole.contains("path =") {
            standing = true;
            beside = fields_beside(&whole);
        }
    }
    standing.then(|| {
        let mut fields: Vec<String> = Vec::new();
        if !version.is_empty() {
            fields.push(format!("version = \"{version}\""));
        }
        if !features.is_empty() {
            let names: Vec<String> = features.iter().map(|name| format!("\"{name}\"")).collect();
            fields.push(format!("features = [{}]", names.join(", ")));
        }
        fields.extend(
            beside
                .into_iter()
                .map(|(name, value)| format!("{name} = {value}")),
        );
        replace_a_line(text, key.as_str(), &fields.join(", "))
    })
}

fn replace_a_line(text: &str, key: &str, fields: &str) -> String {
    let mut out = String::with_capacity(text.len() + fields.len());
    let mut standing = false;
    let lines: Vec<&str> = text.lines().collect();
    let mut at = 0;
    while at < lines.len() {
        let opening = lines[at].trim_start_matches('\u{feff}').trim();
        let row = !opening.starts_with(['[', '#']) && opening.starts_with(key);
        let mut whole = String::from(lines[at]);
        at += 1;
        while inline_holds(&whole) && at < lines.len() {
            whole.push(' ');
            whole.push_str(lines[at]);
            at += 1;
        }
        match row && !standing {
            true => {
                standing = true;
                out.push_str(&format!("{key} = {{ {fields} }}"));
            }
            false => out.push_str(&whole),
        }
        out.push('\n');
    }
    out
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
