use super::{Landed, RuleUnit};

/// A function of the covered crate replaced whole by a declaration written here.
///
/// `function` is the declaration this table anchors on and `to` must declare
/// it; the file must carry that declaration once, and `from` must stand in the
/// file once. Any of the three counted otherwise lands nothing: a block this
/// table carries is never widened to the nearest text that fits, and a rule
/// that lands nothing stops the pass.
pub struct Passage {
    pub function: &'static str,
    pub from: &'static str,
    pub to: &'static str,
    pub seam: &'static str,
}

impl Passage {
    pub fn unit(&self) -> RuleUnit {
        RuleUnit::Library
    }
}

pub fn passage(text: &str, carried: &Passage) -> Landed {
    let declares = format!("fn {}(", carried.function);
    if !carried.to.contains(&declares) {
        return Landed::AnchorMissing;
    }
    let seen = match syn::parse_file(text) {
        Ok(file) => file
            .items
            .iter()
            .filter(|item| matches!(item, syn::Item::Fn(function) if function.sig.ident == carried.function))
            .count(),
        Err(_) => return Landed::AnchorMissing,
    };
    if seen != 1 || text.matches(carried.from).count() != 1 {
        return Landed::AnchorMissing;
    }
    Landed::Rewritten(text.replace(carried.from, carried.to))
}
