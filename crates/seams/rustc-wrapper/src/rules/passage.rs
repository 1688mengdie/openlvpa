use super::{Landed, RuleUnit};

pub const ANCHOR_SEPARATOR: char = '\u{0}';

pub const LINE_END: char = '\u{2}';

pub const GROW: char = '\u{1}';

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

fn grown(mut held: String, head: &str, tail: &str) -> Landed {
    let mut cursor = 0usize;
    loop {
        let Some(at) = held[cursor..].find(head) else {
            return Landed::Rewritten(held);
        };
        let start = cursor + at;
        let after = start + head.len();
        let Some(close) = held[after..].find(tail) else {
            return Landed::AnchorMissing;
        };
        let end = after + close;
        let mut line = after;
        while line < end && !held.as_bytes()[line].is_ascii_whitespace() {
            line += 1;
        }
        if line == end {
            cursor = end;
            continue;
        }
        held.insert_str(line, GROW_ENCODED);
        cursor = line + GROW_ENCODED.len();
    }
}

const GROW_ENCODED: &str = "\n.calls_of_the_one_library(";

fn within(held: String, anchor: &str, to: &str) -> Landed {
    let (head, rest) = match anchor.split_once(LINE_END) {
        Some((head, rest)) => (head, rest),
        None => (anchor, ""),
    };
    let (tail, grows) = match rest.split_once(GROW) {
        Some((tail, _)) => (tail, true),
        None => (rest, false),
    };
    let mut landed = String::with_capacity(held.len());
    let mut cursor = 0usize;
    let mut hit = false;
    while let Some(at) = held[cursor..].find(head) {
        let start = cursor + at;
        let after = start + head.len();
        if tail.is_empty() {
            landed.push_str(&held[start..after]);
            cursor = after;
            hit = true;
            continue;
        }
        let line_end = held[start..].find('\n').map(|one| start + one).unwrap_or(held.len());
        let closed = held[after..line_end].find(tail).map(|one| after + one);
        let carried_on = closed.is_some_and(|at| !held[at + tail.len()..line_end].trim().is_empty());
        match carried_on {
            false => {
                landed.push_str(&held[start..after]);
                cursor = after;
            }
            true => {
                landed.push_str(&held[cursor..start]);
                landed.push_str(to);
                landed.push_str(&held[after..line_end]);
                cursor = line_end;
                hit = true;
            }
        }
    }
    landed.push_str(&held[cursor..]);
    if !hit {
        return Landed::AnchorMissing;
    }
    match grows {
        true => grown(landed, to, tail),
        false => Landed::Rewritten(landed),
    }
}

pub fn narrowing(text: &str, carried: &Narrowing) -> Landed {
    if !carried.from.contains(ANCHOR_SEPARATOR) && !carried.from.contains(LINE_END) {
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
