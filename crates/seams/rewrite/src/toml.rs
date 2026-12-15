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

fn string(text: &str) -> Result<Held, String> {
    match text.parse::<Held>().map_err(|error| format!("`{text}` states no TOML value ({error})"))? {
        held @ Held::String(_) => Ok(held),
        _ => Err(format!("`{text}` states no TOML string")),
    }
}

fn holds(held: &Held, value: &Held) -> bool {
    held.as_str() == value.as_str()
}

fn set(table: &mut Table, key: &str, text: &str) -> Result<(), String> {
    let value = string(text)?;
    match table.get(key) {
        None => {
            table.insert(key, Item::Value(value));
            Ok(())
        }
        Some(Item::Value(held)) => {
            if holds(held, &value) {
                return Ok(());
            }
            Err(format!("`{key}` stands as {held}, and the card states {text}"))
        }
        Some(_) => Err(format!("`{key}` stands as no value")),
    }
}

fn append(table: &mut Table, key: &str, text: &str) -> Result<(), String> {
    let value = string(text)?;
    match table.get_mut(key) {
        None => {
            let mut array = Array::new();
            array.push_formatted(value);
            table.insert(key, Item::Value(Held::Array(array)));
            Ok(())
        }
        Some(Item::Value(Held::Array(array))) => {
            if array.iter().any(|held| holds(held, &value)) {
                return Ok(());
            }
            array.push_formatted(value);
            Ok(())
        }
        Some(_) => Err(format!("`{key}` stands as no array")),
    }
}