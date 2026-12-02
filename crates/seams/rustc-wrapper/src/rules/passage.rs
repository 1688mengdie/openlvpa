use super::{Landed, RuleUnit};

/// A statement of the covered crate replaced word for word by one written here.
///
/// The file must carry `from` once; a statement found twice says nothing about
/// which of the two the crate meant, so neither is replaced and the rule lands
/// nothing, and a rule that lands nothing stops the pass. Nothing is matched
/// by the shape of a call: the statement itself is the anchor, and a
/// replacement that is not a call at all — a different function and its body,
/// or nothing in place of what the shell now owns — is written just as well as
/// one that is.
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
    if text.matches(carried.from).count() != 1 {
        return Landed::AnchorMissing;
    }
    Landed::Rewritten(text.replace(carried.from, carried.to))
}
