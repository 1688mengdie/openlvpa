use super::{Landed, RuleUnit};

/// A statement of the covered crate replaced word for word by one written here.
///
/// The file must carry `from` once and `to` must say what replaces it; either
/// counted otherwise lands nothing, and a rule that lands nothing stops the
/// pass. Nothing is matched by the shape of a call: the statement itself is
/// the anchor, so a replacement that names no call is written just as well as
/// one that does.
pub struct Verbatim {
    pub from: &'static str,
    pub to: &'static str,
    pub seam: &'static str,
}

impl Verbatim {
    pub fn unit(&self) -> RuleUnit {
        RuleUnit::Library
    }
}

pub fn verbatim(text: &str, carried: &Verbatim) -> Landed {
    if text.matches(carried.from).count() != 1 {
        return Landed::AnchorMissing;
    }
    Landed::Rewritten(text.replace(carried.from, carried.to))
}
