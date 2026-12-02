use super::{Landed, RuleUnit};

pub const ANCHOR_SEPARATOR: char = '\u{0}';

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
    match carried.from.contains(ANCHOR_SEPARATOR) {
        false => match text.contains(carried.from) {
            false => Landed::AnchorMissing,
            true => Landed::Rewritten(text.replace(carried.from, carried.to)),
        },
        true => {
            let mut landed = text.to_string();
            for anchor in carried.from.split(ANCHOR_SEPARATOR) {
                if !landed.contains(anchor) {
                    return Landed::AnchorMissing;
                }
                landed = landed.replace(anchor, carried.to);
            }
            Landed::Rewritten(landed)
        }
    }
}
