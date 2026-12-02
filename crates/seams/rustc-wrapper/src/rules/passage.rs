use super::{Landed, RuleUnit};

pub struct Narrowing {
    pub from: &'static str,
    pub to: &'static str,
    pub seam: &'static str,
}

impl Narrowing {
    pub fn unit(&self) -> RuleUnit {
        RuleUnit::Library
    }
}

pub fn narrowing(text: &str, carried: &Narrowing) -> Landed {
    if !text.contains(carried.from) {
        return Landed::AnchorMissing;
    }
    Landed::Rewritten(text.replace(carried.from, carried.to))
}
