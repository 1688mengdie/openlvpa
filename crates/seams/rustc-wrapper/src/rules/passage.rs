use super::Rule;

/// The body the rule's seam carries past the named item: the item stands as the source states it, and the body follows
/// it, so nothing this pass lands replaces a named unit of the tree it lands in.
pub fn rewrite(text: &str, rule: &Rule) -> Option<String> {
    let seam = crate::rules::seams_named(rule.seam).first().copied()?;
    let body = std::fs::read_to_string(seam.owned.source()).ok()?;
    if body.trim().is_empty() {
        return None;
    }
    let site = crate::sited::item_at(text, rule.name, rule.kind)?;
    let mut out = String::with_capacity(text.len() + body.len() + 2);
    out.push_str(&text[..site.end]);
    if !text[..site.end].ends_with('\n') {
        out.push('\n');
    }
    out.push_str(&body);
    if !body.ends_with('\n') {
        out.push('\n');
    }
    out.push_str(&text[site.end..]);
    Some(out)
}
