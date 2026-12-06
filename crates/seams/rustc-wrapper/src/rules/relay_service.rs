use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::process::exit;

use crate::edges::{CardAnchors, CardEdge, Package, TableEdge, Version};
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

pub const SQLITE_DEPENDENCIES: [&str; 3] = ["libsqlite3-sys", "rusqlite", "sqlx"];

pub const ONE_SQLITE_LIBRARY: [&str; 4] = [
    "src/db.rs",
    "src/page_data.rs",
    "src/realtime/presence.rs",
    "src/routes/devices.rs",
];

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
            || crate::edges::same_crate(row.package.as_str(), &name)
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

pub fn land_every_card(mut footprint: Footprint) -> Footprint {
    let rows = crate::edges::declared();
    if rows.is_empty() {
        return footprint;
    }
    let cards = cards_of_the_trees();
    for (name, card) in &cards {
        if crate::edges::same_crate(name, RELAY_CRATE) {
            state_one_sqlite_library(name, card, &rows, &mut footprint);
        }
    }
    let anchors: Vec<CardAnchors> = cards
        .iter()
        .map(|(name, card)| crate::edges::anchors_of(name, card, &rows))
        .collect();
    for ((name, path), card) in cards.iter().zip(anchors.iter()) {
        let original = std::fs::read(path).unwrap_or_default();
        let mut text = String::from_utf8_lossy(&original).into_owned();
        for row in rows_on(card, &rows, &anchors) {
            let Some(series) = series_of(&rows, name, &row.package) else {
                continue;
            };
            match card.rows.iter().find(|one| one.table == row.table) {
                Some(edge) => text = crate::edges::landed(&text, edge, series),
                None => eprintln!(
                    "[lvpa-wrapper] SKIP: the edge {} the table row `{}` of {} names stands in no line of {}, so that row lands nowhere and the card stands as it was.",
                    row.package.as_str(),
                    row.key.as_str(),
                    crate::edges::TABLE,
                    path.display()
                ),
            }
        }
        if text.as_bytes() == original.as_slice() {
            continue;
        }
        footprint.files.push(crate::rewrite::Restored {
            path: path.clone(),
            original: Some(original),
        });
        if let Err(error) = std::fs::write(path, text.as_bytes()) {
            eprintln!(
                "[lvpa-wrapper] FATAL: the rows the crate {name} states cannot be landed in {}: {error}",
                path.display()
            );
            footprint.restore();
            exit(93);
        }
    }
    footprint
}

fn rows_on(card: &CardAnchors, rows: &[TableEdge], anchors: &[CardAnchors]) -> Vec<&CardEdge> {
    let name = card.crate_name.as_str();
    let mut out: Vec<&CardEdge> = Vec::new();
    for row in rows.iter().filter(|row| crate::edges::cards_of_a_row(row, anchors).contains(name)) {
        let Some(edge) = card.rows.iter().find(|one| one.table == row.table) else {
            continue;
        };
        match out.iter().position(|one| one.table == row.table) {
            Some(at) => out[at] = edge,
            None => out.push(edge),
        }
    }
    out.sort_by_key(|one| one.table.rank());
    out
}

pub fn series_of<'a>(rows: &'a [TableEdge], crate_name: &str, package: &Package) -> Option<&'a Version> {
    rows.iter()
        .find(|row| {
            row.package == *package
                && row
                    .card
                    .as_ref()
                    .is_none_or(|card| crate::edges::same_crate(card.as_str(), crate_name))
        })
        .and_then(|row| row.version.given())
}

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
