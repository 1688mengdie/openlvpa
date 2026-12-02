use std::path::Path;
use std::process::exit;

use crate::rewrite::Footprint;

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
    let mut out: Vec<(String, std::path::PathBuf)> = Vec::new();
    for member in crate::sources::mirrored_members(&repository, &trees) {
        let card = repository.join(&member).join("Cargo.toml");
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
            let table = edge.scope_str();
            let stated = crate::edges::landed_in(&card, table, edge.landed_key());
            if !stated {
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
            let landed_features: &'static [String] = Box::leak(edge.features_at(Path::new(&card)).into_boxed_slice());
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
            match crate::edges::land_one_edge(&text, edge.landed_key(), series, landed_features, Path::new(&card)) {
                Ok(landed) => {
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
                    let written = match stood_before {
                        true => format!("{} {} at {} (already stood)", edge.package, edge.version, card.display()),
                        false => format!("{} {} at {}", edge.package, edge.version, card.display()),
                    };
                    let calls = edge.write_the_calls_of_the_one_library(&card, footprint);
                    landed_here.push(written);
                    if !calls {
                        footprint.restore();
                        exit(93);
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

pub struct CallsOfTheOneLibrary {
    pub source: &'static str,
    pub id: &'static str,
    pub anchors: &'static str,
    pub to: &'static str,
}

const AUTHORIZER_SIGNATURE: &str = "\u{0}fn authorizer(\u{0}-> rusqlite::ffi::c_int\u{0}";

pub static CALLS_OF_THE_ONE_LIBRARY: &[CallsOfTheOneLibrary] = &[
    CallsOfTheOneLibrary {
        source: "src/crates/services/relay-service/src/page_data.rs",
        id: "relay.page_data.value_and_row_caps_stand_on_the_one_library",
        anchors: "(|limits| {\u{0}limits.set_limit(rusqlite::limits::Limit::SQLITE_LIMIT_LENGTH,\u{0}limits.set_limit(rusqlite::limits::Limit::SQLITE_LIMIT_VARIABLE_NUMBER,\u{0}limits.set_limit(rusqlite::limits::Limit::SQLITE_LIMIT_COMPOUND_SELECT,",
        to: "limits.set_limit(rusqlite::limits::Limit::SQLITE_LIMIT_LENGTH, page.max_value_bytes as i32)\n        .and_then(|()|",
    },
    CallsOfTheOneLibrary {
        source: "src/crates/services/relay-service/src/page_data.rs",
        id: "relay.page_data.wall_clock_interruption_stands_on_the_one_library",
        anchors: "(|progress| {\u{0}Some(progress)",
        to: "Some(progress",
    },
    CallsOfTheOneLibrary {
        source: "src/crates/services/relay-service/src/page_data.rs",
        id: "relay.page_data.payload_length_matches_the_library_type",
        anchors: "(|name| {\u{0}payload.len() as i32,\u{0}-> rusqlite::ffi::c_int\u{0}&payload,",
        to: "payload.len() as i32",
    },
    CallsOfTheOneLibrary {
        source: "src/crates/services/relay-service/src/db.rs",
        id: "relay.db.query_arguments_state_the_library_series",
        anchors: "\u{0}sqlx::query(\u{0}sqlx::query_as::<",
        to: "sqlx::query(",
    },
];

impl crate::edges::Written {
    pub fn write_the_calls_of_the_one_library(&self, card: &std::path::Path, footprint: &mut crate::rewrite::Footprint) -> bool {
        if self.files.is_empty() {
            return true;
        }
        let mut stated: Vec<&str> = self.files.iter().map(String::as_str).collect();
        stated.sort_unstable();
        let mut written: Vec<&str> = CALLS_OF_THE_ONE_LIBRARY.iter().map(|entry| entry.source).collect();
        written.sort_unstable();
        written.dedup();
        if stated != written {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} states {stated:?} as the sources of the edge {} the card {} states, and the call \
                 forms this pass writes stand in {written:?}. Nothing is rewritten.",
                crate::edges::TABLE,
                self.package,
                card.display()
            );
            return false;
        }
        let Some(root) = card.parent() else {
            eprintln!("[lvpa-wrapper] FATAL: {} sits under no crate directory, so no source of it stands anywhere", card.display());
            return false;
        };
        let mut landed = true;
        for entry in CALLS_OF_THE_ONE_LIBRARY {
            if !crate::rewrite::align_the_calls(root, entry, footprint) {
                landed = false;
            }
        }
        landed
    }
}
