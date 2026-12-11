use std::borrow::Cow;
use std::path::{Path, PathBuf};

pub const DECLARATION_ENV: &str = "LVPA_ABSORBED_SOURCES";

pub const REPOSITORY_ENV: &str = "LVPA_REPO_ROOT";

pub const DECLARATION_RELATIVE: &str = "scripts/absorbed-sources.json";

pub const PAYLOAD_MECHANISM: &str = "python-payload";

pub const HOST_MANIFEST: &str = "Cargo.toml";

pub const REPOSITORY_MARKER: &str = ".git";

pub const MIRROR_ENV: &str = "LVPA_MIRROR_ROOT";

pub struct SourceTree {
    pub id: String,
    pub root: String,
}

pub fn declared_repository_root() -> Option<PathBuf> {
    named_repository_root()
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
    let repository = repository_of(&path);
    let mirror = mirror_root(&repository).ok_or_else(|| SourcesError::Missing(PathBuf::from(MIRROR_ENV)))?;
    Ok((repository, parse_projects(&text, &mirror)))
}

fn parse_projects(text: &str, mirror: &Path) -> Vec<SourceTree> {
    projects_array(text)
        .iter()
        .filter_map(|entry| {
            let id = string_value(entry, "id")?;
            let sync = object_value(entry, "sync")?;
            if string_value(&sync, "mechanism").as_deref() == Some(PAYLOAD_MECHANISM) {
                return None;
            }
            let root = mirror.join(&id).to_string_lossy().into_owned();
            Some(SourceTree { id, root })
        })
        .collect()
}

fn mirror_root(repository: &Path) -> Option<PathBuf> {
    let named = std::env::var_os(MIRROR_ENV)?;
    if named.is_empty() {
        return None;
    }
    let path = PathBuf::from(named);
    Some(if path.is_absolute() { path } else { repository.join(path) })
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

fn object_value(object: &str, key: &str) -> Option<String> {
    let at = find_key(object, key)?;
    let rest = object[at..].trim_start();
    let rest = rest.strip_prefix(':')?.trim_start();
    let open = rest.char_indices().find_map(|(at, c)| (c == '{').then_some(at))?;
    let chars: Vec<char> = rest.chars().collect();
    let at_open = rest[..open].chars().count();
    let close = matching_chars(&chars, at_open, '{', '}')?;
    Some(chars[at_open..=close].iter().collect())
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

/// Every tree root this pass acts on, resolved once: the root a spec is written against and the root an edge is read by
/// are read off the one table the run was handed, and no crate stands anywhere but below a root standing here.
pub struct Trees {
    roots: std::collections::BTreeMap<String, PathBuf>,
}

impl Trees {
    pub fn resolve() -> Result<Self, Unresolved> {
        let (repository, trees) = trees().map_err(|error| Unresolved::NoTable(error.to_string()))?;
        let mut roots = std::collections::BTreeMap::new();
        for held in &trees {
            let root = resolve_root(held, &repository);
            if !root.is_dir() {
                return Err(Unresolved::NoRoot { tree: held.id.clone(), at: root });
            }
            roots.insert(held.id.clone(), root);
        }
        Ok(Self { roots })
    }

    pub fn root(&self, tree: &str) -> Option<PathBuf> {
        self.roots.get(tree).cloned()
    }

    /// The root a spec declares its crate at: the tree must stand resolved here, and the crate root the spec states must
    /// stand inside it. A root a spec writes that no tree carries is a name read off no tree, so it stops the pass rather
    /// than reading as a crate this pass covers nothing of.
    pub fn crate_root(&self, tree: &str, crate_root: &str) -> Result<PathBuf, Unresolved> {
        let root = self.root(tree).ok_or(Unresolved::NoTree(tree))?.join(crate_root.trim_matches('/'));
        if !root.is_dir() {
            return Err(Unresolved::NoCrateRoot { tree: tree.to_string(), crate_root: crate_root.to_string(), at: root });
        }
        Ok(root)
    }
}

/// Why a tree root of this pass stands unresolved: the declaration the roots are read off reads as no table at all, it
/// marks no root for one tree, the root it marks stands at no directory, or a spec declares a crate root no tree carries.
pub enum Unresolved {
    NoTable(String),
    NoRoot { tree: String, at: PathBuf },
    NoCrateRoot { tree: String, crate_root: String, at: PathBuf },
    NoTree(&'static str),
}

impl std::fmt::Display for Unresolved {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Unresolved::NoTable(reason) => write!(
                formatter,
                "the declaration of the trees this pass reads stands unread at this pass ({reason}), so no tree stands \
                 resolved"
            ),
            Unresolved::NoRoot { tree, at } => {
                write!(formatter, "the tree `{tree}` stands stated at {}, and it stands at no root", at.display())
            }
            Unresolved::NoCrateRoot { tree, crate_root, at } => write!(
                formatter,
                "a spec declares its crate at `{crate_root}` below the tree `{tree}`, and {} stands at no directory: a \
                 crate root is a path a tree carries, never a name this repository wrote for itself",
                at.display()
            ),
            Unresolved::NoTree(tree) => {
                write!(formatter, "the tree `{tree}` a spec is declared against stands in no table this pass reads")
            }
        }
    }
}

pub fn resolve_root(tree: &SourceTree, repository: &Path) -> PathBuf {
    let root = Path::new(&tree.root);
    if root.is_absolute() {
        return root.to_path_buf();
    }
    repository.join(root)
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
