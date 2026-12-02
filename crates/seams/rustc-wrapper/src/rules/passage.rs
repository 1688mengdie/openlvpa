use super::{Landed, RuleUnit};

/// A passage of the covered crate replaced word for word by one written here.
///
/// Nothing is matched by the shape of a call: the passage itself is the
/// anchor, and a replacement that is not a call at all — a different function
/// and its body, or nothing in place of what the shell now owns — is written
/// just as well as one that is. A passage upstream no longer says leaves the
/// file as it was, and the build says whether that is right.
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
    Landed::Rewritten(text.replace(carried.from, carried.to))
}
