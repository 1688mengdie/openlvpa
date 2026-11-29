use std::path::Path;
use std::process::exit;

use crate::rewrite::Footprint;

/// Every card of the mirrored trees this repository builds from, each at the path its tree holds it:
/// a card states its own edges, and the one table this repository keeps of series it lands reaches
/// only the card it names.
fn cards_of_the_trees() -> Vec<(String, std::path::PathBuf)> {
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
    let mirror = crate::sources::mirror_root(&repository);
    let mut out: Vec<(String, std::path::PathBuf)> = Vec::new();
    for member in crate::sources::mirrored_members(&repository, &trees) {
        let card = mirror.join(&member).join("Cargo.toml");
        let Ok(body) = std::fs::read_to_string(&card) else {
            continue;
        };
        let Some(name) = package_of(&body) else {
            continue;
        };
        if !out.iter().any(|(held, _)| *held == name) {
            out.push((name, card));
        }
    }
    out
}

/// The cards a landing pass may write into: the members the trees name, found the same way the
/// landing finds them, so the bytes kept beside the pass are the bytes of the cards it touched.
pub fn cards_to_keep() -> Vec<std::path::PathBuf> {
    cards_of_the_trees().into_iter().map(|(_, card)| card).collect()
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

/// The card of a crate the table states an edge for, found by the crate the table names rather than
/// by a path written here: the trees' cards state their own package, and the name a card and a table
/// give the same crate is told apart by the hyphen only. `crate::edges::declared` answers every
/// row the table holds, and the row's own `package`, `version`, `features` and `scope` are what the
/// card is landed at: a value written here beside the table's would be a second answer to a question
/// the table already answers.
pub fn card_of_crate(name: &str) -> Option<std::path::PathBuf> {
    cards_of_the_trees()
        .into_iter()
        .find(|(held, _)| crate::edges::same_crate(held, name))
        .map(|(_, card)| card)
}

pub fn land_every_card(footprint: &mut Footprint) -> Vec<String> {
    let edges = crate::edges::declared();
    if edges.is_empty() {
        return Vec::new();
    }
    let cards = cards_of_the_trees();
    let mut landed_here = Vec::new();
    for (name, card) in cards {
        let mut mine: Vec<crate::edges::Written> = edges
            .iter()
            .filter(|edge| crate::edges::same_crate(&name, &edge.crate_name))
            .cloned()
            .collect();
        mine.sort_by(|one, other| one.package.cmp(&other.package));
        mine.dedup_by(|one, other| one.package == other.package);
        if mine.is_empty() {
            continue;
        }
        if !Path::new(&card).is_file() {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} states the package {name}, and its card stands nowhere: the series {} lands for it \
                 would stand over no line",
                card.display(),
                mine.iter().map(|edge| edge.package.as_str()).collect::<Vec<&str>>().join(", ")
            );
            footprint.restore();
            exit(93);
        }
        for edge in mine {
            // the table the row names is read where the card stands: a row that names one and a card
            // that states the key under another table are two answers about one edge, and the landing
            // would write a series into a table the card never opened for that key
            let table = edge.scope_str();
            let stated = crate::edges::landed_in(&card, table, edge.landed_name());
            if !stated {
                eprintln!(
                    "[lvpa-wrapper] FATAL: {} names `{table}` as the table {} stands in, and the card states that key under \
                     no such table: the series {} lands for it would stand over no line",
                    crate::edges::TABLE,
                    edge.package,
                    edge.version
                );
                footprint.restore();
                exit(93);
            }
            let landed_features: &'static [String] = Box::leak(edge.features_at(Path::new(&card)).into_boxed_slice());
            let series = edge.version_str().unwrap_or_default();
            let original = std::fs::read(&card).unwrap_or_default();
            let text = String::from_utf8_lossy(&original).into_owned();
            match crate::edges::land_one_edge(&text, edge.landed_name(), series, landed_features, Path::new(&card)) {
                Ok(landed) => {
                    if landed.as_bytes() == original.as_slice() {
                        landed_here.push(format!("{} {} at {} (already stood)", edge.package, edge.version, card.display()));
                        continue;
                    }
                    footprint.files.push(crate::rewrite::Restored {
                        path: card.clone(),
                        original: Some(original),
                    });
                    match std::fs::write(&card, landed.as_bytes()) {
                        Ok(()) => landed_here.push(format!("{} {} at {}", edge.package, edge.version, card.display())),
                        Err(error) => {
                            eprintln!(
                                "[lvpa-wrapper] FATAL: the edge {} the crate {name} states cannot be landed in {}: {error}",
                                edge.package,
                                card.display()
                            );
                            footprint.restore();
                            exit(93);
                        }
                    }
                }
                Err(error) => {
                    eprintln!(
                        "[lvpa-wrapper] FATAL: the edge {} the crate {name} states cannot be landed in {}: {error}",
                        edge.package,
                        card.display()
                    );
                    footprint.restore();
                    exit(93);
                }
            }
        }
    }
    landed_here
}

