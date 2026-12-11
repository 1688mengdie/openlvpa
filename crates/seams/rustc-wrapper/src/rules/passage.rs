use super::{Landed, Rule};

pub fn rewrite(text: &str, rule: &Rule) -> Landed {
    let Some(seam) = crate::rules::seams_named(rule.seam).first().copied() else {
        return Landed::Unlanded;
    };
    let Ok(written) = std::fs::read_to_string(seam.owned.source()) else {
        return Landed::Unlanded;
    };
    let site = match rule.entry {
        Some(_) => crate::sited::state_at(text, rule.name, rule.kind, rule.host),
        None => crate::sited::statement_at(text, rule.name, rule.kind),
    };
    let Ok(site) = site else {
        return Landed::Unlanded;
    };
    match rule.entry {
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
