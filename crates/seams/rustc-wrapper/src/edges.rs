pub struct Version(String);

impl Version {
    fn of(stated: &str) -> Version {
        Version(stated.to_string())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl From<Option<&str>> for Stated<Version> {
    fn from(stated: Option<&str>) -> Self {
        stated.map(Version::of).map(Stated::Given).unwrap_or(Stated::None)
    }
}

#[derive(Clone, PartialEq, Eq)]
pub enum Stated<T> {
    Given(T),
    None,
}

pub fn same_crate(card_name: &str, table_name: &str) -> bool {
    card_name.replace('-', "_") == table_name.replace('-', "_")
}

/// The keys a card states for one crate, read under every dependency table it carries: `[dependencies]` and the
/// per-target and per-kind tables beside it all reach the same build, so a card that states the crate under two of them
/// states it twice.
pub fn rows_naming(card: &str, name: &str) -> Vec<String> {
    let mut under = false;
    let mut held = Vec::new();
    for line in card.lines() {
        let body = line.trim();
        if body.starts_with('[') {
            under = matches!(body, "[dependencies]" | "[dev-dependencies]" | "[build-dependencies]")
                || (body.starts_with("[target.") && body.ends_with(".dependencies]"));
            continue;
        }
        if !under {
            continue;
        }
        if let Some(key) = key_of(line) {
            if same_crate(&key, name) {
                held.push(key);
            }
        }
    }
    held
}

pub fn fields_beside(line: &str) -> Vec<(String, String)> {
    split_fields(value_of(line))
        .into_iter()
        .filter_map(|field| field.split_once('=').map(|(name, held)| (name.trim().to_string(), held.trim().to_string())))
        .filter(|(name, _)| !matches!(name.as_str(), "" | "version" | "workspace" | "path"))
        .collect()
}

pub fn inline_holds(line: &str) -> bool {
    let Some(body) = line.split_once('=').map(|(_, rest)| rest.trim_start()).filter(|one| one.starts_with('{')) else {
        return false;
    };
    let mut depth = 0usize;
    let mut quote: Option<char> = None;
    for one in body.chars() {
        match quote {
            Some(held) if one == held => quote = None,
            Some(_) => {}
            None => match one {
                '"' | '\'' => quote = Some(one),
                '{' | '[' | '(' => depth += 1,
                '}' | ']' | ')' => depth = depth.saturating_sub(1),
                _ => {}
            },
        }
    }
    depth != 0
}

pub fn key_of(line: &str) -> Option<String> {
    Some(line.split_once('=')?.0.split('.').next()?.trim().to_string()).filter(|key| !key.is_empty())
}

fn value_of(line: &str) -> &str {
    line.split_once('=').map(|(_, value)| value.trim()).unwrap_or_default()
}

fn split_fields(body: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut depth = 0usize;
    let mut quote: Option<char> = None;
    let mut field = String::new();
    for one in body.chars() {
        match quote {
            Some(held) if one == held => {
                quote = None;
                field.push(one);
            }
            Some(_) => field.push(one),
            None => match one {
                '"' | '\'' => {
                    quote = Some(one);
                    field.push(one);
                }
                '[' | '{' | '(' => {
                    depth += 1;
                    field.push(one);
                }
                ']' | '}' | ')' => {
                    depth = depth.saturating_sub(1);
                    field.push(one);
                }
                ',' if depth == 0 => out.push(std::mem::take(&mut field)),
                _ => field.push(one),
            },
        }
    }
    out.extend(Some(field).filter(|held| !held.trim().is_empty()));
    out
}
