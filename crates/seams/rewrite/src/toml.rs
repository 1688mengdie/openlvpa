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

pub fn read(root: &Path, changes: &[Change]) -> Result<Vec<bool>, String> {
    let mut opened: Vec<(PathBuf, Option<DocumentMut>)> = Vec::new();
    let mut held = Vec::new();
    for change in changes {
        let file = root.join(&change.file);
        let at = match opened.iter().position(|(one, _)| one == &file) {
            Some(index) => index,
            None => {
                let card = fs::read_to_string(&file)
                    .ok()
                    .and_then(|text| text.parse::<DocumentMut>().ok());
                opened.push((file, card));
                opened.len() - 1
            }
        };
        held.push(opened[at].1.as_ref().is_some_and(|card| stands(card, change)));
    }
    Ok(held)
}

fn stands(card: &DocumentMut, change: &Change) -> bool {
    let mut table = card.as_table();
    for segment in &change.table {
        let Some(entry) = table.get(segment).and_then(Item::as_table) else {
            return false;
        };
        table = entry;
    }
    let Some(held) = table.get(&change.key).and_then(Item::as_value) else {
        return false;
    };
    match &change.value {
        Value::Set(text) => value(text).is_ok_and(|expected| same(held, &expected)),
        Value::Append(text) => value(text).is_ok_and(|expected| match held {
            Held::Array(array) => array.iter().any(|one| same(one, &expected)),
            _ => false,
        }),
    }
}

fn same(held: &Held, expected: &Held) -> bool {
    match (held, expected) {
        (Held::String(one), Held::String(other)) => one.value() == other.value(),
        (Held::InlineTable(one), Held::InlineTable(other)) => {
            one.len() == other.len()
                && one.iter().all(|(name, item)| {
                    other
                        .get(name)
                        .is_some_and(|other| item.as_value().is_some_and(|one| same(one, other)))
                })
        }
        (Held::Array(one), Held::Array(other)) => {
            one.len() == other.len()
                && one.iter().zip(other.iter()).all(|(one, other)| same(one, other))
        }
        _ => held.to_string().trim() == expected.to_string().trim(),
    }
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

fn set(table: &mut Table, key: &str, text: &str) -> Result<(), String> {
    let item = Item::Value(value(text)?);
    match table.get_mut(key) {
        Some(held) => *held = item,
        None => {
            table.insert(key, item);
        }
    }
    Ok(())
}

fn append(table: &mut Table, key: &str, text: &str) -> Result<(), String> {
    let mut value = value(text)?;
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
            if array.iter().any(|one| one.as_str() == value.as_str()) {
                return Ok(());
            }
            if let Some(held) = array.iter().last().map(|one| one.decor().clone()) {
                *value.decor_mut() = held;
            }
            array.push_formatted(value);
            Ok(())
        }
        Some(_) => Err(format!("`{key}` stands as no array")),
    }
}