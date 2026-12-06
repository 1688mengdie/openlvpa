use std::collections::BTreeMap;
use std::collections::BTreeSet;
use std::path::Path;

use crate::rewrite::Footprint;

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
            .first()
            .is_some_and(|name| DEPENDENCY_TABLES.contains(&name.as_str()))
    }

    fn holding(&self) -> Option<(&Self, Key)> {
        let (key, table) = self.0.split_last()?;
        Some((&Self(table.to_vec()), Key(key.clone())))
    }
}

pub struct TableName {
    pub segments: Dotted,
    pub key: String,
}

pub struct Key(String);

impl Key {
    fn of(name: &str) -> Option<Self> {
        Dotted::of(name).filter(|held| held.0.len() == 1).map(|held| Self(held.0.join(".")))
    }

    fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Written {
    Given,
    Any,
}

#[derive(Clone, PartialEq, Eq)]
pub enum Version(String);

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

    fn given_mut(&mut self) -> Option<&mut T> {
        match self {
            Self::Given(held) => Some(held),
            Self::None => None,
        }
    }
}

#[derive(Clone)]
pub struct Scope {
    pub table: Dotted,
    pub key: Key,
    pub written: Written,
    pub keys: Stated<Key>,
}

impl Scope {
    pub fn parse(stated: &str) -> Option<Self> {
        let (table, key) = Dotted::of(stated)?.holding()?;
        Some(Self { table, key: key.clone(), written: Written::Given, keys: Stated::Given(key) })
    }

    pub fn of(line: &str, table: Dotted) -> Option<Self> {
        let key = Key::of(key_of(line)?)?;
        Some(Self { table, key: key.clone(), written: Written::Given, keys: Stated::Given(key) })
    }

    fn of_a_written_row(stated: &str) -> Option<Self> {
        let (table, key) = Dotted::of(stated)?.holding()?;
        Some(Self { table, key, written: Written::Any, keys: Stated::None })
    }
}

impl CardAnchors {
    pub fn holds(&self, row: &TableEdge) -> bool {
        match &row.scope {
            Some(scope) => self.rows.iter().any(|one| one.table.segments == scope.table && one.key() == scope.key.as_str()),
            None => true,
        }
    }
}

pub struct TableEdge {
    pub card: Option<CrateName>,
    pub package: Package,
    pub scope: Option<Scope>,
    pub version: Stated<Version>,
    pub features: Stated<Vec<String>>,
    pub path: Option<String>,
}

pub struct CardEdge {
    pub package: Package,
    pub table: TableName,
    pub path: Option<String>,
    pub version: Stated<Version>,
    pub features: Stated<Vec<String>>,
    pub origin: Option<String>,
}

impl CardEdge {
    pub fn key(&self) -> &str {
        &self.table.key
    }
}

pub struct CardAnchors {
    pub crate_name: CrateName,
    pub rows: Vec<CardEdge>,
}

impl CardAnchors {
    pub fn keys_at(&self, row: &TableEdge) -> Vec<&str> {
        match &row.scope {
            Some(scope) => self
                .rows
                .iter()
                .filter(|one| one.table.segments == scope.table && one.key() == scope.key.as_str())
                .map(CardEdge::key)
                .collect(),
            None => match row.card.as_ref() {
                Some(card) => self
                    .rows
                    .iter()
                    .filter(|one| same_crate(one.key(), card.as_str()))
                    .map(CardEdge::key)
                    .collect(),
                None => self.rows.iter().map(CardEdge::key).collect(),
            },
        }
    }
}

pub fn same_crate(card_name: &str, table_name: &str) -> bool {
    card_name.replace('-', "_") == table_name.replace('-', "_")
}

pub fn single_line(key: &str, version: &Version, features: &[String]) -> String {
    let in_a_list: Vec<String> = vec![quoted_in_a_list(features)];
    land_the_line(&format!("{key} = {{ }}"), key, &[("version", &[quoted(version.as_str())]), ("features", &in_a_list)])
}

fn quoted(value: &str) -> String {
    format!("\"{value}\"")
}

fn quoted_in_a_list(names: &[String]) -> String {
    let quoted: Vec<String> = names.iter().map(|name| quoted(name)).collect();
    format!("[{}]", quoted.join(", ")).filter(|_| !names.is_empty()).unwrap_or_default()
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
    let mut out: BTreeMap<(Option<CrateName>, Package), TableEdge> = BTreeMap::new();
    for (face, names_the_crate) in [("features", true), ("series", false)] {
        for row in rows_of(table.get(face)) {
            let field = |name: &str| row.get(name).and_then(|one| one.as_str()).map(str::to_string);
            let Some(package) = field("package").and_then(|one| Package::of(&one)) else {
                continue;
            };
            let card = names_the_crate.then(|| field("crate")).flatten().as_deref().and_then(CrateName::of);
            let scope = match field("scope").as_deref().and_then(Scope::parse) {
                Some(scope) => Some(scope),
                None => field("scope").as_deref().and_then(Scope::of_a_written_row),
            };
            let features = features_of_a_row(&row);
            let (version, path) = (Stated::from(field("version").as_deref()), field("path"));
            match out.entry((card.clone(), package.clone())) {
                std::collections::btree_map::Entry::Occupied(mut stood) => {
                    let edge = stood.get_mut();
                    if edge.version.given().is_none() {
                        edge.version = version;
                    }
                    if edge.scope.is_none() {
                        edge.scope = scope;
                    }
                    match edge.features.given_mut().filter(|_| matches!(features, Stated::Given(_))) {
                        Some(stated) => stated.extend(features.given().cloned().unwrap_or_default()),
                        None => edge.features = features,
                    }
                }
                std::collections::btree_map::Entry::Vacant(none) => {
                    none.insert(TableEdge { card, package, scope, version, features, path });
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

fn features_of_a_row(row: &serde_json::Value) -> Stated<Vec<String>> {
    match row.get("features").and_then(|one| one.as_array()) {
        Some(names) => Stated::Given(names.iter().filter_map(|one| one.as_str().map(str::to_string)).collect()),
        None => Stated::None,
    }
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

pub fn anchors_of(crate_name: &str, card: &Path) -> CardAnchors {
    CardAnchors {
        crate_name: CrateName::of(crate_name).unwrap_or_else(|| CrateName(crate_name.to_string())),
        rows: edges_of(card),
    }
}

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
        let Some(row) = table.as_ref().and_then(|table| edge_of(trimmed, table)) else {
            continue;
        };
        out.push(row);
    }
    out
}

fn edge_of(line: &str, table: &Dotted) -> Option<CardEdge> {
    let scope = Scope::of(line, table.clone()).filter(|scope| scope.table.states_a_dependency())?;
    let package = Package::of(scope.key.as_str())?;
    Some(CardEdge {
        origin: Some(line.to_string()),
        version: stated_version(line),
        features: Stated::Given(features_of(line)),
        table: TableName { segments: scope.table, key: scope.key.as_str().to_string() },
        path: None,
        package,
    })
}

fn rows_stated(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut lines = text.split_inclusive('\n');
    while let Some(first) = lines.next() {
        let mut held = String::from(first);
        while inline_holds(&held) {
            if let Some(next) = lines.next() {
                held.push_str(next);
            }
        }
        out.push(held);
    }
    out
}

pub fn cards_of_a_row(row: &TableEdge, anchors: &[CardAnchors]) -> BTreeSet<&str> {
    match &row.card {
        Some(card) => std::iter::once(card.as_str()).collect(),
        None => anchors
            .iter()
            .filter(|one| one.holds(row))
            .map(|one| one.crate_name.as_str())
            .collect(),
    }
}

pub fn landed(text: &str, row: &CardEdge, version: &Version, features: &[String]) -> Option<String> {
    let named = match features.is_empty() {
        true => row.features.given().cloned().unwrap_or_default(),
        false => features.to_vec(),
    };
    let in_a_list: Vec<String> = vec![quoted_in_a_list(&named)];
    Some(land_the_line(text, row.key(), &[("version", &[quoted(version.as_str())]), ("features", &in_a_list)]))
}

fn land_the_line(text: &str, key: &str, fields: &[(&str, &[String])]) -> String {
    let landed = fields
        .iter()
        .filter_map(|(name, names)| {
            let value = names.join(", ");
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

pub fn stated_version(line: &str) -> Stated<Version> {
    Stated::from(stated_field(line, "version").as_deref())
}

fn features_of(line: &str) -> Vec<String> {
    let Some(bracketed) = line.split_once("features").and_then(|(_, rest)| {
        let after = &rest[rest.find('[')? + 1..];
        Some(&after[..after.find(']')?])
    }) else {
        return Vec::new();
    };
    bracketed.split('"').skip(1).step_by(2).map(str::to_string).collect()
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
        return bare(stated).filter(|_| wanted == "version");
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

pub fn keep() {
    let mut footprint = Footprint::default();
    crate::rules::relay_service::land_every_card(&mut footprint);
    footprint.forget();
}

const DEPENDENCY_TABLES: [&str; 4] = ["dependencies", "dev-dependencies", "build-dependencies", "workspace.dependencies"];
