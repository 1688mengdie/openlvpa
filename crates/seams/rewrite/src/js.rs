use std::fs;
use std::path::Path;

pub struct Insert {
    pub file: String,
    pub after: String,
    pub insert: String,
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
    let mut at = 0usize;
    let mut carry = "\n";
    let mut begin = 0usize;
    for (on, line) in text.split_inclusive('\n').enumerate() {
        let opening = line
            .strip_suffix('\n')
            .map_or(line, |head| head.strip_suffix('\r').map_or(head, |head| head));
        if on == index {
            at = begin + opening.len();
            carry = if opening.len() + 2 > line.len() { "\n" } else { "\r\n" };
            break;
        }
        begin = begin + line.len();
    }
    let line = text[..at].rfind('\n').map_or(0, |one| one + 1);
    let indent: String = text[line..at]
        .chars()
        .take_while(|one| *one == ' ' || *one == '\t')
        .collect();
    let mut written = String::with_capacity(text.len() + indent.len() + one.insert.len() + 2);
    written.push_str(&text[..at]);
    written.push_str(carry);
    written.push_str(&indent);
    written.push_str(one.insert.trim());
    written.push_str(&text[at..]);
    Ok(written)
}
