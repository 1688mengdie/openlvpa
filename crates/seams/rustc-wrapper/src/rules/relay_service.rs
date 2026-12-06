use std::path::{Path, PathBuf};
use std::process::exit;

use crate::rewrite::Footprint;

pub fn cards_of_the_trees() -> Vec<(String, PathBuf)> {
    let (repository, trees) = match crate::sources::trees() {
        Ok(read) => read,
        Err(error) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} did not resolve, so no card of a mirrored tree can be found and no series it \
                 lands stands anywhere: {error}. Nothing is rewritten.",
                crate::sources::DECLARATION_RELATIVE
            );
            exit(97);
        }
    };
    let mut out: Vec<(String, PathBuf)> = Vec::new();
    for tree in &trees {
        let root = crate::sources::resolve_root(tree, &repository);
        let members = match crate::sources::taken_members(&repository, tree) {
            Ok(members) => members,
            Err(error) => {
                eprintln!(
                    "[lvpa-wrapper] FATAL: the card {} states of its members does not read, so no card of a mirrored \
                     tree is found and no series it lands stands anywhere: {error}. Nothing is rewritten.",
                    tree.id
                );
                exit(97);
            }
        };
        for member in members {
            let card = root.join(member).join(crate::sources::HOST_MANIFEST);
            let Ok(body) = std::fs::read_to_string(&card) else {
                continue;
            };
            let Some(name) = package_of(&body) else {
                continue;
            };
            if !out.iter().any(|(held, _)| crate::edges::same_crate(held, &name)) {
                out.push((name, card));
            }
        }
    }
    out
}

pub fn cards_to_keep() -> Vec<PathBuf> {
    cards_of_the_trees().into_iter().map(|(_, card)| card).collect()
}

pub const RELAY_CRATE: &str = "openbitfun-relay-service";

/// The packages whose one instance every crate the graph resolves reads.
pub const SQLITE_DEPENDENCIES: [&str; 3] = ["libsqlite3-sys", "rusqlite", "sqlx"];

/// The four sources this rule lands a call form on, as each stands inside the crate.
pub const ONE_SQLITE_LIBRARY: [&str; 4] = [
    "src/db.rs",
    "src/page_data.rs",
    "src/realtime/presence.rs",
    "src/routes/devices.rs",
];

/// The rows of the `series` face as the table writes them: the crate a row names, the package it settles, and the version it
/// states. A row that names no crate is one the whole graph resolves, and which cards that row lands on is read by the one
/// place that reads a row as cards.
pub fn relay_dependencies() -> Vec<(Option<String>, String, String)> {
    let at = crate::sources::repository_root().join(crate::edges::TABLE);
    let Ok(text) = std::fs::read_to_string(&at) else {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} cannot be read, so the series `{}` stands on states nowhere and the calls this \
             rule lands answer to no library. Nothing is rewritten.",
            at.display(),
            RELAY_CRATE
        );
        exit(97);
    };
    let Ok(held) = serde_json::from_str::<serde_json::Value>(&text) else {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} does not read as the table that lands series, so the calls this rule lands answer \
             to no library. Nothing is rewritten.",
            at.display()
        );
        exit(97);
    };
    let mut out: Vec<(Option<String>, String, String)> = Vec::new();
    let Some(groups) = held.get("series").and_then(|face| face.as_object()) else {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} carries no `series` face, so nothing says the series `{RELAY_CRATE}` resolves and \
             the calls this rule lands answer to no library. Nothing is rewritten.",
            at.display()
        );
        exit(97);
    };
    for (group, rows) in groups {
        if group.starts_with('_') {
            continue;
        }
        let Some(rows) = rows.as_array() else {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} states `series.{group}` as no list of rows, so the series it lands cannot be \
                 read and the calls this rule lands answer to no library. Nothing is rewritten.",
                at.display()
            );
            exit(97);
        };
        for row in rows {
            let Some(package) = row.get("package").and_then(|one| one.as_str()) else {
                continue;
            };
            let Some(version) = row.get("version").and_then(|one| one.as_str()) else {
                eprintln!(
                    "[lvpa-wrapper] FATAL: {} states `{package}` on `{group}` naming no series, so the library the calls \
                     of `{}` answer to stands nowhere. Nothing is rewritten.",
                    at.display(),
                    SQLITE_DEPENDENCIES.join("` and `")
                );
                exit(97);
            };
            let stated = row.get("crate").and_then(|one| one.as_str()).map(str::to_string);
            let line = (stated, package.to_string(), version.to_string());
            if !out.contains(&line) {
                out.push(line);
            }
        }
    }
    out
}

/// The crates the mirror resolves: one series row states one package for the whole graph, so a row that names no crate
/// stands for every crate the graph holds, and that set is exactly the cards the trees list.
pub fn relay_graph() -> Vec<crate::edges::Settled> {
    static HELD: std::sync::OnceLock<Vec<crate::edges::Settled>> = std::sync::OnceLock::new();
    HELD.get_or_init(|| {
        cards_of_the_trees()
            .into_iter()
            .filter_map(|(name, _)| crate::edges::Settled::named(name))
            .collect()
    })
    .clone()
}

/// The series the table states for one package, read as the crate named resolves it: the row that settles it for that crate
/// is the one that names that crate or names none, and one of the two settles it. The group a row is written under names the
/// crates it was written for rather than the crate it settles, so the group is no part of the reading.
pub fn stated_series_of(
    landed: &[(Option<String>, String, String)],
    crate_name: &str,
    package: &str,
) -> Option<&'static str> {
    for (stated_crate, stated_package, version) in landed {
        if stated_package != package {
            continue;
        }
        if stated_crate.as_deref().is_some_and(|name| !crate::edges::same_crate(name, crate_name)) {
            continue;
        }
        return Some(Box::leak(version.clone().into_boxed_str()));
    }
    None
}

/// Whether the card one crate stands on states `package` in the table `scope` names, read off the card alone: a row of the
/// series face that names no crate is one the calls it lands answer to on every card that states the edge, and a card states it
/// under the table the row names.
pub fn card_states(crate_name: &str, scope: Option<&str>, package: &str) -> bool {
    let Some((_, card)) = cards_of_the_trees()
        .into_iter()
        .find(|(name, _)| crate::edges::same_crate(name, crate_name))
    else {
        return false;
    };
    crate::edges::landed_in(&card, scope.unwrap_or("dependencies"), package)
}

fn package_of(card: &str) -> Option<String> {
    let mut inside = false;
    for line in card.lines() {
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
        let Some(rest) = rest.trim_start().strip_prefix('=') else {
            continue;
        };
        return Some(rest.trim().trim_matches(|one| one == '"' || one == '\'').to_string());
    }
    None
}

/// Answers the crate the directory of one of `ONE_SQLITE_LIBRARY` reads as its own, and stops the build when that
/// crate is not the one `relay_dependencies()` states: the statements these sources carry are rewritten for one
/// library, and a source whose nearest card names another crate answers to another library too.
pub fn crate_of_a_landed_source(held: &Path) -> Option<String> {
    let mut at = held.parent();
    let mut stood = None;
    while let Some(directory) = at {
        let card = directory.join(crate::sources::HOST_MANIFEST);
        if let Ok(body) = std::fs::read_to_string(&card) {
            stood = package_of(&body).map(|name| (name, directory.to_path_buf()));
            break;
        }
        at = directory.parent();
    }
    let Some((name, directory)) = stood else {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} stands under no card this pass can read, so nothing says which library the calls \
             it carries answer to and no rewrite of them is settled. Nothing is rewritten.",
            held.display()
        );
        exit(97);
    };
    let stated = relay_dependencies()
        .into_iter()
        .any(|(crate_name, _, _)| {
            crate_name.is_none_or(|crate_name| crate::edges::same_crate(&crate_name, &name))
        });
    if !stated {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} stands under {}, which states `{name}`, and {} names no series of `{}`, so the \
             calls it carries answer to no library this repository lands. Nothing is rewritten.",
            held.display(),
            directory.display(),
            crate::edges::TABLE,
            SQLITE_DEPENDENCIES.join("` and `")
        );
        exit(97);
    }
    Some(name)
}

pub fn land_every_card(footprint: &mut Footprint) -> Vec<String> {
    let edges = crate::edges::declared();
    if edges.is_empty() {
        return Vec::new();
    }
    let mut landed_here = Vec::new();
    let mut done: Vec<(String, String)> = Vec::new();
    let cards = cards_of_the_trees();
    let mut stood_beside: Vec<(String, String)> = Vec::new();
    for (name, card) in &cards {
        if crate::edges::same_crate(name, RELAY_CRATE) {
            for source in ONE_SQLITE_LIBRARY {
                let at = card.parent().unwrap_or(Path::new(".")).join(source);
                if !at.is_file() {
                    continue;
                }
                let Some(of_the_source) = crate_of_a_landed_source(&at) else {
                    continue;
                };
                if !crate::edges::same_crate(&of_the_source, name) {
                    eprintln!(
                        "[lvpa-wrapper] FATAL: {source} stands under the card {}, which states {name:?}, and the card this \
                         pass reads beside it states {of_the_source:?}: the calls that source carries answer to one library \
                         and the card that lands them to another",
                        card.display()
                    );
                    footprint.restore();
                    exit(97);
                }
                stood_beside.push((name.clone(), of_the_source));
            }
        }
    }
    if let Some((crate_name, _)) = stood_beside.first() {
        let landed_for = relay_dependencies();
        let mut stated: Vec<&str> = SQLITE_DEPENDENCIES
            .iter()
            .filter(|package| stated_series_of(&landed_for, crate_name, package).is_some())
            .copied()
            .collect();
        stated.sort();
        let mut wanted: Vec<&str> = SQLITE_DEPENDENCIES.to_vec();
        wanted.sort();
        if stated != wanted {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} states the series of {stated:?} for `{crate_name}`, and the calls of {} are \
                 rewritten for {wanted:?} alone",
                crate::edges::TABLE,
                ONE_SQLITE_LIBRARY.join(", ")
            );
            footprint.restore();
            exit(97);
        }
    }
    for (name, card) in cards {
        let held_for = edges
            .iter()
            .filter(|edge| crate::edges::same_crate(&name, edge.crate_name.as_str()))
            .cloned()
            .collect::<Vec<crate::edges::Written>>();
        if held_for.is_empty() {
            continue;
        }
        let mut mine: Vec<crate::edges::Written> = held_for;
        mine.sort_by(|one, other| one.package.cmp(&other.package));
        let mut deduped: Vec<crate::edges::Written> = Vec::new();
        for edge in mine {
            let shared = edge.scope.is_none() && !edge.version.is_empty();
            let at = deduped.iter().position(|one| {
                one.package == edge.package
                    && (!shared || one.version.is_empty() || one.version == edge.version)
            });
            match at {
                Some(at) => deduped[at] = edge,
                None => deduped.push(edge),
            }
        }
        let mine = deduped;
        if mine.is_empty() {
            continue;
        }
        for edge in mine {
            let at = (name.clone(), edge.package.clone());
            if done.contains(&at) {
                continue;
            }
            let stood = edge.version_str().is_none().then(relay_dependencies);
            let table_lands = |edge: &crate::edges::Written| {
                stood
                    .iter()
                    .flatten()
                    .any(|(_, package, _)| *package == edge.package)
                    || crate::edges::graph_states(&edge.package)
            };
            if !table_lands(&edge) {
                continue;
            }
            let table = edge.scope_str();
            if !crate::edges::landed_in(&card, table, edge.landed_key()) {
                eprintln!(
                    "[lvpa-wrapper] FATAL: {} names `{table}` as the table {} stands in, and the card {} states that key \
                     under no such table: the series {} lands for it would stand over no line",
                    crate::edges::TABLE,
                    edge.package,
                    card.display(),
                    edge.version
                );
                footprint.restore();
                exit(93);
            }
            let landed_features: &'static [String] = Box::leak(edge.features_at(&card).into_boxed_slice());
            let series = match edge.version_str() {
                Some(series) => series,
                None => match stated_series_of(&relay_dependencies(), &name, &edge.package) {
                    Some(held) => held,
                    None => {
                        eprintln!(
                            "[lvpa-wrapper] FATAL: {} holds no `series` row for the edge {} the crate {name} states, and {} \
                             states no version for it either, so the edge that lands promises the resolver nothing. Nothing is \
                             rewritten.",
                            crate::edges::TABLE,
                            edge.package,
                            card.display()
                        );
                        footprint.restore();
                        exit(93);
                    }
                },
            };
            done.push(at);
            let original = std::fs::read(&card).unwrap_or_default();
            let text = String::from_utf8_lossy(&original).into_owned();
            let landed = match crate::edges::land_one_edge(&text, edge.landed_key(), series, landed_features) {
                Some(landed) => landed,
                None => {
                    eprintln!(
                        "[lvpa-wrapper] FATAL: the edge {} the crate {name} states stands in no table of {}",
                        edge.package,
                        card.display()
                    );
                    footprint.restore();
                    exit(93);
                }
            };
            let stood_before = landed.as_bytes() == original.as_slice();
            if !stood_before {
                footprint.files.push(crate::rewrite::Restored {
                    path: card.clone(),
                    original: Some(original),
                });
                if let Err(error) = std::fs::write(&card, landed.as_bytes()) {
                    eprintln!(
                        "[lvpa-wrapper] FATAL: the edge {} the crate {name} states cannot be landed in {}: {error}",
                        edge.package,
                        card.display()
                    );
                    footprint.restore();
                    exit(93);
                }
            }
            landed_here.push(match stood_before {
                true => format!("{} {} at {} (already stood)", edge.package, series, card.display()),
                false => format!("{} {} at {}", edge.package, series, card.display()),
            });
        }
    }
    landed_here
}


