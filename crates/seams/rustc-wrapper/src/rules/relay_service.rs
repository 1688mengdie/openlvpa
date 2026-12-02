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

pub fn card_of_crate(name: &str) -> Option<PathBuf> {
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
            let asked = edge.asks_for_the_one_library();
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
            if asked && !edge.write_the_calls_of_the_one_library(footprint) {
                footprint.restore();
                exit(93);
            }
            landed_here.push(match stood_before {
                true => format!("{} {} at {} (already stood)", edge.package, edge.version, card.display()),
                false => format!("{} {} at {}", edge.package, edge.version, card.display()),
            });
        }
    }
    landed_here
}

pub struct Written {
    pub file: &'static str,
    pub id: &'static str,
    pub anchors: &'static str,
    pub to: &'static str,
}

const AUTHORIZERS: &str = "tx.authorizer(Some(authorize_execute));\u{0}tx.authorizer(None::<fn(AuthContext<'_>) -> Authorization>);\u{0}conn.authorizer(Some(authorize_query));";
const READS: &str = "AuthAction::Attach { .. }\u{0}AuthAction::Detach { .. }\u{0}AuthAction::Pragma { .. }\u{0}AuthAction::Transaction { .. }\u{0}AuthAction::Savepoint { .. }\u{0}AuthAction::CreateTempIndex { .. }\u{0}AuthAction::CreateTempTable { .. }\u{0}AuthAction::CreateTempTrigger { .. }\u{0}AuthAction::CreateTempView { .. }\u{0}AuthAction::DropTempIndex { .. }\u{0}AuthAction::DropTempTable { .. }\u{0}AuthAction::DropTempTrigger { .. }\u{0}AuthAction::DropTempView { .. }\u{0}AuthAction::CreateVtable { .. }\u{0}AuthAction::DropVtable { .. }\u{0}AuthAction::Analyze { .. }\u{0}AuthAction::Reindex { .. }\u{0}AuthAction::Unknown { .. } => Authorization::Deny,\u{0}AuthAction::Function { function_name } if forbidden_db_function(function_name) => {\u{0}AuthAction::Read { .. } | AuthAction::Select | AuthAction::Recursive => {\u{0}AuthAction::Function { function_name } if !forbidden_db_function(function_name) => {";
const QUERIES: &str = "sqlx::query_as::<\u{2}, \u{1}sqlx::query_scalar::<\u{2}, \u{1}";

const PAGE: &str = "src/crates/services/relay-service/src/page_data.rs";
const DB: &str = "src/crates/services/relay-service/src/db.rs";
const PRESENCE: &str = "src/crates/services/relay-service/src/realtime/presence.rs";
const DEVICES: &str = "src/crates/services/relay-service/src/routes/devices.rs";

pub static WRITTEN_OF_THE_ONE_LIBRARY: &[Written] = &[
    Written {
        file: PAGE,
        id: "relay.page_data.value_caps_stand_on_the_one_library",
        anchors: "conn.set_limit(Limit::",
        to: "conn.set_limit(crate::calls_of_the_one_library::Limit::",
    },
    Written {
        file: PAGE,
        id: "relay.page_data.interruption_stands_on_the_one_library",
        anchors: "conn.progress_handler(",
        to: "crate::calls_of_the_one_library::progress(&conn, ",
    },
    Written {
        file: PAGE,
        id: "relay.page_data.authorization_stands_on_the_one_library",
        anchors: AUTHORIZERS,
        to: "crate::calls_of_the_one_library::authorizer(&tx, ",
    },
    Written {
        file: PAGE,
        id: "relay.page_data.authorization_verdicts_stand_on_the_one_library",
        anchors: READS,
        to: "crate::calls_of_the_one_library::",
    },
    Written {
        file: DB,
        id: "relay.db.queries_stand_on_the_one_library",
        anchors: QUERIES,
        to: "crate::calls_of_the_one_library::",
    },
    Written {
        file: PRESENCE,
        id: "relay.presence.queries_stand_on_the_one_library",
        anchors: QUERIES,
        to: "crate::calls_of_the_one_library::",
    },
    Written {
        file: DEVICES,
        id: "relay.devices.queries_stand_on_the_one_library",
        anchors: QUERIES,
        to: "crate::calls_of_the_one_library::",
    },
];

impl crate::edges::Written {
    pub fn asks_for_the_one_library(&self) -> bool {
        !self.files.is_empty()
    }

    pub fn write_the_calls_of_the_one_library(&self, footprint: &mut Footprint) -> bool {
        let Some(card) = card_of_crate(&self.crate_name) else {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} states `{}` for the crate {}, and no card of that crate stands under a mirrored \
                 tree: the calls it names would stand under no crate",
                crate::edges::TABLE,
                self.package,
                self.crate_name
            );
            return false;
        };
        let Some(root) = card.parent() else {
            eprintln!("[lvpa-wrapper] FATAL: {} sits under no crate directory, so no source of it stands anywhere", card.display());
            return false;
        };
        for rule in WRITTEN_OF_THE_ONE_LIBRARY {
            if !self.files.iter().any(|held| held.replace('\\', "/").trim_start_matches("./") == rule.file) {
                continue;
            }
            if !crate::rewrite::align_the_calls(root, rule, footprint) {
                return false;
            }
        }
        crate::rewrite::form_the_one_library(root, footprint)
    }
}
