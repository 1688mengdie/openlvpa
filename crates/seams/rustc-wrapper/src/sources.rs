use std::borrow::Cow;
use std::path::{Path, PathBuf};

pub const DECLARATION_ENV: &str = "LVPA_ABSORBED_SOURCES";

pub const REPOSITORY_ENV: &str = "LVPA_REPO_ROOT";

pub const RESOLVED_ENV: &str = "LVPA_ROOT_RESOLVED";

pub const DECLARATION_RELATIVE: &str = "scripts/absorbed-sources.json";

pub const WORK_ROOT: &str = ".lvpa";

pub const HOST_MANIFEST: &str = "Cargo.toml";

pub const ROOT_BESIDE: &str = "lvpa-root.txt";

pub const REPOSITORY_MARKER: &str = ".git";

pub struct SourceTree {
    pub id: String,
    pub root: String,
}

pub fn declared_repository_root() -> Option<PathBuf> {
    if let Some(named) = named_repository_root() {
        return Some(named);
    }
    root_beside_the_binary()
}

fn named_repository_root() -> Option<PathBuf> {
    let text = std::env::var_os(REPOSITORY_ENV)?;
    if text.is_empty() {
        return None;
    }
    let path = PathBuf::from(text);
    if !path.is_dir() {
        return None;
    }
    let canonical = path.canonicalize().unwrap_or(path);
    Some(PathBuf::from(strip_verbatim(&canonical.to_string_lossy()).into_owned()))
}

pub fn workspace_root() -> Option<PathBuf> {
    if let Some(declared) = declared_repository_root() {
        return Some(declared);
    }
    let mut starts: Vec<PathBuf> = Vec::new();
    if let Some(root) = locate().map(|declaration| repository_of(&declaration)) {
        if root.is_dir() {
            starts.push(root);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(directory) = exe.parent() {
            starts.push(directory.to_path_buf());
        }
    }
    if let Ok(working) = std::env::current_dir() {
        starts.push(working);
    }
    for start in starts {
        let start = start.canonicalize().unwrap_or(start);
        let mut cursor = start.as_path();
        loop {
            if cursor.join(REPOSITORY_MARKER).exists() || cursor.join(DECLARATION_RELATIVE).is_file() {
                let text = cursor.to_string_lossy();
                return Some(PathBuf::from(strip_verbatim(&text).into_owned()));
            }
            match cursor.parent() {
                Some(parent) => cursor = parent,
                None => break,
            }
        }
    }
    None
}

fn root_beside_the_binary() -> Option<PathBuf> {
    let beside = std::env::current_exe().ok()?.parent()?.join(ROOT_BESIDE);
    let text = std::fs::read_to_string(&beside).ok()?;
    let path = PathBuf::from(text.trim());
    path.is_dir().then_some(path)
}

pub fn state_the_root_beside_the_binary(root: &Path) {
    let Ok(executable) = std::env::current_exe() else {
        return;
    };
    let Some(directory) = executable.parent() else {
        return;
    };
    let beside = directory.join(ROOT_BESIDE);
    let _ = std::fs::remove_file(&beside);
    let _ = std::fs::write(&beside, root.to_string_lossy().as_ref());
}

pub fn locate() -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os(DECLARATION_ENV) {
        let path = PathBuf::from(explicit);
        let held = repository_of(&path);
        if path.is_file() && declaration_of(&held).is_some() {
            return Some(path);
        }
        return None;
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(directory) = exe.parent() {
            let mut cursor = directory;
            loop {
                let path = cursor.join(DECLARATION_RELATIVE);
                if path.is_file() {
                    let text = path.to_string_lossy();
                    return Some(PathBuf::from(strip_verbatim(&text).into_owned()));
                }
                match cursor.parent() {
                    Some(parent) => cursor = parent,
                    None => break,
                }
            }
        }
    }
    let working = std::env::current_dir().ok()?;
    let mut candidate = working.canonicalize().unwrap_or(working);
    loop {
        let path = candidate.join(DECLARATION_RELATIVE);
        if path.is_file() {
            let text = path.to_string_lossy();
            return Some(PathBuf::from(strip_verbatim(&text).into_owned()));
        }
        match candidate.parent() {
            Some(parent) => candidate = parent.to_path_buf(),
            None => return None,
        }
    }
}

pub fn repository_root() -> PathBuf {
    locate().map(|declaration| repository_of(&declaration)).unwrap_or_default()
}

pub fn repository_of(declaration: &Path) -> PathBuf {
    declaration
        .parent()
        .and_then(Path::parent)
        .map(Path::to_path_buf)
        .unwrap_or_default()
}

fn declaration_of(repository: &Path) -> Option<PathBuf> {
    let path = repository.join(DECLARATION_RELATIVE);
    path.is_file().then_some(path)
}

pub enum SourcesError {
    Missing(PathBuf),
    Unreadable { at: PathBuf, reason: String },
}

impl std::fmt::Display for SourcesError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SourcesError::Missing(at) => write!(formatter, "{} stands nowhere", at.display()),
            SourcesError::Unreadable { at, reason } => write!(formatter, "{} does not read ({reason})", at.display()),
        }
    }
}

fn unreadable(at: &Path, error: &std::io::Error) -> SourcesError {
    SourcesError::Unreadable { at: at.to_path_buf(), reason: error.to_string() }
}

pub fn trees() -> Result<(PathBuf, Vec<SourceTree>), SourcesError> {
    let Some(path) = locate() else {
        return Err(SourcesError::Missing(PathBuf::from(DECLARATION_RELATIVE)));
    };
    let text = std::fs::read_to_string(&path).map_err(|error| unreadable(&path, &error))?;
    Ok((repository_of(&path), parse_projects(&text)))
}

fn parse_projects(text: &str) -> Vec<SourceTree> {
    projects_array(text)
        .iter()
        .filter_map(|entry| {
            Some(SourceTree {
                id: string_value(entry, "id")?,
                root: string_value(entry, "root")?,
            })
        })
        .collect()
}

fn projects_array(text: &str) -> Vec<String> {
    let Some(start) = find_key(text, "projects") else {
        return Vec::new();
    };
    let Some(open) = text[start..].find('[').map(|at| start + at) else {
        return Vec::new();
    };
    let Some(close) = matching(text, open, '[', ']') else {
        return Vec::new();
    };
    objects(&text[open + 1..close])
}

fn objects(body: &str) -> Vec<String> {
    let bytes: Vec<char> = body.chars().collect();
    let mut out: Vec<String> = Vec::new();
    let mut index = 0usize;
    while index < bytes.len() {
        if bytes[index] != '{' {
            index += 1;
            continue;
        }
        let Some(end) = matching_chars(&bytes, index, '{', '}') else {
            break;
        };
        out.push(bytes[index..=end].iter().collect());
        index = end + 1;
    }
    out
}

fn find_key(text: &str, key: &str) -> Option<usize> {
    let needle = format!("\"{key}\"");
    let mut from = 0usize;
    while let Some(at) = text[from..].find(&needle).map(|found| from + found) {
        let after = at + needle.len();
        if text[after..].trim_start().starts_with(':') {
            return Some(after);
        }
        from = after;
    }
    None
}

fn string_value(object: &str, key: &str) -> Option<String> {
    let at = find_key(object, key)?;
    let rest = object[at..].trim_start();
    let rest = rest.strip_prefix(':')?.trim_start();
    let rest = rest.strip_prefix('"')?;
    let mut out = String::new();
    let mut chars = rest.chars();
    while let Some(c) = chars.next() {
        match c {
            '"' => return Some(out),
            '\\' => match chars.next() {
                Some('n') => out.push('\n'),
                Some('t') => out.push('\t'),
                Some(other) => out.push(other),
                None => return None,
            },
            other => out.push(other),
        }
    }
    None
}

fn matching(text: &str, open: usize, start: char, end: char) -> Option<usize> {
    let bytes: Vec<char> = text.chars().collect();
    matching_chars(&bytes, text[..open].chars().count(), start, end)
}

fn matching_chars(bytes: &[char], open: usize, start: char, end: char) -> Option<usize> {
    let mut depth = 0usize;
    let mut index = open;
    let mut in_string = false;
    let mut escaped = false;
    while index < bytes.len() {
        let c = bytes[index];
        if in_string {
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_string = false;
            }
            index += 1;
            continue;
        }
        if c == '"' {
            in_string = true;
        } else if c == start {
            depth += 1;
        } else if c == end {
            depth -= 1;
            if depth == 0 {
                return Some(index);
            }
        }
        index += 1;
    }
    None
}

pub fn members_of(text: &str) -> Vec<String> {
    let mut members = Vec::new();
    let mut inside = false;
    for line in text.lines() {
        let trimmed = line.trim();
        if members_opened(trimmed) {
            inside = true;
            continue;
        }
        if !inside {
            continue;
        }
        if trimmed.starts_with(']') {
            inside = false;
            continue;
        }
        if let Some(name) = trimmed.split('"').nth(1) {
            members.push(name.to_string());
        }
    }
    members
}

fn members_opened(trimmed: &str) -> bool {
    let Some(rest) = trimmed.strip_prefix("members") else {
        return false;
    };
    let Some(rest) = rest.trim_start().strip_prefix('=') else {
        return false;
    };
    rest.trim_start().starts_with('[')
}

pub fn resolve_root(tree: &SourceTree, repository: &Path) -> PathBuf {
    let root = Path::new(&tree.root);
    if root.is_absolute() {
        return root.to_path_buf();
    }
    repository.join(root)
}

pub fn taken_members(repository: &Path, tree: &SourceTree) -> Result<Vec<String>, SourcesError> {
    let root = resolve_root(tree, repository);
    let place = match host_card(repository, tree)? {
        Some(place) => place,
        None => match members_under_root(repository, &root)? {
            Some(members) => return Ok(members),
            None => return Ok(Vec::new()),
        },
    };
    let card = place.join(HOST_MANIFEST);
    let text = std::fs::read_to_string(&card).map_err(|error| unreadable(&card, &error))?;
    let below = place
        .strip_prefix(&root)
        .map(|held| held.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    let below = below.trim_matches('/');
    Ok(members_of(&text)
        .into_iter()
        .map(|member| match below.is_empty() {
            true => member,
            false => format!("{below}/{}", member.trim_start_matches("./")),
        })
        .collect())
}

fn host_card(repository: &Path, tree: &SourceTree) -> Result<Option<PathBuf>, SourcesError> {
    let root = resolve_root(tree, repository);
    if holds_members(&root.join(HOST_MANIFEST))? {
        return Ok(Some(root));
    }
    let read = match std::fs::read_dir(&root) {
        Ok(read) => read,
        Err(error) => return Err(unreadable(&root, &error)),
    };
    for entry in read {
        let path = entry.map_err(|error| unreadable(&root, &error))?.path();
        if path.is_dir() && holds_members(&path.join(HOST_MANIFEST))? {
            return Ok(Some(path));
        }
    }
    Ok(None)
}

fn holds_members(card: &Path) -> Result<bool, SourcesError> {
    if !card.is_file() {
        return Ok(false);
    }
    let text = std::fs::read_to_string(card).map_err(|error| unreadable(card, &error))?;
    Ok(text.lines().any(|line| members_opened(line.trim())))
}

fn members_under_root(repository: &Path, root: &Path) -> Result<Option<Vec<String>>, SourcesError> {
    let card = repository.join(HOST_MANIFEST);
    let text = std::fs::read_to_string(&card).map_err(|error| unreadable(&card, &error))?;
    let below = root
        .strip_prefix(repository)
        .map(|held| held.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    let below = below.trim_matches('/');
    if below.is_empty() {
        return Ok(None);
    }
    let held: Vec<String> = members_of(&text)
        .into_iter()
        .filter(|member| {
            let at = member.trim_start_matches("./");
            at == below || at.starts_with(&format!("{below}/"))
        })
        .collect();
    Ok((!held.is_empty()).then_some(held))
}

const VERBATIM_PREFIX: &str = r"\\?\";
const VERBATIM_UNC_PREFIX: &str = r"UNC\";

fn strip_verbatim(text: &str) -> Cow<'_, str> {
    let Some(rest) = text.strip_prefix(VERBATIM_PREFIX) else {
        return Cow::Borrowed(text);
    };
    match rest.strip_prefix(VERBATIM_UNC_PREFIX) {
        Some(authority) => Cow::Owned(format!(r"\\{authority}")),
        None => Cow::Borrowed(rest),
    }
}

pub fn normalize(path: &Path) -> String {
    let lossy = path.to_string_lossy();
    let text = strip_verbatim(&lossy).replace('\\', "/");
    let trimmed = text.trim_end_matches('/').to_string();
    if cfg!(windows) {
        trimmed.to_lowercase()
    } else {
        trimmed
    }
}
