use serde::Deserialize;
use std::collections::BTreeMap;
use std::sync::OnceLock;

const CHAIN: &str = include_str!("../chain.json");

#[derive(Deserialize)]
struct Chain {
    steps: Vec<Stated>,
    entrances: Vec<EntranceEntry>,
}

#[derive(Deserialize)]
struct Stated {
    name: String,
    after: Option<String>,
}

#[derive(Deserialize)]
struct EntranceEntry {
    name: String,
    terminus: String,
}

fn chain() -> &'static Chain {
    static HELD: OnceLock<Chain> = OnceLock::new();
    HELD.get_or_init(|| {
        serde_json::from_str(CHAIN)
            .unwrap_or_else(|error| panic!("crates/wiring/shape/chain.json 读不出: {error}"))
    })
}

impl Chain {
    fn before(&self, name: &str) -> Option<&str> {
        self.steps
            .iter()
            .find(|stated| stated.name == name)
            .unwrap_or_else(|| panic!("crates/wiring/shape/chain.json 没有写到格 {name}"))
            .after
            .as_deref()
    }
}

pub fn entrances() -> BTreeMap<&'static str, Vec<&'static str>> {
    let chain = chain();
    chain
        .entrances
        .iter()
        .map(|entrance| {
            let mut held: Vec<&str> = Vec::new();
            let mut at = Some(entrance.terminus.as_str());
            while let Some(step) = at {
                held.push(step);
                at = chain.before(step);
            }
            held.reverse();
            (entrance.name.as_str(), held)
        })
        .collect()
}
