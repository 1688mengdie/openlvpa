use std::collections::BTreeMap;
use std::sync::OnceLock;

const CHAIN: &str = include_str!("../chain.json");

#[derive(serde::Deserialize)]
struct Chain {
    steps: Vec<Stated>,
    entrances: Vec<EntranceEntry>,
}

#[derive(serde::Deserialize)]
struct Stated {
    name: String,
    after: Option<String>,
}

#[derive(serde::Deserialize)]
struct EntranceEntry {
    name: String,
    terminus: String,
}

/// 次序与入口只在 `crates/wiring/shape/chain.json` 写一处：本文件把它读成类型，脚本按 `--order` 读同一份。
fn chain() -> &'static Chain {
    static HELD: OnceLock<Chain> = OnceLock::new();
    HELD.get_or_init(|| {
        serde_json::from_str(CHAIN)
            .unwrap_or_else(|error| panic!("crates/wiring/shape/chain.json 读不出: {error}"))
    })
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Step {
    Wrapper,
    Take,
    Absorb,
    Merge,
    Patches,
    Lock,
    Install,
    Frontend,
    Dev,
    Build,
    Start,
}

impl Step {
    pub fn name(self) -> &'static str {
        match self {
            Step::Wrapper => "wrapper",
            Step::Take => "take",
            Step::Absorb => "absorb",
            Step::Merge => "merge",
            Step::Patches => "patches",
            Step::Lock => "lock",
            Step::Install => "install",
            Step::Frontend => "frontend",
            Step::Dev => "dev",
            Step::Build => "build",
            Step::Start => "start",
        }
    }

    pub fn of(name: &str) -> Option<Step> {
        ORDER.iter().copied().find(|step| step.name() == name)
    }

    fn stated(self) -> &'static Stated {
        chain()
            .steps
            .iter()
            .find(|stated| stated.name == self.name())
            .unwrap_or_else(|| panic!("crates/wiring/shape/chain.json 没有写到格 {}", self.name()))
    }

    pub fn after(self) -> Option<Step> {
        let held = self.stated().after.as_deref()?;
        Some(Step::of(held).unwrap_or_else(|| {
            panic!("crates/wiring/shape/chain.json 把 {} 写在 {held} 之后, 而 {held} 不是一个格", self.name())
        }))
    }
}

pub static ORDER: &[Step] = &[
    Step::Wrapper,
    Step::Take,
    Step::Absorb,
    Step::Merge,
    Step::Patches,
    Step::Lock,
    Step::Install,
    Step::Frontend,
    Step::Dev,
    Step::Build,
    Step::Start,
];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Entrance {
    Dev,
    Build,
}

impl Entrance {
    pub fn of(name: &str) -> Option<Entrance> {
        match name {
            "dev" => Some(Entrance::Dev),
            "build" => Some(Entrance::Build),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Entrance::Dev => "dev",
            Entrance::Build => "build",
        }
    }

    pub fn terminus(self) -> Step {
        let held = chain()
            .entrances
            .iter()
            .find(|stated| stated.name == self.name())
            .unwrap_or_else(|| panic!("crates/wiring/shape/chain.json 没有写到入口 {}", self.name()))
            .terminus
            .as_str();
        Step::of(held).unwrap_or_else(|| {
            panic!("crates/wiring/shape/chain.json 把 {} 的终点写成 {held}, 而 {held} 不是一个格", self.name())
        })
    }

    pub fn path(self) -> Vec<Step> {
        let mut held: Vec<Step> = Vec::new();
        let mut at = Some(self.terminus());
        while let Some(step) = at {
            held.push(step);
            at = step.after();
        }
        held.reverse();
        held
    }
}

/// 入口与其格：一步、下一步只由 `chain.json` 答，读它的人不写第二份次序。
pub fn entrances() -> BTreeMap<&'static str, Vec<&'static str>> {
    chain()
        .entrances
        .iter()
        .filter_map(|stated| {
            let entrance = Entrance::of(&stated.name)?;
            Some((entrance.name(), entrance.path().iter().map(|step| step.name()).collect()))
        })
        .collect()
}
