use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::rewrite::Footprint;

pub const TABLE: &str = "scripts/extended-dependencies.json";

pub const PATCHES: &str = "patches";

/// A crate name a row settles, as the table states it: a row that names no crate states none of these, so the type a written
/// edge carries states a crate or the row wrote no crate at all, and the two readings never share one value.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Settled(String);

impl Settled {
    pub fn named(name: String) -> Option<Self> {
        (!name.is_empty()).then_some(Self(name))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A card's name as the card states it in `[package]`, `None` when the card states none.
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

#[derive(Clone, PartialEq, Eq)]
pub struct Written {
    pub crate_name: Settled,
    pub name: String,
    pub path: Option<String>,
    pub package: String,
    pub version: String,
    pub features: Vec<String>,
    /// The place the row states this edge in, `None` when the row states none: a row that names no crate leaves the table to
    /// the card, and such a row states only the series the edge answers to.
    pub place: Option<String>,
}

fn groups(face: Option<&serde_json::Value>) -> Vec<serde_json::Value> {
    let Some(held) = face.and_then(|one| one.as_object()) else {
        return Vec::new();
    };
    let mut rows = Vec::new();
    for (at, group) in held {
        if at.starts_with('_') {
            continue;
        }
        let Some(edges) = group.as_array() else {
            continue;
        };
        rows.extend(edges.iter().cloned());
    }
    rows
}

pub fn declared() -> Vec<Written> {
    let Some(root) = crate::sources::workspace_root() else {
        return Vec::new();
    };
    let Ok(text) = std::fs::read_to_string(root.join(TABLE)) else {
        return Vec::new();
    };
    let Ok(table) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Vec::new();
    };
    let features = groups(table.get("features"));
    let series = groups(table.get("series"));
    let mut out: Vec<Written> = Vec::new();
    let mut cards = CardNames::default();
    for edge in features.iter().chain(series.iter()) {
        let field = |key: &str| edge.get(key).and_then(|one| one.as_str()).map(str::to_string);
        let Some(package) = field("package") else {
            continue;
        };
        let scope = field("scope");
        let features: Vec<String> = edge
            .get("features")
            .and_then(|one| one.as_array())
            .map(|names| names.iter().filter_map(|one| one.as_str().map(str::to_string)).collect())
            .unwrap_or_default();
        let crate_name = field("crate").and_then(Settled::named);
        let same = |held: &Written| held.crate_name == crate_name && held.package == package;
        match out.iter().position(same) {
            Some(at) => {
                if out[at].version.is_empty() {
                    out[at].version = field("version").unwrap_or_default();
                }
                if out[at].place.is_none() {
                    out[at].place = scope;
                }
                for feature in features {
                    if !out[at].features.contains(&feature) {
                        out[at].features.push(feature);
                    }
                }
            }
            None => {
                let name = field("name").unwrap_or_else(|| package.clone());
                let version = field("version").unwrap_or_default();
                let stands = match crate_name {
                    Some(crate_name) => vec![crate_name],
                    None => cards
                        .of_the_cards()
                        .iter()
                        .filter(|(_, card)| states_package(&edges_of(card), scope.as_deref(), &package))
                        .filter_map(|(crate_name, _)| Settled::named(crate_name.clone()))
                        .collect::<Vec<Settled>>(),
                };
                for crate_name in stands {
                    out.push(Written {
                        crate_name,
                        name: name.clone(),
                        path: field("path"),
                        package: package.clone(),
                        version: version.clone(),
                        features: features.clone(),
                        place: scope.clone(),
                    });
                }
            }
        }
    }
    out
}

/// The cards one pass reads, each with the name its own `[package]` states: the pass reads them once and holds them while it
/// lands each row it reads.
#[derive(Default)]
struct CardNames {
    held: BTreeMap<PathBuf, Option<String>>,
    found: Vec<(String, PathBuf)>,
}

impl CardNames {
    fn of_the_cards(&mut self) -> &[(String, PathBuf)] {
        if self.held.is_empty() {
            for (_, card) in crate::rules::relay_service::cards_of_the_trees() {
                let name = card_name(&card);
                self.held.entry(card).or_insert(name);
            }
            self.found = self
                .held
                .iter()
                .filter_map(|(card, name)| name.clone().map(|name| (name, card.clone())))
                .collect();
        }
        &self.found
    }
}

/// The edges a card states, read once: every reader of one card reads this and none reads the text again. A card states an
/// edge under a key of a dependency table, and a line stated under any other table is no edge of it. A card that states a
/// line beside a place, or under a key that is not the package it settles, states the edge to nothing, so the two leave the
/// reading here. `[package]` is no dependency table, so the name it states is no edge either.
fn edges_of(card: &Path) -> Vec<Stated> {
    let Ok(text) = std::fs::read_to_string(card) else {
        return Vec::new();
    };
    let lines: Vec<&str> = text.lines().collect();
    let mut out: Vec<Stated> = Vec::new();
    let mut at = 0;
    let mut table = String::new();
    while at < lines.len() {
        let line = lines[at];
        let trimmed = line.trim_start_matches('\u{feff}').trim();
        at += 1;
        if trimmed.starts_with('[') {
            let inner = trimmed.trim_start_matches('[').trim_end_matches(']').trim();
            table = inner.to_string();
            continue;
        }
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with('.') || !trimmed.contains('=') {
            continue;
        }
        if !states_dependency(table.as_str()) {
            continue;
        }
        let mut whole = String::from(line);
        while inline_holds(&whole) && at < lines.len() {
            whole.push(' ');
            whole.push_str(lines[at]);
            at += 1;
        }
        let Some(key) = edge_key_of(&whole) else {
            continue;
        };
        let package = edge_package_of(&whole, key, false);
        out.push(Stated {
            table: table.clone(),
            key: key.to_string(),
            package,
            features: features_of(&whole),
            stated: key == package && !whole.contains("path ="),
        });
    }
    out
}

struct Stated {
    table: String,
    key: String,
    package: String,
    features: Vec<String>,
    stated: bool,
}

fn states_package(stated: &[Stated], table: Option<&str>, package: &str) -> bool {
    stated.iter().any(|edge| {
        edge.stated
            && same_crate(&edge.key, package)
            && table.is_none_or(|held| place_of(held).is_none_or(|(table, _)| table == edge.table))
    })
}

/// A card states an edge under the table its section names: the section name is the table name, so a table is a dependency
/// table when it is one of the three, or when it states one of the three below a section it opens.
fn states_dependency(table: &str) -> bool {
    DEPENDENCY_TABLES
        .iter()
        .any(|name| table == *name || table.strip_suffix(name).is_some_and(|above| above.ends_with('.')))
}

const DEPENDENCY_TABLES: [&str; 3] = ["dependencies", "dev-dependencies", "build-dependencies"];

/// The place of a crate inside one name the table states against it: a name whose last segment is not the crate names the
/// table holding it, and a name that is a table names the table itself.
fn place_of(named: &str) -> Option<(&str, &str)> {
    named.rsplit_once('.')
}

pub fn written_features(card: &Path, name: &str, package: &str) -> Vec<String> {
    edges_of(card)
        .into_iter()
        .find(|edge| (edge.key == name || edge.package == package) && !edge.features.is_empty())
        .map(|edge| edge.features)
        .unwrap_or_default()
}

impl Written {
    pub fn version_str(&self) -> Option<&str> {
        let held: &str = &self.version;
        (!held.is_empty()).then_some(held)
    }

    pub fn features_at(&self, card: &Path) -> Vec<String> {
        if !self.features.is_empty() {
            return self.features.clone();
        }
        written_features(card, &self.name, &self.package)
    }
}

pub fn same_crate(card_name: &str, table_name: &str) -> bool {
    card_name.replace('-', "_") == table_name.replace('-', "_")
}

/// The line of one crate in a card: `place` names where the row states it, and a name that is the table states the key the
/// crate itself stands under.
pub fn edge_line_of(card: &Path, place: &str, package: &str) -> Option<String> {
    let (table, key) = place_of(place).unwrap_or((place, package));
    edges_of(card)
        .iter()
        .find(|edge| edge.table == table && same_crate(&edge.key, key))
        .map(|edge| format!("{table}.{}", edge.key))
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

pub fn edge_package_of(line: &str, key: &str, in_scope: bool) -> String {
    let Some(cut) = line.find('=') else {
        return key.to_string();
    };
    let rest = &line[cut + 1..];
    let body = rest.trim();
    let body = body.strip_prefix('{').unwrap_or(body);
    let body = body.rsplit_once('}').map(|(head, _)| head).unwrap_or(body);
    for part in split_fields(body) {
        let part = part.trim();
        let Some((name, value)) = part.split_once('=') else {
            continue;
        };
        if name.trim() != "package" {
            continue;
        }
        let value = value.trim();
        let Some(quote @ ('"' | '\'')) = value.chars().next() else {
            continue;
        };
        return value[1..].split(quote).next().unwrap_or(key).to_string();
    }
    let _ = in_scope;
    key.to_string()
}

pub fn features_of(line: &str) -> Vec<String> {
    let Some(at) = line.find("features") else {
        return Vec::new();
    };
    let rest = &line[at + "features".len()..];
    let Some(open) = rest.find('[') else {
        return Vec::new();
    };
    let after = &rest[open + 1..];
    let Some(close) = after.find(']') else {
        return Vec::new();
    };
    after[..close]
        .split('"')
        .enumerate()
        .filter(|(index, _)| index % 2 == 1)
        .map(|(_, name)| name.to_string())
        .collect()
}

fn split_fields(body: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut depth = 0usize;
    let mut quote: Option<char> = None;
    let mut field = String::new();
    for one in body.chars() {
        match quote {
            Some(held) => {
                if one == held {
                    quote = None;
                }
                field.push(one);
            }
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
                ',' if depth == 0 => {
                    out.push(std::mem::take(&mut field));
                }
                _ => field.push(one),
            },
        }
    }
    if !field.trim().is_empty() {
        out.push(field);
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
            Some(held) => {
                if one == held {
                    quote = None;
                }
            }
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

/// The fields an edge states beside its version, as the card writes them: a card that states the same edge twice states two
/// statements of one crate, so the table a landed edge stands in keeps the fields the card wrote and none the table did not
/// name. A `workspace = true` is the card deferring to the root table, so it leaves with the version the table lands.
pub fn fields_beside(whole: &str) -> Vec<(String, String)> {
    let Some(cut) = whole.find('=') else {
        return Vec::new();
    };
    let body = whole[cut + 1..].trim();
    let body = body.strip_prefix('{').unwrap_or(body);
    let body = body.rsplit_once('}').map(|(head, _)| head).unwrap_or(body);
    let mut out: Vec<(String, String)> = Vec::new();
    for part in split_fields(body) {
        let part = part.trim();
        let Some((name, value)) = part.split_once('=') else {
            continue;
        };
        let name = name.trim();
        let value = value.trim();
        if name.is_empty() || name == "version" || name == "workspace" {
            continue;
        }
        if out.iter().any(|(held, _)| held == name) {
            continue;
        }
        out.push((name.to_string(), value.to_string()));
    }
    out
}

fn edge_line(key: &str, version: &str, features: &[String], beside: &[(String, String)]) -> String {
    let mut fields: Vec<String> = Vec::new();
    if !version.is_empty() {
        fields.push(format!("version = \"{version}\""));
    }
    if !features.is_empty() {
        let names: Vec<String> = features.iter().map(|name| format!("\"{name}\"")).collect();
        fields.push(format!("features = [{}]", names.join(", ")));
    }
    for (name, value) in beside {
        if name == "features" {
            continue;
        }
        fields.push(format!("{name} = {value}"));
    }
    format!("{key} = {{ {} }}", fields.join(", "))
}

/// The key a line states, `package` included: a line that states no package stands under its own key.
pub fn key_of(line: &str) -> Option<String> {
    let key = line.split_once('=')?.0;
    Some(key.split('.').next()?.trim().to_string()).filter(|key| !key.is_empty())
}

/// Lands the series on the line of one crate the card states: `name` is the table holding the line, and a name that is the
/// table leaves the key as the card wrote it.
pub fn land_one_edge(text: &str, name: &str, version: &str, features: &[String]) -> Option<String> {
    let said = place_of(name);
    let at_the_line = |held: &str| said.is_none_or(|(_, key)| same_crate(held, key));
    let mut out = String::with_capacity(text.len());
    let mut standing = false;
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let mut at = 0;
    while at < lines.len() {
        let line = lines[at];
        let trimmed = line.trim();
        let mut whole = String::from(line);
        at += 1;
        while inline_holds(&whole) && at < lines.len() {
            whole.push_str(lines[at]);
            at += 1;
        }
        let at_key = !trimmed.starts_with(['#', '[']) && edge_key_of(&whole).is_some_and(at_the_line);
        if !standing && at_key && whole.contains("path =") {
            out.push_str(&whole);
            continue;
        }
        if !standing && at_key {
            standing = true;
            let ending = if whole.ends_with('\n') { "\n" } else { "" };
            let landed = features_at_the_card(&whole, features);
            match key_of(&whole) {
                Some(key) => {
                    out.push_str(&format!("{}{ending}", edge_line(&key, version, &landed, &fields_beside(&whole))))
                }
                None => out.push_str(&whole),
            }
            continue;
        }
        out.push_str(&whole);
    }
    standing.then_some(out)
}

/// The features the landed edge states: the ones the table names, and the ones the card already wrote where the table names
/// none, since a field the card carries beside a version the table settles is a promise the card inherits.
fn features_at_the_card(whole: &str, named: &[String]) -> Vec<String> {
    if !named.is_empty() {
        return named.to_vec();
    }
    features_of(whole)
}

pub fn keep() -> Footprint {
    let mut footprint = Footprint::default();
    crate::rules::relay_service::land_every_card(&mut footprint);
    footprint
}
