use super::{Landed, RuleUnit};

/// A file of the covered crate kept when a library this workspace does not
/// keep is still named in its card.
pub struct Kept {
    pub when: &'static str,
    pub from: &'static str,
    pub to: &'static str,
    pub seam: &'static str,
}

impl Kept {
    pub fn unit(&self) -> RuleUnit {
        RuleUnit::Library
    }
}

pub fn kept(text: &str, shape: &Kept) -> Landed {
    if text.matches(shape.from).count() != 1 {
        return Landed::AnchorMissing;
    }
    Landed::Rewritten(text.replace(shape.from, shape.to))
}
