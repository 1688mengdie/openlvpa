use super::Landed;

#[derive(Clone, Copy)]
pub struct Narrowing {
    pub from: &'static str,
    pub to: &'static str,
    pub seam: &'static str,
}

pub fn narrowing(text: &str, carried: &Narrowing, module: &str, landed: &str) -> Landed {
    text.contains(carried.from)
        .then(|| Landed::Rewritten(text.replace(carried.from, &landed_names(carried.to, module, landed))))
        .unwrap_or(Landed::Unlanded)
}

fn landed_names(text: &str, module: &str, landed: &str) -> String {
    let spelled = format!("{module}::");
    let lands = format!("{landed}::");
    if spelled != lands && text.contains(&spelled) {
        return text.replace(&spelled, &lands);
    }
    text.to_string()
}
