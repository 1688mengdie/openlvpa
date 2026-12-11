use super::{Landed, Located};

/// The one place a rule lands at: a unit the declaration names by its own name, the seam whose body takes that unit's
/// place, and — for a unit that is no whole item of its own — the function the body opens into. A member names the unit
/// it stands in, and the seam takes the member's place inside it.
#[derive(Clone, Copy)]
pub struct Rewrite {
    pub name: &'static str,
    pub kind: Located,
    pub seam: &'static str,
    pub entry: Option<&'static str>,
    pub host: Option<&'static str>,
}

pub fn rewrite(text: &str, carried: &Rewrite) -> Landed {
    let Some(seam) = crate::rules::seams_named(carried.seam).first().copied() else {
        return Landed::Unlanded;
    };
    let Ok(written) = std::fs::read_to_string(seam.owned.source()) else {
        return Landed::Unlanded;
    };
    let Ok(site) = crate::sited::state_at(&written, text, carried.name, carried.kind, carried.host) else {
        return Landed::Unlanded;
    };
    match carried.entry {
        Some(entry) => crate::semantic::nest(text, &written, &site, entry).map_or(Landed::Unlanded, Landed::Rewritten),
        None if written.trim().is_empty() => Landed::Unlanded,
        None => {
            let mut out = String::with_capacity(text.len() + written.len());
            out.push_str(&text[..site.start]);
            out.push_str(&written);
            out.push_str(&text[site.end..]);
            Landed::Rewritten(out)
        }
    }
}
