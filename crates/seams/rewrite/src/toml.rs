use std::fs;
use std::path::{Path, PathBuf};

use toml_edit::{Array, DocumentMut, Item, Key, Table, Value as Held};

pub enum Value {
    Set(String),
    Append(String),
}

pub struct Change {
    pub file: String,
    pub table: Vec<String>,
    pub key: String,
    pub value: Value,
}

pub fn members(text: &str) -> Result<Vec<String>, String> {
    let card = text
        .parse::<DocumentMut>()
        .map_err(|error| format!("parses as no TOML ({error})"))?;
    let table = stated(card.as_table(), "workspace", "states no workspace table, so no member of it stands read")?
        .as_table()
        .ok_or_else(|| "states a workspace that stands as no table".to_string())?;
    let rows = stated(table, "members", "states no workspace members array")?
        .as_array()
        .ok_or_else(|| "states a workspace members that stands as no array".to_string())?;
    let mut held = Vec::new();
    for row in rows {
        let one = row
            .as_str()
            .ok_or_else(|| format!("states {row} in its workspace members, which is no path"))?;
        if one != "." {
            held.push(one.to_string());
        }
    }
    Ok(held)
}

fn stated<'a>(table: &'a Table, key: &str, absent: &str) -> Result<&'a Item, String> {
    table.get(key).ok_or_else(|| absent.to_string())
}

pub fn apply(root: &Path, changes: &[Change]) -> Result<(), String> {
    let mut opened: Vec<(PathBuf, DocumentMut)> = Vec::new();
    for change in changes {
        let file = root.join(&change.file);
        let at = match opened.iter().position(|(held, _)| held == &file) {
            Some(index) => index,
            None => {
                let text = fs::read_to_string(&file)
                    .map_err(|error| format!("{} stands unread ({error})", file.display()))?;
                let card = text
                    .parse::<DocumentMut>()
                    .map_err(|error| format!("{} parses as no TOML ({error})", file.display()))?;
                opened.push((file, card));
                opened.len() - 1
            }
        };
        one(&mut opened[at].1, change)
            .map_err(|error| format!("{}: {error}", opened[at].0.display()))?;
    }
    for (file, card) in &opened {
        let written = card.to_string();
        let standing =
            fs::read_to_string(file).map_err(|error| format!("{} stands unread ({error})", file.display()))?;
        if standing == written {
            continue;
        }
        fs::write(file, written).map_err(|error| format!("{} stands unwritten ({error})", file.display()))?;
    }
    Ok(())
}

fn one(card: &mut DocumentMut, change: &Change) -> Result<(), String> {
    let mut table: &mut Table = card.as_table_mut();
    for segment in &change.table {
        for path in Key::parse(segment).map_err(|error| format!("`{segment}` states no TOML key path ({error})"))? {
            let named = path.display_repr().into_owned();
            if !table.contains_key(&named) {
                let quoted = path.as_repr().and_then(|repr| repr.as_raw().as_str()).is_some_and(|raw| raw != named);
                let mut made = Table::new();
                made.set_implicit(quoted);
                table.insert_formatted(&path, Item::Table(made));
            }
            table = table
                .get_mut(&named)
                .and_then(Item::as_table_mut)
                .ok_or_else(|| format!("`{named}` stands as no table"))?;
        }
    }
    match &change.value {
        Value::Set(text) => set(table, &change.key, text),
        Value::Append(text) => append(table, &change.key, text),
    }
}

fn value(text: &str) -> Result<Held, String> {
    text.parse::<Held>().map_err(|error| format!("`{text}` states no TOML value ({error})"))
}

fn holds(held: &Held, value: &Held) -> bool {
    held.to_string() == value.to_string()
}

fn covers(held: &Held, stated: &Held) -> bool {
    let Some(stated) = stated.as_inline_table() else {
        return holds(held, stated);
    };
    let Some(held) = held.as_inline_table() else {
        return false;
    };
    stated.iter().all(|(name, wanted)| match wanted {
        Held::Array(wanted) => match held.get(name).and_then(|one| one.as_array()) {
            Some(held) => wanted.iter().all(|one| held.iter().any(|two| holds(two, one))),
            None => false,
        },
        wanted => held.get(name).is_some_and(|one| holds(one, wanted)),
    })
}

fn widen(table: &mut Table, key: &str, stated: &Held) -> bool {
    let Some(Item::Value(held)) = table.get_mut(key) else {
        return false;
    };
    let Some(held) = held.as_inline_table_mut() else {
        return false;
    };
    let Some(stated) = stated.as_inline_table() else {
        return false;
    };
    let mut changed = false;
    for (name, wanted) in stated.iter() {
        match wanted {
            Held::Array(wanted) => {
                let listed = held.entry(name).or_insert_with(|| Held::Array(Array::new()));
                let Some(listed) = listed.as_array_mut() else {
                    continue;
                };
                for one in wanted.iter() {
                    if !listed.iter().any(|two| holds(two, one)) {
                        listed.push_formatted(one.clone());
                        changed = true;
                    }
                }
            }
            wanted => {
                if held.get(name).is_some_and(|one| holds(one, wanted)) {
                    continue;
                }
                held.insert(name, wanted.clone());
                changed = true;
            }
        }
    }
    changed
}

fn set(table: &mut Table, key: &str, text: &str) -> Result<(), String> {
    let value = value(text)?;
    match table.get(key) {
        None => {
            table.insert(key, Item::Value(value));
            Ok(())
        }
        Some(Item::Value(held)) => {
            let said = held.to_string();
            if covers(held, &value) {
                return Ok(());
            }
            if widen(table, key, &value) {
                return Ok(());
            }
            Err(format!("`{key}` stands as {said}, and the card states {text}"))
        }
        Some(_) => Err(format!("`{key}` stands as no value")),
    }
}

fn append(table: &mut Table, key: &str, text: &str) -> Result<(), String> {
    let value = value(text)?;
    if !value.is_str() {
        return Err(format!("`{text}` states no TOML string"));
    }
    match table.get_mut(key) {
        None => {
            let mut array = Array::new();
            array.push_formatted(value);
            table.insert(key, Item::Value(Held::Array(array)));
            Ok(())
        }
        Some(Item::Value(Held::Array(array))) => {
            if array.iter().any(|one| holds(one, &value)) {
                return Ok(());
            }
            array.push_formatted(value);
            Ok(())
        }
        Some(_) => Err(format!("`{key}` stands as no array")),
    }
}