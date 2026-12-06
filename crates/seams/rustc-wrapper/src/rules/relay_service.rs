use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::process::exit;

use crate::edges::{CardAnchors, CardEdge, Package, TableEdge};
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
            let Some(name) = crate::edges::card_name(&card) else {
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

/// Answers the crate the directory of one of `ONE_SQLITE_LIBRARY` reads as its own, and stops the build when the table
/// states no series of it: the statements these sources carry are rewritten for one library.
pub fn crate_of_a_landed_source(held: &Path, rows: &[TableEdge]) -> Option<String> {
    let mut at = held.parent();
    let mut stood = None;
    while let Some(directory) = at {
        let card = directory.join(crate::sources::HOST_MANIFEST);
        if card.is_file() {
            stood = crate::edges::card_name(&card).map(|name| (name, directory.to_path_buf()));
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
    let stated = rows.iter().any(|row| {
        row.card
            .as_ref()
            .is_none_or(|card| crate::edges::same_crate(card.as_str(), &name))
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
    let rows = crate::edges::declared();
    if rows.is_empty() {
        return Vec::new();
    }
    let cards = cards_of_the_trees();
    for (name, card) in &cards {
        if crate::edges::same_crate(name, RELAY_CRATE) {
            state_one_sqlite_library(name, card, &rows, footprint);
        }
    }
    let anchors: Vec<CardAnchors> = cards
        .iter()
        .map(|(name, card)| crate::edges::anchors_of(name, card))
        .collect();
    let mut landed_here = Vec::new();
    let mut done: Vec<(String, String)> = Vec::new();
    for (card, (at, path)) in anchors.iter().zip(cards.iter()) {
        for row in rows_on(card, &rows, &anchors) {
            let landed_at = (at.clone(), row.package.as_str().to_string());
            if done.contains(&landed_at) {
                continue;
            }
            let Some(series) = series_of(&rows, at, &row.package) else {
                continue;
            };
            done.push(landed_at);
            let original = std::fs::read(path).unwrap_or_default();
            let text = String::from_utf8_lossy(&original).into_owned();
            let landed = match crate::edges::landed(&text, row, series, &row.features) {
                Some(landed) => landed,
                None => {
                    eprintln!(
                        "[lvpa-wrapper] FATAL: the edge {} the crate {at} states stands in no table of {}",
                        row.package.as_str(),
                        path.display()
                    );
                    footprint.restore();
                    exit(93);
                }
            };
            let stood_before = landed.as_bytes() == original.as_slice();
            if !stood_before {
                footprint.files.push(crate::rewrite::Restored {
                    path: path.clone(),
                    original: Some(original),
                });
                if let Err(error) = std::fs::write(path, landed.as_bytes()) {
                    eprintln!(
                        "[lvpa-wrapper] FATAL: the edge {} the crate {at} states cannot be landed in {}: {error}",
                        row.package.as_str(),
                        path.display()
                    );
                    footprint.restore();
                    exit(93);
                }
            }
            landed_here.push(match stood_before {
                true => format!("{} {series} at {} (already stood)", row.package.as_str(), path.display()),
                false => format!("{} {series} at {}", row.package.as_str(), path.display()),
            });
        }
    }
    landed_here
}

/// The rows one card lands: every row the table settles for the crate that card states, one per package, dropped where the
/// card does not state the key that row names. A row that lands nowhere lands on no card and stops nothing.
fn rows_on(card: &CardAnchors, rows: &[TableEdge], anchors: &[CardAnchors]) -> Vec<&CardEdge> {
    let name = card.crate_name.as_str();
    let mut out: Vec<&CardEdge> = Vec::new();
    for row in rows {
        if !crate::edges::cards_of_a_row(row, anchors).contains(name) {
            continue;
        }
        let Some(scope) = row.scope.as_ref() else {
            continue;
        };
        let Some(key) = card.key_at(scope) else {
            continue;
        };
        let Some(stated) = card
            .rows
            .iter()
            .find(|held| held.package == row.package && crate::edges::same_crate(held.key(), key.as_str()))
        else {
            continue;
        };
        match out.iter().position(|one| one.package == row.package) {
            Some(_) if row.version.is_empty() => continue,
            Some(at) => out[at] = stated,
            None => out.push(stated),
        }
    }
    out.sort_by(|one, other| one.package.as_str().cmp(other.package.as_str()));
    out
}

/// The version the table states for one package as the crate named resolves it: the row that settles it for that crate is
/// the one that names that crate or names none, and one of the two settles it.
pub fn series_of<'a>(rows: &'a [TableEdge], crate_name: &str, package: &Package) -> Option<&'a str> {
    rows.iter()
        .find(|row| {
            row.package == *package
                && row
                    .card
                    .as_ref()
                    .is_none_or(|card| crate::edges::same_crate(card.as_str(), crate_name))
        })
        .map(|row| row.version.as_str())
}

/// Stops the build when the crate this rule rewrites for one library answers to another.
fn state_one_sqlite_library(name: &str, card: &Path, rows: &[TableEdge], footprint: &mut Footprint) {
    for source in ONE_SQLITE_LIBRARY {
        let at = card.parent().unwrap_or(Path::new(".")).join(source);
        if !at.is_file() {
            continue;
        }
        let Some(of_the_source) = crate_of_a_landed_source(&at, rows) else {
            continue;
        };
        if !crate::edges::same_crate(&of_the_source, name) {
            eprintln!(
                "[lvpa-wrapper] FATAL: {source} stands under the card {}, which states {name:?}, and the card this pass reads \
                 beside it states {of_the_source:?}: the calls that source carries answer to one library and the card that \
                 lands them to another",
                card.display()
            );
            footprint.restore();
            exit(97);
        }
    }
    let stated: BTreeSet<&str> = SQLITE_DEPENDENCIES
        .iter()
        .copied()
        .filter(|package| series_of(rows, name, &Package::of(package).unwrap()).is_some())
        .collect();
    let wanted: BTreeSet<&str> = SQLITE_DEPENDENCIES.iter().copied().collect();
    if stated != wanted {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} states the series of {stated:?} for `{name}`, and the calls of {} are rewritten for \
             {wanted:?} alone",
            crate::edges::TABLE,
            ONE_SQLITE_LIBRARY.join(", ")
        );
        footprint.restore();
        exit(97);
    }
}
