use std::path::Path;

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

#[derive(Clone)]
pub struct Written {
    pub crate_name: Settled,
    pub name: String,
    pub path: Option<String>,
    pub package: String,
    pub version: String,
    pub features: Vec<String>,
    pub scope: Option<String>,
    pub card_key: Option<String>,
    pub stands_down: bool,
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
        let same = |held: &Written| {
            let stated = crate_name.as_ref().map(Settled::as_str).unwrap_or_default();
            held.crate_name.as_str() == stated && held.package == package && held.scope == scope
        };
        match out.iter().position(same) {
            Some(at) => {
                if out[at].version.is_empty() {
                    out[at].version = field("version").unwrap_or_default();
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
                let card_key = field("key");
                let stands = match crate_name {
                    Some(crate_name) => vec![crate_name],
                    None => graph_of(&package)
                        .into_iter()
                        .filter(|crate_name| {
                            crate::rules::relay_service::card_states(crate_name.as_str(), scope.as_deref(), &package)
                        })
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
                        scope: scope.clone(),
                        card_key: card_key.clone(),
                        stands_down: false,
                    });
                }
            }
        }
    }
    out
}

/// The crates the mirror resolves that state `package`, read off the cards: a row that names no crate lands on the cards
/// that state the edge, and a card that does not state it answers to a library the row never settles.
fn graph_of(package: &str) -> Vec<Settled> {
    crate::rules::relay_service::cards_of_the_trees()
        .into_iter()
        .filter(|(_, card)| states_package(card, package))
        .filter_map(|(name, _)| Settled::named(name))
        .collect()
}

fn states_package(card: &Path, package: &str) -> bool {
    let Ok(text) = std::fs::read_to_string(card) else {
        return false;
    };
    let lines: Vec<&str> = text.lines().collect();
    let mut at = 0;
    while at < lines.len() {
        let trimmed = lines[at].trim_start_matches('\u{feff}').trim();
        let stated = !trimmed.starts_with(['#', '[']) && trimmed.contains('=');
        let mut whole = lines[at].to_string();
        at += 1;
        while stated && inline_holds(&whole) && at < lines.len() {
            whole.push(' ');
            whole.push_str(lines[at]);
            at += 1;
        }
        if !stated || whole.contains("path =") || !whole.contains(package) {
            continue;
        }
        if let Some(key) = edge_key_of(&whole) {
            if edge_package_of(&whole, key, false) == package {
                return true;
            }
        }
    }
    false
}

pub fn written_features(card: &Path, name: &str, package: &str) -> Vec<String> {
    let Ok(text) = std::fs::read_to_string(card) else {
        return Vec::new();
    };
    let lines: Vec<&str> = text.lines().collect();
    let mut at = 0;
    while at < lines.len() {
        let line = lines[at];
        let trimmed = line.trim_start_matches('\u{feff}').trim();
        let named = !trimmed.starts_with(['#', '[']) && trimmed.contains('=');
        let mut whole = line.to_string();
        at += 1;
        while named && inline_holds(&whole) && at < lines.len() {
            whole.push(' ');
            whole.push_str(lines[at]);
            at += 1;
        }
        if !named {
            continue;
        }
        let Some(key) = edge_key_of(&whole) else {
            continue;
        };
        if key != name && edge_package_of(&whole, key, false) != package {
            continue;
        }
        let features = features_of(&whole);
        if !features.is_empty() {
            return features;
        }
    }
    Vec::new()
}

impl Written {
    pub fn version_str(&self) -> Option<&'static str> {
        let held: &'static str = Box::leak(self.version.clone().into_boxed_str());
        if held.is_empty() {
            None
        } else {
            Some(held)
        }
    }

    pub fn landed_key(&self) -> &'static str {
        let key = self.card_key.clone().unwrap_or_else(|| self.package.clone());
        Box::leak(key.into_boxed_str())
    }

    pub fn scope_str(&self) -> &'static str {
        Box::leak(self.scope.clone().unwrap_or_else(|| "dependencies".to_string()).into_boxed_str())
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

pub fn landed_in(card: &Path, table: &str, key: &str) -> bool {
    let Ok(text) = std::fs::read_to_string(card) else {
        return false;
    };
    let segments: Vec<&str> = table.split('.').collect();
    let header = match segments.last() {
        Some(last) if *last == key => segments[..segments.len() - 1].join("."),
        _ => table.to_string(),
    };
    let mut inside = false;
    let mut at = 0;
    let lines: Vec<&str> = text.lines().collect();
    while at < lines.len() {
        let trimmed = lines[at].trim_start_matches('\u{feff}').trim();
        if trimmed.starts_with('[') {
            inside = trimmed.trim_matches(|one| one == '[' || one == ']').trim() == header;
            at += 1;
            continue;
        }
        if !inside || !trimmed.contains('=') {
            at += 1;
            continue;
        }
        let mut whole = lines[at].to_string();
        at += 1;
        while inline_holds(&whole) && at < lines.len() {
            whole.push(' ');
            whole.push_str(lines[at]);
            at += 1;
        }
        if whole.contains("path =") {
            continue;
        }
        if edge_key_of(&whole).is_some_and(|held| same_crate(held, key)) {
            return true;
        }
    }
    false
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

pub fn land_one_edge(text: &str, key: &str, version: &str, features: &[String]) -> Option<String> {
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
        let at_key = !trimmed.starts_with(['#', '[']) && edge_key_of(&whole).is_some_and(|held| same_crate(held, key));
        if !standing && at_key && whole.contains("path =") {
            out.push_str(&whole);
            continue;
        }
        if !standing && at_key {
            standing = true;
            let written = edge_key_of(&whole).unwrap_or(key);
            let ending = if whole.ends_with('\n') { "\n" } else { "" };
            let landed = features_at_the_card(&whole, features);
            out.push_str(&format!("{}{ending}", edge_line(written, version, &landed, &fields_beside(&whole))));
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
