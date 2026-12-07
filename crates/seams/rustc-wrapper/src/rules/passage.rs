use super::Landed;

#[derive(Clone, Copy)]
pub struct Narrowing {
    pub from: &'static str,
    pub to: &'static str,
    pub seam: &'static str,
}

pub fn narrowing(text: &str, carried: &Narrowing) -> Landed {
    text.contains(carried.from)
        .then(|| Landed::Rewritten(text.replace(carried.from, carried.to)))
        .unwrap_or(Landed::Unlanded)
}
