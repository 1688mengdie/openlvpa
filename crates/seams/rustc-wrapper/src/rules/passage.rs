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

fn within(held: String, anchor: &str, to: &str) -> Landed {
    let mut landed = String::with_capacity(held.len());
    let mut cursor = 0usize;
    let mut hit = false;
    while let Some(at) = held[cursor..].find(anchor) {
        let start = cursor + at;
        let after = start + anchor.len();
        landed.push_str(&held[cursor..start]);
        landed.push_str(to);
        cursor = after;
        hit = true;
    }
    landed.push_str(&held[cursor..]);
    if !hit {
        return Landed::AnchorMissing;
    }
    Landed::Rewritten(landed)
}

pub fn narrowing(text: &str, carried: &Narrowing) -> Landed {
    if !carried.from.contains(ANCHOR_SEPARATOR) {
        return match text.contains(carried.from) {
            false => Landed::AnchorMissing,
            true => Landed::Rewritten(text.replace(carried.from, carried.to)),
        };
    }
    let mut landed = text.to_string();
    for anchor in carried.from.split(ANCHOR_SEPARATOR) {
        let before = landed.clone();
        landed = match within(landed, anchor, carried.to) {
            Landed::Rewritten(held) => held,
            other => return other,
        };
        if landed == before {
            return Landed::AnchorMissing;
        }
    }
    Landed::Rewritten(landed)
}
