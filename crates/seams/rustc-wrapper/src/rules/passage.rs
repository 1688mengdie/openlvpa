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

/// One statement the host carries stands as the seam states it: the passage it
/// anchored on is replaced whole, and a statement that does not stand there is
/// no landing rather than a partial one.
pub fn narrowing(text: &str, carried: &Narrowing) -> Landed {
    match text.contains(carried.from) {
        false => Landed::Unlanded,
        true => Landed::Rewritten(text.replace(carried.from, carried.to)),
    }
}
