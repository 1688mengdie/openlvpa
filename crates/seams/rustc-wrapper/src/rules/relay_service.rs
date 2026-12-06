use std::path::PathBuf;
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

pub fn land_every_card(mut footprint: Footprint) -> Footprint {
    let rows = crate::edges::declared();
    if rows.is_empty() {
        return footprint;
    }
    let cards = cards_of_the_trees();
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
            match card.rows.iter().find(|stated| stated.table == row.table) {
                Some(edge) => text = crate::edges::landed(&text, edge, series),
                None => eprintln!(
                    "[lvpa-wrapper] SKIP: {} states the series of {} for none of the tables of {name}, so the row `{}` \
                     stands as it was.",
                    crate::edges::TABLE,
                    row.package.as_str(),
                    row.key.as_str()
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
    out.sort_by_key(|one| one.table);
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
