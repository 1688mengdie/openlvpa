use super::{Landed, RuleUnit};

/// A file of the covered crate rewritten only while a library its own card
/// still names stands in this workspace.
///
/// `when` is that library and `from` must stand in the file once. A file that
/// no longer carries the library is a file the deshell face has already
/// answered, so nothing is rewritten there; a file carrying it twice lands
/// nothing and stops the pass.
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
    let holds = match shape.when {
        "" => true,
        library => text.contains(&format!("{library} =")) || text.contains(&format!("\"{library}\"")),
    };
    if !holds || text.matches(shape.from).count() != 1 {
        return Landed::AnchorMissing;
    }
    Landed::Rewritten(text.replace(shape.from, shape.to))
}
