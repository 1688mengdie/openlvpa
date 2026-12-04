use std::path::{Path, PathBuf};

use crate::rewrite::Footprint;
use crate::sources;

pub const TABLE: &str = "scripts/extended-dependencies.json";

/// Where each patch states the source it anchors in. A patch lands on one statement of one file, and that pair stands
/// in the patch's own declaration: the dependency table states no patch, so it names no file either.
pub const PATCHES: &str = "patches";

#[derive(Clone)]
pub struct Written {
    pub crate_name: String,
    pub name: String,
    pub path: Option<String>,
    pub package: String,
    pub version: String,
    pub features: Vec<String>,
    pub scope: Option<String>,
    pub card_key: Option<String>,
    pub stands_down: bool,
}

/// The faces this table carries, stated here as the one reading every reader of it uses: a key outside the faces a
/// reader settles is a key no reader reaches, and it stops the pass rather than standing unread.
const FACES: [&str; 2] = ["series", "features"];

fn groups(path: &Path, table: &serde_json::Map<String, serde_json::Value>, face: &str) -> Vec<serde_json::Value> {
    for at in table.keys() {
        if !at.starts_with('_') && !FACES.contains(&at.as_str()) {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} key `{at}` stands beside {} and this table settles crates on those faces \
                 alone, so no row of `{at}` reaches a card",
                path.display(),
                FACES.map(|one| format!("`{one}`")).join(" and ")
            );
            std::process::exit(97);
        }
    }
    let Some(face_table) = table.get(face) else {
        return Vec::new();
    };
    let Some(held) = face_table.as_object() else {
        eprintln!("[lvpa-wrapper] FATAL: {} key `{face}` is not an object of groups", path.display());
        std::process::exit(97);
    };
    let mut rows = Vec::new();
    for (at, group) in held {
        if at.starts_with('_') {
            continue;
        }
        let Some(edges) = group.as_array() else {
            eprintln!("[lvpa-wrapper] FATAL: {} key `{face}.{at}` is not a list of edges", path.display());
            std::process::exit(97);
        };
        rows.extend(edges.iter().cloned());
    }
    rows
}

pub fn declared() -> Vec<Written> {
    let root = sources::repository_root();
    let path = root.join(TABLE);
    let Ok(text) = std::fs::read_to_string(&path) else {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} is not readable, so the edges this pass lands stand nowhere and cargo would \
             resolve the graphs the trees wrote instead. Nothing is rewritten.",
            path.display()
        );
        std::process::exit(97);
    };
    let table: serde_json::Value = match serde_json::from_str(&text) {
        Ok(parsed) => parsed,
        Err(error) => {
            eprintln!("[lvpa-wrapper] FATAL: {} does not read as the edge table ({error}), so no edge stands anywhere", path.display());
            std::process::exit(97);
        }
    };
    let Some(lists) = table.as_object() else {
        eprintln!("[lvpa-wrapper] FATAL: {} holds no object, so it names no crate and no edge", path.display());
        std::process::exit(97);
    };
    let features = groups(&path, lists, "features");
    let series = groups(&path, lists, "series");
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
        let crate_name = field("crate");
        let same = |held: &Written| {
            held.crate_name == crate_name.clone().unwrap_or_default() && held.package == package && held.scope == scope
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
                    Some(crate_name) => vec![(crate_name, None)],
                    None => graph_of(&package)
                        .into_iter()
                        .filter(|(crate_name, _)| crate::rules::relay_service::landed_in_rows(crate_name, scope.as_deref(), &package))
                        .collect(),
                };
                for (crate_name, named) in stands {
                    out.push(Written {
                        crate_name,
                        name: named.clone().unwrap_or_else(|| name.clone()),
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

/// The crates a `series` row stands for, as the one series of the whole graph: every crate the mirror resolves, with the
/// name each seam gives that line where a seam takes it in.
fn graph_of(package: &str) -> Vec<(String, Option<String>)> {
    let mut out: Vec<(String, Option<String>)> =
        crate::rules::relay_service::relay_graph().into_iter().map(|name| (name, None)).collect();
    for spec in crate::rules::registered() {
        let stated = spec.dependencies.iter().chain(spec.seams.iter().flat_map(|seam| seam.dependencies.iter()));
        for dependency in stated {
            let reads = dependency.package == package;
            let held = out.iter_mut().find(|(name, _)| same_crate(name, spec.package));
            if let (true, Some((_, named @ None))) = (reads, held) {
                *named = Some(dependency.name.to_string());
            }
        }
    }
    out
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

    pub fn landed_name(&self) -> &'static str {
        Box::leak(self.package.replace('-', "_").into_boxed_str())
    }

    pub fn package_str(&self) -> &'static str {
        Box::leak(self.package.clone().into_boxed_str())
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
            let stated = trimmed.trim_matches(|one| one == '[' || one == ']').trim();
            inside = stated == header;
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

pub fn settle_cards() {}

pub fn card_at(crate_root: &Path) -> PathBuf {
    let mut cursor = crate_root;
    loop {
        let held = cursor.join(crate::sources::HOST_MANIFEST);
        if held.is_file() {
            return held;
        }
        match cursor.parent() {
            Some(parent) => cursor = parent,
            None => {
                eprintln!(
                    "[lvpa-wrapper] FATAL: {} stands under no card, so the edges it is given stand in no manifest \
                     and the lock this run reads carries none of them",
                    crate_root.display()
                );
                std::process::exit(97);
            }
        }
    }
}

pub fn edges_of_the_seams() -> Vec<Written> {
    let mut out: Vec<Written> = Vec::new();
    for spec in crate::rules::registered() {
        let mut held: Vec<&crate::rules::SeamDependency> = spec.dependencies.iter().collect();
        for seam in spec.seams {
            for dependency in seam.dependencies {
                if !held.iter().any(|one| std::ptr::eq(*one, dependency)) {
                    held.push(dependency);
                }
            }
        }
        for dependency in held {
            let edge = Written {
                crate_name: spec.package.to_string(),
                name: dependency.name.to_string(),
                path: Some(dependency.path.to_string()),
                package: dependency.package.to_string(),
                version: dependency.version.unwrap_or_default().to_string(),
                features: dependency.features.to_vec(),
                scope: Some(dependency.scope_of()).filter(|held| !held.is_empty()),
                card_key: Some(dependency.declared_name()),
                stands_down: dependency.stands_down,
            };
            if !out.iter().any(|one| one.lands_as(&edge)) {
                out.push(edge);
            }
        }
    }
    out
}

impl Written {
    fn lands_as(&self, other: &Self) -> bool {
        same_crate(&self.crate_name, &other.crate_name)
            && self.package == other.package
            && self.scope == other.scope
            && self.path == other.path
            && self.version == other.version
            && self.features == other.features
            && self.card_key == other.card_key
            && self.stands_down == other.stands_down
    }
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

pub fn rest_of(line: &str) -> Vec<(String, String)> {
    let Some(cut) = line.find('=') else {
        return Vec::new();
    };
    let whole = line[cut + 1..].trim();
    let Some(body) = whole.strip_prefix('{').and_then(|rest| rest.rsplit_once('}').map(|(head, _)| head)) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for part in split_fields(body) {
        let part = part.trim();
        let Some((key, value)) = part.split_once('=') else {
            continue;
        };
        let key = key.trim();
        if key.is_empty() || key == "features" || key == "package" {
            continue;
        }
        out.push((key.to_string(), value.trim().to_string()));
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

pub fn single_line(key: &str, version: &str, carried: &[(String, String)], features: &[String]) -> String {
    let mut fields: Vec<String> = Vec::new();
    let inherited = carried.iter().any(|(name, value)| name == "workspace" && value == "true");
    let stated = carried.iter().find(|(name, _)| name == "version").map(|(_, value)| value.clone());
    let held = if version.is_empty() { stated } else { Some(format!("\"{version}\"")) };
    if !inherited {
        match held {
            Some(value) => fields.push(format!("version = {value}")),
            None => {
                eprintln!(
                    "[lvpa-wrapper] FATAL: the edge `{key}` lands with no series: {} states no row of its `series` face \
                     for it and its card carries no version, so the edge that would be written promises the resolver \
                     nothing. Nothing is rewritten.",
                    TABLE
                );
                std::process::exit(97);
            }
        }
    }
    if !features.is_empty() {
        let names: Vec<String> = features.iter().map(|name| format!("\"{name}\"")).collect();
        fields.push(format!("features = [{}]", names.join(", ")));
    }
    for (name, value) in carried {
        if name == "version" || (inherited && name == "workspace") {
            continue;
        }
        fields.push(format!("{name} = {value}"));
    }
    if inherited {
        fields.insert(0, "workspace = true".to_string());
    }
    format!("{key} = {{ {} }}", fields.join(", "))
}

fn inline_holds(line: &str) -> bool {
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

pub fn land_one_edge(text: &str, key: &str, version: &str, features: &[String], manifest: &Path) -> Result<String, String> {
    let mut out = String::with_capacity(text.len());
    let mut standing = false;
    let mut inherited = false;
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
            inherited = true;
            out.push_str(&whole);
            continue;
        }
        if !standing && at_key {
            standing = true;
            let written = edge_key_of(&whole).unwrap_or(key);
            let carried = rest_of(&whole);
            let ending = if whole.ends_with('\n') { "\n" } else { "" };
            out.push_str(&format!("{}{ending}", single_line(written, version, &carried, features)));
            continue;
        }
        out.push_str(&whole);
    }
    if standing {
        return Ok(out);
    }
    if inherited {
        return Err(format!(
            "{} states `{key}` only as an edge of its own path, and the series {version} the table holds for that crate \
             would stand over no registry line: the crate reads that version through the path its card states",
            manifest.display()
        ));
    }
    Err(format!(
        "{} carries no `{key}` edge, and the series {version} lands for it would stand over no line",
        manifest.display()
    ))
}
pub fn keep() {
    let mut footprint = Footprint::default();
    keep_the_trees_own();
    land_every_card(&mut footprint);
    footprint.forget();
}

fn bytes_of(bytes: &[u8]) -> String {
    let held = String::from_utf8_lossy(bytes).into_owned();
    if held.as_bytes() == bytes {
        return format!("text:{held}");
    }
    let mut hex = String::from("bytes:");
    for one in bytes {
        hex.push_str(&format!("{one:02x}"));
    }
    hex
}

fn bytes_again(held: &str) -> Vec<u8> {
    if let Some(text) = held.strip_prefix("text:") {
        return text.as_bytes().to_vec();
    }
    let hex = held.strip_prefix("bytes:").unwrap_or_default();
    let mut out = Vec::with_capacity(hex.len() / 2);
    for pair in hex.as_bytes().chunks(2) {
        if let Ok(one) = u8::from_str_radix(std::str::from_utf8(pair).unwrap_or("0"), 16) {
            out.push(one);
        }
    }
    out
}

fn kept_cards() -> std::path::PathBuf {
    sources::repository_root().join(sources::WORK_ROOT).join("extended-dependencies.take.json")
}

fn keep_the_trees_own() {
    let held = kept_cards();
    if let Some(directory) = held.parent() {
        let _ = std::fs::create_dir_all(directory);
    }
    let mut kept = serde_json::Map::new();
    for card in crate::rules::relay_service::cards_to_keep() {
        let at = card.to_string_lossy().to_string();
        if let Ok(bytes) = std::fs::read(&card) {
            kept.insert(at, serde_json::Value::String(bytes_of(&bytes)));
        }
    }
    let body = serde_json::to_string(&kept).unwrap_or_else(|error| {
        eprintln!(
            "[lvpa-wrapper] FATAL: the cards kept before the graph is read do not write as {} ({error}), so the trees \
             stand at the series this repository lands with nothing saying which row to put back",
            held.display()
        );
        std::process::exit(97);
    });
    if let Err(error) = std::fs::write(&held, body) {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} cannot be written ({error}), so the bytes the trees wrote stand nowhere and the \
             pass that closes the reading puts no card back",
            held.display()
        );
        std::process::exit(97);
    }
}

pub fn put_back() {
    let held = kept_cards();
    let text = match std::fs::read_to_string(&held) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return,
        Err(error) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} cannot be read back ({error}), so the cards the reading wrote stand at the \
                 series this repository landed and nothing here says which rows to put back",
                held.display()
            );
            std::process::exit(97);
        }
    };
    let Ok(kept) = serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(&text) else {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} does not read as the cards kept before the graph was read, so the trees stay at \
             the series this repository landed and nothing here says which row to put back",
            held.display()
        );
        std::process::exit(97);
    };
    for (at, body) in kept {
        let Some(body) = body.as_str() else {
            continue;
        };
        if let Err(error) = std::fs::write(&at, bytes_again(body)) {
            eprintln!(
                "[lvpa-wrapper] FATAL: {at} cannot be put back as its tree wrote it ({error}), so a tree stands at the \
                 series this repository landed"
            );
            std::process::exit(97);
        }
    }
    if let Err(error) = std::fs::remove_file(&held) {
        if error.kind() != std::io::ErrorKind::NotFound {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} cannot be removed once its cards stand back ({error}), and the working root \
                 keeps nothing of the reading it settled",
                held.display()
            );
            std::process::exit(97);
        }
    }
}

pub fn land_every_card(footprint: &mut Footprint) -> Vec<String> {
    let root = sources::repository_root();
    let _taking = stated::Held::take(&root);
    let mut landed = crate::rules::relay_service::land_every_card(footprint);
    landed.extend(land_the_seam_edges(footprint));
    for line in &landed {
        println!("[lvpa-wrapper] edge landed: {line}");
    }
    landed
}

fn land_the_seam_edges(footprint: &mut Footprint) -> Vec<String> {
    let mut landed_here = Vec::new();
    let mut done: Vec<(String, String)> = Vec::new();
    for (name, card) in crate::rules::relay_service::cards_of_the_trees() {
        let mut mine: Vec<Written> = edges_of_the_seams()
            .into_iter()
            .filter(|edge| same_crate(&name, &edge.crate_name))
            .filter(|edge| !edge.stands_down)
            .collect();
        mine.sort_by(|one, other| one.package.cmp(&other.package));
        mine.dedup_by(|one, other| one.lands_as(other));
        for edge in mine {
            let at = (name.clone(), edge.package.clone());
            if done.contains(&at) {
                continue;
            }
            done.push(at);
            let Some(root) = workspace_root() else {
                return landed_here;
            };
            let held = root.join(edge.path.clone().unwrap_or_default());
            if !held.join(sources::HOST_MANIFEST).is_file() {
                eprintln!(
                    "[lvpa-wrapper] FATAL: {} states the edge {} whose seam {} stands nowhere under {}, so the edge the \
                     lock stands over resolves to no crate",
                    crate::edges::TABLE,
                    edge.package,
                    edge.name,
                    root.display()
                );
                footprint.restore();
                std::process::exit(97);
            }
            let line = match table_holds(&card, "workspace.dependencies", edge.landed_key()) {
                true => format!("{} = {{ workspace = true }}", edge.landed_key()),
                false => match edge.version_str() {
                    Some(series) => single_line(edge.landed_key(), series, &[], &edge.features),
                    None => format!(
                        "{} = {{ package = \"{}\", path = \"{}\" }}",
                        edge.landed_key(),
                        edge.package,
                        relative_to(&held, card.parent().unwrap_or(Path::new(".")))
                    ),
                },
            };
            let original = std::fs::read(&card).unwrap_or_default();
            let text = String::from_utf8_lossy(&original).into_owned();
            let landed = match stand_the_line(&text, edge.landed_key(), &line) {
                Ok(landed) => landed,
                Err(error) => {
                    eprintln!(
                        "[lvpa-wrapper] FATAL: the edge {} the crate {name} owes cannot be landed in {}: {error}",
                        edge.package,
                        card.display()
                    );
                    footprint.restore();
                    std::process::exit(93);
                }
            };
            if landed.as_bytes() == original.as_slice() {
                landed_here.push(format!("{} {} at {} (already stood)", edge.package, edge.version, card.display()));
                continue;
            }
            footprint.files.push(crate::rewrite::Restored {
                path: card.clone(),
                original: Some(original),
            });
            if let Err(error) = std::fs::write(&card, landed.as_bytes()) {
                eprintln!(
                    "[lvpa-wrapper] FATAL: the edge {} the crate {name} owes cannot be landed in {}: {error}",
                    edge.package,
                    card.display()
                );
                footprint.restore();
                std::process::exit(93);
            }
            landed_here.push(format!("{} {} at {}", edge.package, edge.version, card.display()));
        }
    }
    landed_here
}

fn table_holds(card: &Path, table: &str, key: &str) -> bool {
    let Ok(text) = std::fs::read_to_string(card) else {
        return false;
    };
    let header = format!("[{table}]");
    let mut inside = false;
    for line in text.lines() {
        let trimmed = line.trim_start_matches('\u{feff}').trim();
        if trimmed.starts_with('[') {
            inside = trimmed == header;
            continue;
        }
        if !inside || !trimmed.contains('=') {
            continue;
        }
        if edge_key_of(line).is_some_and(|held| same_crate(held, key)) {
            return true;
        }
    }
    false
}

fn relative_to(target: &Path, card_dir: &Path) -> String {
    let target = target.canonicalize().unwrap_or_else(|_| target.to_path_buf());
    let card_dir = card_dir.canonicalize().unwrap_or_else(|_| card_dir.to_path_buf());
    let mut common = card_dir.components().count();
    while common > 0 {
        let prefix: PathBuf = card_dir.components().take(common).collect();
        if target.starts_with(&prefix) {
            break;
        }
        common -= 1;
    }
    let mut out = String::new();
    for _ in common..card_dir.components().count() {
        out.push_str("../");
    }
    let tail: PathBuf = target.components().skip(common).collect();
    out.push_str(&tail.display().to_string().replace('\\', "/"));
    if out.is_empty() {
        out.push('.');
    }
    out
}

fn workspace_root() -> Option<PathBuf> {
    crate::sources::workspace_root()
}

fn stand_the_line(text: &str, key: &str, line: &str) -> Result<String, String> {
    let mut out = String::with_capacity(text.len());
    let mut standing = false;
    for held in text.split_inclusive('\n') {
        let trimmed = held.trim();
        let mine = !trimmed.starts_with(['#', '['])
            && edge_key_of(held).is_some_and(|one| same_crate(one, key));
        if !mine {
            out.push_str(held);
            continue;
        }
        if standing {
            continue;
        }
        standing = true;
        let ending = if held.ends_with('\n') { "\n" } else { "" };
        out.push_str(&format!("{line}{ending}"));
    }
    if standing {
        return Ok(out);
    }
    let Some(at) = section_end(text, "dependencies") else {
        let mut landed = text.to_string();
        if !landed.ends_with('\n') {
            landed.push('\n');
        }
        landed.push_str(&format!("[dependencies]\n{line}\n"));
        return Ok(landed);
    };
    let head = &text[..at];
    let lead = if at == 0 || head.ends_with('\n') { "" } else { "\n" };
    Ok(format!("{head}{lead}{line}\n{}", &text[at..]))
}

fn section_end(text: &str, section: &str) -> Option<usize> {
    let header = format!("[{section}]");
    let mut found: Option<usize> = None;
    let mut depth = 0usize;
    let mut at = 0usize;
    let mut bodies: Vec<(usize, &str)> = Vec::new();
    for line in text.split_inclusive('\n') {
        bodies.push((at, line));
        at += line.len();
    }
    for (start, line) in bodies {
        let body = line.trim();
        if depth == 0 {
            if body.starts_with('[') {
                if found.is_some() {
                    return Some(start);
                }
                if body == header {
                    found = Some(start);
                }
                continue;
            }
            if found.is_none() {
                continue;
            }
        }
        depth = depth.saturating_add(line.matches('{').count());
        depth = depth.saturating_sub(line.matches('}').count());
    }
    found.map(|_| text.len())
}

mod stated {
    use std::path::{Path, PathBuf};

    use crate::sources;

    pub struct Held(Option<Vec<u8>>);

    fn beside() -> Option<PathBuf> {
        let at = std::env::current_exe().ok()?;
        let directory = at.parent()?.to_path_buf();
        Some(directory.join(sources::ROOT_BESIDE))
    }

    impl Held {
        pub fn take(root: &Path) -> Self {
            let Some(beside) = beside() else {
                return Self(None);
            };
            let found = std::fs::read(&beside).ok();
            sources::state_the_root_beside_the_binary(root);
            Self(found)
        }
    }

    impl Drop for Held {
        fn drop(&mut self) {
            let Some(beside) = beside() else {
                return;
            };
            match self.0.take() {
                Some(bytes) => {
                    let _ = std::fs::write(&beside, bytes);
                }
                None => {
                    let _ = std::fs::remove_file(&beside);
                }
            }
        }
    }
}