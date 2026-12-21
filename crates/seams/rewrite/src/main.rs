use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::exit;

pub mod js;
pub mod rewrite;
mod toml;

use rewrite::{Removal, Seam};

fn main() {
    let given: Vec<String> = env::args().skip(1).collect();
    let (mode, rest) = match given.split_first() {
        Some((mode, rest)) => (mode.as_str(), rest),
        None => ("", &[][..]),
    };
    if let Err(said) = match mode {
        "members" => members(rest),
        "apply" => apply(rest),
        "read" => read(rest),
        "seams" => seams(rest),
        _ => Err(format!(
            "one call states `members` and a card, `apply` and the product root, the seam card and the card of the keys written into it, `seams` and those two roots, or `read` and those two roots, and this one states {} argument(s)",
            given.len()
        )),
    } {
        eprintln!("[rewrite] {said}");
        exit(1);
    }
}

fn members(given: &[String]) -> Result<(), String> {
    let [card] = given else {
        return Err("`members` states the one card it reads the workspace members off".to_string());
    };
    let said = fs::read_to_string(card).map_err(|error| format!("{card} stands unread ({error})"))?;
    let held = toml::members(&said).map_err(|error| format!("{card}: {error}"))?;
    for member in held {
        println!("{member}");
    }
    Ok(())
}

fn apply(given: &[String]) -> Result<(), String> {
    let (root, card, changes) = match given {
        [root, card, changes] => (Path::new(root), Path::new(card), Some(Path::new(changes))),
        [root, card] => (Path::new(root), Path::new(card), None),
        _ => return Err(format!("`apply` states the product root and the seam card, or those and the card of the keys written into it, and this one states {} argument(s)", given.len())),
    };
    let said = fs::read_to_string(card).map_err(|error| format!("{} stands unread ({error})", card.display()))?;
    let held = parse(&said).map_err(|error| format!("{} is no card ({error})", card.display()))?;
    for entry in listed(&held, "crates")? {
        let at = text(stated(entry, "crate")?)?;
        let mut seams = Vec::new();
        let mut removals = Vec::new();
        let mut placed = Vec::new();
        for row in listed(entry, "statements")? {
            if looked(row, "after")?.is_none() {
                if looked(row, "remove")?.is_some() {
                    removals.push(removal(row)?);
                    continue;
                }
                seams.push(seam(row)?);
                continue;
            }
            if let Some((named, _)) = entries(row)?
                .iter()
                .find(|(named, _)| named == "head" || named == "replacement" || named == "remove")
            {
                return Err(format!(
                    "{at}: a statement states `after` beside `{named}`, and a statement stands stated in one form only"
                ));
            }
            placed.push(inserted(row)?);
        }
        rewrite::apply(&root.join(&at), &seams).map_err(|error| format!("{at}: {error}"))?;
        rewrite::apply_removed(&root.join(&at), &removals).map_err(|error| format!("{at}: {error}"))?;
        js::apply(&root.join(&at), &placed).map_err(|error| format!("{at}: {error}"))?;
    }
    if let Some(path) = changes {
        let said = fs::read_to_string(path).map_err(|error| format!("{} stands unread ({error})", path.display()))?;
        let held = parse(&said).map_err(|error| format!("{} is no card ({error})", path.display()))?;
        let mut written = Vec::new();
        let mut placed = Vec::new();
        for row in listed(&held, "changes")? {
            match row {
                Value::Map(held) if held.iter().any(|(named, _)| named == "after") => {
                    let beside = held
                        .iter()
                        .find(|(named, _)| named == "table" || named == "key" || named == "value");
                    if let Some((named, _)) = beside {
                        return Err(format!(
                            "{}: a line states `after` beside `{named}`, and a line stands stated in one form only",
                            path.display()
                        ));
                    }
                    placed.push(inserted(row)?);
                }
                _ => written.push(change(row)?),
            }
        }
        toml::apply(root, &written).map_err(|error| format!("{}: {error}", path.display()))?;
        js::apply(root, &placed).map_err(|error| format!("{}: {error}", path.display()))?;
    }
    Ok(())
}

fn read(given: &[String]) -> Result<(), String> {
    let [root, card, changes] = given else {
        return Err(format!(
            "`read` states the product root, the seam card and the card of the keys read off it, and this one states {} argument(s)",
            given.len()
        ));
    };
    let _ = card;
    let said = fs::read_to_string(changes).map_err(|error| format!("{changes} stands unread ({error})"))?;
    let held = parse(&said).map_err(|error| format!("{changes} is no card ({error})"))?;
    let mut rows = Vec::new();
    for row in listed(&held, "changes")? {
        rows.push(change(row)?);
    }
    let read = toml::read(Path::new(root), &rows)?;
    for (row, ok) in rows.iter().zip(read.iter()) {
        println!(
            "{}\t{}\t{}\t{}",
            row.file,
            row.table.join("."),
            row.key,
            if *ok { "ok" } else { "miss" }
        );
    }
    if read.iter().any(|ok| !ok) {
        return Err(format!(
            "{} key(s) stand missing in the product tree",
            read.iter().filter(|ok| !**ok).count()
        ));
    }
    Ok(())
}

fn inserted(row: &Value) -> Result<js::Insert, String> {
    Ok(js::Insert {
        file: text(stated(row, "file")?)?,
        after: text(stated(row, "after")?)?,
        insert: match looked(row, "insert")? {
            None => None,
            Some(one) => Some(texts(one)?),
        },
    })
}

fn change(row: &Value) -> Result<toml::Change, String> {
    Ok(toml::Change {
        file: text(stated(row, "file")?)?,
        table: texts(stated(row, "table")?)?,
        key: text(stated(row, "key")?)?,
        value: keyvalue(stated(row, "value")?)?,
    })
}

fn keyvalue(value: &Value) -> Result<toml::Value, String> {
    let mut picked = entries(value)?
        .iter()
        .filter(|(named, _)| named == "set" || named == "append");
    let (named, found) = picked
        .next()
        .ok_or_else(|| "a card entry states neither a key set nor a key append".to_string())?;
    if picked.next().is_some() {
        return Err(format!("a card entry states `{named}` beside another, and a key value stands stated once"));
    }
    let found = text(found)?;
    Ok(match named.as_str() {
        "set" => toml::Value::Set(found),
        _ => toml::Value::Append(found),
    })
}

fn removal(row: &Value) -> Result<Removal, String> {
    Ok(Removal {
        file: text(stated(row, "file")?)?,
        head: text(looked(row, "remove")?.ok_or_else(|| "a card entry states no `remove`".to_string())?)?,
    })
}

fn seam(row: &Value) -> Result<Seam, String> {
    Ok(Seam {
        file: text(stated(row, "file")?)?,
        function: match looked(row, "function")? {
            Some(one) => Some(text(one)?),
            None => None,
        },
        head: text(stated(row, "head")?)?,
        replacement: text(stated(row, "replacement")?)?,
    })
}

enum Value {
    Text(String),
    List(Vec<Value>),
    Map(Vec<(String, Value)>),
}

fn entries(value: &Value) -> Result<&Vec<(String, Value)>, String> {
    match value {
        Value::Map(held) => Ok(held),
        _ => Err("a card entry stands as no object".to_string()),
    }
}

fn looked<'a>(value: &'a Value, key: &str) -> Result<Option<&'a Value>, String> {
    Ok(entries(value)?
        .iter()
        .find(|(named, _)| named == key)
        .map(|(_, found)| found))
}

fn stated<'a>(value: &'a Value, key: &str) -> Result<&'a Value, String> {
    looked(value, key)?.ok_or_else(|| format!("a card entry states no `{key}`"))
}

fn text(value: &Value) -> Result<String, String> {
    match value {
        Value::Text(held) => Ok(held.clone()),
        _ => Err("a card entry stands as no text".to_string()),
    }
}

fn list(value: &Value) -> Result<&Vec<Value>, String> {
    match value {
        Value::List(held) => Ok(held),
        _ => Err("a card entry stands as no list".to_string()),
    }
}

fn listed<'a>(value: &'a Value, key: &str) -> Result<&'a Vec<Value>, String> {
    list(stated(value, key)?)
}

fn seams(given: &[String]) -> Result<(), String> {
    let (root, card) = match given {
        [root, card] => (PathBuf::from(root), PathBuf::from(card)),
        _ => {
            return Err(format!(
                "`seams` states the product root and the seam card, and this one states {} argument(s)",
                given.len()
            ))
        }
    };
    let said = fs::read_to_string(&card).map_err(|error| format!("{} stands unread ({error})", card.display()))?;
    let held = parse(&said).map_err(|error| format!("{} is no seam card ({error})", card.display()))?;
    let mut missing = Vec::new();
    for entry in listed(&held, "crates")? {
        let at = text(stated(entry, "crate")?)?;
        let crate_root = root.join(&at);
        let mut stated = Vec::new();
        let mut removed = Vec::new();
        let mut placed = Vec::new();
        for row in listed(entry, "statements")? {
            if looked(row, "after")?.is_none() {
                if looked(row, "remove")?.is_some() {
                    removed.push(removal(row)?);
                    continue;
                }
                stated.push(seam(row)?);
                continue;
            }
            placed.push(inserted(row)?);
        }
        for (one, state) in stated.iter().zip(rewrite::laid(&crate_root, &stated)) {
            println!("{at}\t{}\t{}", one.file, if state { "ok" } else { "miss" });
            if !state {
                missing.push(format!("{at}/{}", one.file));
            }
        }
        for (one, state) in removed.iter().zip(rewrite::removals_laid(&crate_root, &removed)) {
            println!("{at}\t{}\t{}", one.file, if state { "ok" } else { "miss" });
            if !state {
                missing.push(format!("{at}/{}", one.file));
            }
        }
        for one in &placed {
            let file = root.join(&at).join(&one.file);
            let text = fs::read_to_string(&file)
                .map_err(|error| format!("{} stands unread ({error})", file.display()))?;
            let state = js::laid(&text, one);
            println!("{at}\t{}\t{}", one.file, if state { "ok" } else { "miss" });
            if !state {
                missing.push(format!("{at}/{}", one.file));
            }
        }
    }
    if !missing.is_empty() {
        return Err(format!(
            "{} seam(s) stand missing in the product tree: {}",
            missing.len(),
            missing.join(", ")
        ));
    }
    Ok(())
}

fn texts(value: &Value) -> Result<Vec<String>, String> {
    list(value)?.iter().map(text).collect()
}

fn parse(card: &str) -> Result<Value, String> {
    let mut reader = Reader { card: card.as_bytes(), at: 0 };
    let held = reader.value()?;
    reader.past_blanks();
    if reader.at != reader.card.len() {
        return Err(format!("{} byte(s) stand past the card", reader.card.len() - reader.at));
    }
    Ok(held)
}

struct Reader<'a> {
    card: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn past_blanks(&mut self) {
        while self.at < self.card.len() && self.card[self.at].is_ascii_whitespace() {
            self.at += 1;
        }
    }

    fn take(&mut self) -> Result<u8, String> {
        let byte = self.card.get(self.at).copied().ok_or_else(|| "the card ends mid-value".to_string())?;
        self.at += 1;
        Ok(byte)
    }

    fn value(&mut self) -> Result<Value, String> {
        self.past_blanks();
        match self.card.get(self.at).copied() {
            None => Err("the card ends mid-value".to_string()),
            Some(b'{') => self.object(),
            Some(b'[') => self.array(),
            Some(b'"') => self.text().map(Value::Text),
            Some(byte) => Err(format!("`{}` stands where the card states a text, a list or an object", byte as char)),
        }
    }

    fn object(&mut self) -> Result<Value, String> {
        self.take()?;
        let mut held: Vec<(String, Value)> = Vec::new();
        self.past_blanks();
        if self.card.get(self.at) == Some(&b'}') {
            self.at += 1;
            return Ok(Value::Map(held));
        }
        loop {
            self.past_blanks();
            let named = self.text()?;
            self.past_blanks();
            if self.take()? != b':' {
                return Err(format!("`{named}` stands with no value"));
            }
            let found = self.value()?;
            held.push((named, found));
            self.past_blanks();
            match self.take()? {
                b',' => continue,
                b'}' => return Ok(Value::Map(held)),
                byte => return Err(format!("`{}` stands where an object continues", byte as char)),
            }
        }
    }

    fn array(&mut self) -> Result<Value, String> {
        self.take()?;
        let mut held = Vec::new();
        self.past_blanks();
        if self.card.get(self.at) == Some(&b']') {
            self.at += 1;
            return Ok(Value::List(held));
        }
        loop {
            held.push(self.value()?);
            self.past_blanks();
            match self.take()? {
                b',' => continue,
                b']' => return Ok(Value::List(held)),
                byte => return Err(format!("`{}` stands where a list continues", byte as char)),
            }
        }
    }

    fn text(&mut self) -> Result<String, String> {
        if self.take()? != b'"' {
            return Err(format!("byte {} opens no text", self.at - 1));
        }
        let mut held = String::new();
        let mut from = self.at;
        loop {
            match self.card.get(self.at).copied() {
                None => return Err("the card ends inside a text".to_string()),
                Some(b'"') => {
                    held.push_str(self.utf8(from, self.at)?);
                    self.at += 1;
                    return Ok(held);
                }
                Some(b'\\') => {
                    held.push_str(self.utf8(from, self.at)?);
                    self.at += 1;
                    let escape = self.take()?;
                    match escape {
                        b'"' => held.push('"'),
                        b'\\' => held.push('\\'),
                        b'/' => held.push('/'),
                        b'b' => held.push('\u{8}'),
                        b'f' => held.push('\u{c}'),
                        b'n' => held.push('\n'),
                        b'r' => held.push('\r'),
                        b't' => held.push('\t'),
                        b'u' => held.push(self.escape()?),
                        byte => return Err(format!("`\\{}` stands where the card states an escape", byte as char)),
                    }
                    from = self.at;
                }
                Some(_) => self.at += 1,
            }
        }
    }

    fn utf8(&self, from: usize, to: usize) -> Result<&'a str, String> {
        std::str::from_utf8(&self.card[from..to]).map_err(|error| format!("bytes {from}..{to} stand as no text ({error})"))
    }

    fn escape(&mut self) -> Result<char, String> {
        let mut held = 0u32;
        for _ in 0..4 {
            let byte = self.take()?;
            let digit = (byte as char).to_digit(16).ok_or_else(|| format!("`{}` stands where a hex digit is read", byte as char))?;
            held = held * 16 + digit;
        }
        char::from_u32(held).ok_or_else(|| format!("{held} stands as no character a card holds"))
    }
}
