use std::fs;
use std::path::Path;

pub struct Insert {
    pub file: String,
    pub after: String,
    pub insert: Option<Vec<String>>,
}

pub fn apply(root: &Path, inserts: &[Insert]) -> Result<(), String> {
    let mut opened: Vec<(std::path::PathBuf, String)> = Vec::new();
    for one in inserts {
        let file = root.join(&one.file);
        let at = match opened.iter().position(|(held, _)| held == &file) {
            Some(index) => index,
            None => {
                let text = fs::read_to_string(&file)
                    .map_err(|error| format!("{} stands unread ({error})", file.display()))?;
                opened.push((file, text));
                opened.len() - 1
            }
        };
        opened[at].1 = insert(&opened[at].1, one)
            .map_err(|error| format!("{}: {error}", opened[at].0.display()))?;
    }
    for (file, text) in &opened {
        let standing =
            fs::read_to_string(file).map_err(|error| format!("{} stands unread ({error})", file.display()))?;
        if &standing == text {
            continue;
        }
        fs::write(file, text).map_err(|error| format!("{} stands unwritten ({error})", file.display()))?;
    }
    Ok(())
}

pub fn insert(text: &str, one: &Insert) -> Result<String, String> {
    let wanted = one.after.trim();
    let mut found = Vec::new();
    for (index, line) in text.split_inclusive('\n').enumerate() {
        if line.trim() == wanted {
            found.push(index);
        }
    }
    let hit = match found.as_slice() {
        [one] => *one,
        [] => return Err(format!("states no line standing `{wanted}`")),
        many => return Err(format!("holds {} lines standing `{wanted}`", many.len())),
    };
    let mut begin = 0usize;
    for (index, line) in text.split_inclusive('\n').enumerate() {
        if index != hit {
            begin += line.len();
            continue;
        }
        let Some(replacement) = one.insert.as_ref() else {
            return Ok(format!("{}{}", &text[..begin], &text[begin + line.len()..]));
        };
        let opening = line
            .strip_suffix('\n')
            .map_or(line, |head| head.strip_suffix('\r').map_or(head, |head| head));
        let carry = if opening.len() + 2 > line.len() { "\n" } else { "\r\n" };
        let indent: String = line
            .chars()
            .take_while(|one| *one == ' ' || *one == '\t')
            .collect();
        let mut written = String::with_capacity(
            text.len() + replacement.iter().map(|held| held.len() + indent.len() + 2).sum::<usize>(),
        );
        written.push_str(&text[..begin]);
        for held in replacement {
            written.push_str(&indent);
            written.push_str(held.trim());
            written.push_str(carry);
        }
        written.push_str(&text[begin + line.len()..]);
        return Ok(written);
    }
    Ok(text.to_string())
}
