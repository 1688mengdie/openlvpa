use std::path::{Path, PathBuf};
use std::process::exit;

use crate::rewrite::Footprint;

fn cards_of_the_trees() -> Vec<(String, PathBuf)> {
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
        for member in crate::sources::taken_members(&repository, tree) {
            let card = root.join(member).join(crate::sources::HOST_MANIFEST);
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
    }
    out
}

pub fn cards_to_keep() -> Vec<PathBuf> {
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

pub fn land_every_card(footprint: &mut Footprint) -> Vec<String> {
    let edges = crate::edges::declared();
    if edges.is_empty() {
        return Vec::new();
    }
    let mut landed_here = Vec::new();
    let mut done: Vec<(String, String)> = Vec::new();
    for (name, card) in cards_of_the_trees() {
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
        for edge in mine {
            let at = (name.clone(), edge.package.clone());
            if done.contains(&at) {
                continue;
            }
            done.push(at);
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
            let Some(series) = edge.version_str() else {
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
            };
            let original = std::fs::read(&card).unwrap_or_default();
            let text = String::from_utf8_lossy(&original).into_owned();
            let landed = match crate::edges::land_one_edge(&text, edge.landed_key(), series, landed_features, &card) {
                Ok(landed) => landed,
                Err(error) => {
                    eprintln!(
                        "[lvpa-wrapper] FATAL: the edge {} the crate {name} states cannot be landed in {}: {error}",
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
                true => format!("{} {} at {} (already stood)", edge.package, edge.version, card.display()),
                false => format!("{} {} at {}", edge.package, edge.version, card.display()),
            });
        }
    }
    landed_here
}


