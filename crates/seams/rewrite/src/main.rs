use std::env;
use std::fs;
use std::path::Path;
use std::process::exit;

mod rewrite;

use rewrite::Seam;

fn main() {
    let given: Vec<String> = env::args().skip(1).collect();
    let (root, card) = match given.as_slice() {
        [root, card] => (Path::new(root), Path::new(card)),
        _ => {
            eprintln!("[rewrite] one call states the product root and the seam card, and this one states {} argument(s)", given.len());
            exit(2);
        }
    };
    if let Err(said) = run(root, card) {
        eprintln!("[rewrite] {said}");
        exit(1);
    }
}

/// Every statement the card states, written into the file of the crate it names, once per file.
fn run(root: &Path, card: &Path) -> Result<(), String> {
    let said = fs::read_to_string(card).map_err(|error| format!("{} stands unread ({error})", card.display()))?;
    let held = parse(&said).map_err(|error| format!("{} is no card ({error})", card.display()))?;
    let crates = list(stated(&held, "crates")?)?;
    if crates.is_empty() {
        return Err(format!("{} names no crate, and a statement is taken over inside one", card.display()));
    }
    for entry in crates {
        let at = text(stated(entry, "crate")?)?;
        let rows = list(stated(entry, "statements")?)?;
        if rows.is_empty() {
            return Err(format!("{} takes over no statement of {at}", card.display()));
        }
        let seams = rows.iter().map(seam).collect::<Result<Vec<_>, String>>()?;
        rewrite::apply(&root.join(&at), &seams).map_err(|error| format!("{at}: {error}"))?;
    }
    Ok(())
}

fn seam(row: &Value) -> Result<Seam, String> {
    Ok(Seam {
        file: text(stated(row, "file")?)?,
        function: text(stated(row, "function")?)?,
        head: text(stated(row, "head")?)?,
        replacement: text(stated(row, "replacement")?)?,
    })
}

enum Value {
    Text(String),
    List(Vec<Value>),
    Map(Vec<(String, Value)>),
}

fn stated<'a>(value: &'a Value, key: &str) -> Result<&'a Value, String> {
    match value {
        Value::Map(held) => held
            .iter()
            .find(|(named, _)| named == key)
            .map(|(_, found)| found)
            .ok_or_else(|| format!("a card entry states no `{key}`")),
        _ => Err(format!("a card entry stating `{key}` stands as no object")),
    }
}

fn text(value: &Value) -> Result<String, String> {
    match value {
        Value::Text(held) if !held.is_empty() => Ok(held.clone()),
        Value::Text(_) => Err("a card entry states an empty text".to_string()),
        _ => Err("a card entry stands as no text".to_string()),
    }
}

fn list(value: &Value) -> Result<&Vec<Value>, String> {
    match value {
        Value::List(held) => Ok(held),
        _ => Err("a card entry stands as no list".to_string()),
    }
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
