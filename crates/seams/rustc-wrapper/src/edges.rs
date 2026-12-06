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

fn named(one: &str) -> Option<&str> {
    let one = one.trim();
    (!one.is_empty() && one.chars().all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-')).then_some(one)
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum TableName {
    Dependencies,
    DevDependencies,
    BuildDependencies,
    WorkspaceDependencies,
}

impl TableName {
    fn of(name: &str) -> Option<Self> {
        match name {
            "dependencies" => Some(Self::Dependencies),
            "dev-dependencies" => Some(Self::DevDependencies),
            "build-dependencies" => Some(Self::BuildDependencies),
            "workspace.dependencies" => Some(Self::WorkspaceDependencies),
            _ => None,
        }
    }

    fn holds(&self, header: &str) -> bool {
        Header::of(header).is_some_and(|held| held.table().is_some_and(|table| table == *self))
    }
}

pub enum Storage {
    Target(String),
    Workspace,
}

pub struct Header {
    storage: Storage,
    named: Vec<String>,
    sub: Option<Key>,
}

impl Header {
    pub fn of(header: &str) -> Option<Self> {
        let name = header.trim_start_matches('\u{feff}').trim();
        let name = match name.strip_prefix("[[") {
            Some(array) => array.strip_suffix("]]")?,
            None => name.strip_prefix('[')?.strip_suffix(']')?,
        };
        Self::of_a_name(name)
    }

    fn of_a_name(name: &str) -> Option<Self> {
        let mut segments = name.split('.').map(segment_of).collect::<Option<Vec<String>>>()?.into_iter();
        let head = segments.next()?;
        let storage = match head.as_str() {
            "target" => Storage::Target(segments.next()?),
            "workspace" | "dependencies" | "dev-dependencies" | "build-dependencies" => Storage::Workspace,
            _ => return None,
        };
        let mut named = vec![head];
        let mut sub: Option<Key> = None;
        for segment in segments {
            match sub {
                Some(_) => return None,
                None if is_dependency_table(&named) => sub = Some(Key::of(&segment)?),
                None => named.push(segment),
            }
        }
        Some(Self { storage, named, sub })
    }

    fn table(&self) -> Option<TableName> {
        match self.storage {
            Storage::Target(_) => TableName::of(self.named.last()?),
            Storage::Workspace => {
                let stated = self.named.join(".");
                let whole = matches!(stated.as_str(), "workspace.dependencies" | "dependencies");
                let under = whole && (self.sub.is_some() || self.named.len() == 1);
                under.then(|| TableName::of(&stated)).flatten()
            }
        }
    }
}

fn scoped(name: &str) -> Option<String> {
    (!name.is_empty()).then(|| name.to_string())
}

fn is_dependency_table(named: &[String]) -> bool {
    let whole = named.join(".");
    matches!(whole.as_str(), "dependencies" | "dev-dependencies" | "build-dependencies" | "workspace.dependencies")
}

fn segment_of(segment: &str) -> Option<String> {
    let bare = segment.trim();
    match bare.strip_prefix(['"', '\'']) {
        Some(quoted) => quoted.strip_suffix(bare.get(..1)?).and_then(scoped),
        None => named(bare).map(str::to_string),
    }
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

impl CardAnchors {
    pub fn holds(&self, row: &TableEdge) -> bool {
        self.on(row).is_some()
    }

    pub fn on(&self, row: &TableEdge) -> Option<&CardEdge> {
        self.rows.iter().find(|one| one.table == row.table && one.key() == row.key.as_str())
    }
}

pub struct TableEdge {
    pub card: Option<CrateName>,
    pub package: Package,
    pub table: TableName,
    pub key: Key,
    pub version: Stated<Version>,
    pub features: Stated<Vec<String>>,
    pub path: Option<String>,
}

impl TableEdge {
    fn of_a_scope(scope: &str) -> Option<Self> {
        let (table, key) = scope.rsplit_once('.')?;
        let key = Key::of(key)?;
        Some(Self {
            card: None,
            package: Package(key.as_str().to_string()),
            table: Header::of_a_name(table)?.table()?,
            key,
            version: Stated::None,
            features: Stated::None,
            path: None,
        })
    }

    fn line_in<'a>(&self, card: &'a str) -> Option<&'a str> {
        let mut inside = false;
        for line in rows_stated(card) {
            let trimmed = line.trim_start_matches('\u{feff}').trim();
            if trimmed.starts_with('[') {
                inside = self.table.holds(trimmed);
                continue;
            }
            if inside && key_of(trimmed).is_some_and(|key| key == self.key.as_str()) {
                return Some(trimmed);
            }
        }
        None
    }
}

pub struct CardEdge {
    pub package: Package,
    pub table: TableName,
    pub path: Option<String>,
    pub version: Stated<Version>,
    pub features: Vec<String>,
    pub origin: Option<String>,
}

impl CardEdge {
    pub fn key(&self) -> &str {
        &self.table.key
    }

    fn of(table: &TableName, key: &Key, line: &str) -> Self {
        Self {
            package: Package(key.as_str().to_string()),
            table: table.clone(),
            path: None,
            version: stated_version(line),
            features: features_of(line),
            origin: Some(line.to_string()),
        }
    }
}

pub struct CardAnchors {
    pub crate_name: CrateName,
    pub rows: Vec<CardEdge>,
}

pub fn same_crate(card_name: &str, table_name: &str) -> bool {
    card_name.replace('-', "_") == table_name.replace('-', "_")
}

pub fn single_line(line: &str, version: &Version, features: &[String]) -> String {
    let landed = stated_fields(&[("version", quoted(version.as_str())), ("features", quoted_in_a_list(features))]);
    format!("{} = {{ {landed} }}", key_of(line).unwrap_or_default())
}

pub fn landed(text: &str, row: &CardEdge, version: &Version) -> String {
    let in_a_list = quoted_in_a_list(&row.features);
    let landed = stated_fields(&[("version", quoted(version.as_str())), ("features", in_a_list)]);
    let replacement = format!("{} = {{ {landed} }}", row.key());
    let mut out = String::with_capacity(text.len() + landed.len());
    let mut inside = false;
    for line in rows_stated(text) {
        let opening = line.trim_start_matches('\u{feff}').trim();
        if opening.starts_with('[') {
            inside = row.table.holds(opening);
        }
        let at_the_row = inside && key_of(opening).is_some_and(|key| key == row.key());
        match at_the_row {
            true => {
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

fn stated_fields(fields: &[(&str, String)]) -> String {
    fields
        .iter()
        .filter_map(|(name, value)| (!value.is_empty()).then(|| format!("{name} = {value}")))
        .collect::<Vec<String>>()
        .join(", ")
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
            let Some(TableEdge { table, key, .. }) = field("scope").as_deref().and_then(TableEdge::of_a_scope) else {
                eprintln!(
                    "[lvpa-wrapper] FATAL: a row of {} states {row} and no scope this pass can read, so nothing says \
                     which card it lands on and which card it names. Nothing is rewritten.",
                    TABLE
                );
                exit(97);
            };
            let package = field("package").as_deref().and_then(Package::of).unwrap_or(Package(key.as_str().to_string()));
            let card = names_the_crate.then(|| field("crate")).flatten().as_deref().and_then(CrateName::of);
            let features = features_of_a_row(&row);
            let (version, path) = (Stated::from(field("version").as_deref()), field("path"));
            match out.entry((card.clone(), package.clone())) {
                std::collections::btree_map::Entry::Occupied(mut stood) => {
                    let edge = stood.get_mut();
                    if edge.version.given().is_none() {
                        edge.version = version;
                    }
                    match edge.features.given_mut().filter(|_| matches!(features, Stated::Given(_))) {
                        Some(stated) => stated.extend(features.given().cloned().unwrap_or_default()),
                        None => edge.features = features,
                    }
                }
                std::collections::btree_map::Entry::Vacant(none) => {
                    none.insert(TableEdge { card, package, table, key, version, features, path });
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

pub fn anchors_of(crate_name: &str, card: &Path, rows: &[TableEdge]) -> CardAnchors {
    CardAnchors {
        crate_name: CrateName::of(crate_name).unwrap_or_else(|| CrateName(crate_name.to_string())),
        rows: edges_of(card, rows),
    }
}

fn edges_of(card: &Path, rows: &[TableEdge]) -> Vec<CardEdge> {
    let Ok(text) = std::fs::read_to_string(card) else {
        return Vec::new();
    };
    rows.iter().filter_map(|row| edge_of(&text, row)).collect()
}

fn edge_of(card: &str, row: &TableEdge) -> Option<CardEdge> {
    let Some(line) = row.line_in(card) else {
        eprintln!(
            "[lvpa-wrapper] SKIP: {} states the edge {} of the row `{}`, and the card states no such line, so that row \
             lands nowhere and the card stands as it was.",
            TABLE,
            row.package.as_str(),
            row.key.as_str()
        );
        return None;
    };
    Some(CardEdge::of(&row.table, &row.key, line))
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
    let footprint = crate::rules::relay_service::land_every_card(Footprint::default());
    footprint.forget();
}
