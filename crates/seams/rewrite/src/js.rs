use std::fs;
use std::path::Path;

pub struct Insert {
    pub file: String,
    pub after: String,
    pub insert: Option<String>,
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
    let index = match found.as_slice() {
        [one] => *one,
        [] => return Err(format!("states no line standing `{wanted}`")),
        many => return Err(format!("holds {} lines standing `{wanted}`", many.len())),
    };
    let mut begin = 0usize;
    for (on, line) in text.split_inclusive('\n').enumerate() {
        if on != index {
            begin += line.len();
            continue;
        }
        let Some(insert) = one.insert.as_deref() else {
            return Ok(format!("{}{}", &text[..begin], &text[begin + line.len()..]));
        };
        let opening = line
            .strip_suffix('\n')
            .map_or(line, |head| head.strip_suffix('\r').map_or(head, |head| head));
        let at = begin + opening.len();
        let carry = if opening.len() + 2 > line.len() { "\n" } else { "\r\n" };
        let line_start = text[..at].rfind('\n').map_or(0, |one| one + 1);
        let indent: String = text[line_start..at]
            .chars()
            .take_while(|one| *one == ' ' || *one == '\t')
            .collect();
        let mut written = String::with_capacity(text.len() + indent.len() + insert.len() + 2);
        written.push_str(&text[..at]);
        written.push_str(carry);
        written.push_str(&indent);
        written.push_str(insert.trim());
        written.push_str(&text[at..]);
        return Ok(written);
    }
    Ok(text.to_string())
}
