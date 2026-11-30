use std::borrow::Cow;
use std::path::{Path, PathBuf};

pub const DECLARATION_ENV: &str = "LVPA_ABSORBED_SOURCES";

pub const REPOSITORY_ENV: &str = "LVPA_REPO_ROOT";

/// The marker a run sets for the compilers it starts: it says the root was settled above and is
/// not settled again below, so a crate of the registry reads the declaration instead of inheriting
/// the directory an enclosing run happened to name.
pub const RESOLVED_ENV: &str = "LVPA_ROOT_RESOLVED";

pub const DECLARATION_RELATIVE: &str = "scripts/absorbed-sources.json";

/// The work root every build product stands under, and the one directory below it that holds a
/// mirrored tree: the merge writes each tree there beside the cards it derives.
pub const WORK_ROOT: &str = ".lvpa";

pub const MIRROR_DIR: &str = "mirror";

/// The host manifest the members are written in: one list for the two trees, at the workspace root.
pub const HOST_MANIFEST: &str = "Cargo.toml";

/// The one file a run leaves beside the binary it is: a compiler this binary starts reaches that
/// directory through its own executable, so the root is read there and nowhere a compiler of the
/// registry could lose it. The file states the root the run was resolved against.
pub const ROOT_BESIDE: &str = "lvpa-root.txt";

/// The crate this pass is built from, named by the place it stands at in the repository: a run laid inside a copy of
/// an absorbed tree carries that same place below the copy, so the place its own executable stands at says which copy
/// it was laid in.
const OWN_CRATE: &str = "crates/seams/rustc-wrapper";

pub const REPOSITORY_MARKER: &str = ".git";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SourceTree {
    pub id: String,
    pub root: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SourcesError {
    Missing { path: PathBuf },
    Unreadable { path: PathBuf, detail: String },
    NoProjects { path: PathBuf },
    IncompleteEntry { path: PathBuf, index: usize },
    DuplicateId { value: String },
    DuplicateRoot { value: String },
}

impl std::fmt::Display for SourcesError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Missing { path } => write!(
                f,
                "the absorbed-source declaration is missing: {}",
                path.display()
            ),
            Self::Unreadable { path, detail } => write!(
                f,
                "the absorbed-source declaration {} could not be read: {detail}",
                path.display()
            ),
            Self::NoProjects { path } => write!(
                f,
                "{} declares no projects, so there is no tree to resolve against",
                path.display()
            ),
            Self::IncompleteEntry { path, index } => write!(
                f,
                "entry {index} of {} carries no `id` and `root`, so it names no tree",
                path.display()
            ),
            Self::DuplicateId { value } => write!(
                f,
                "two projects declare the id `{value}`, so a crate naming it cannot be resolved"
            ),
            Self::DuplicateRoot { value } => write!(
                f,
                "two projects declare the root `{value}`, so a lookup by directory cannot choose"
            ),
        }
    }
}

/// The root this run was named: the directory handed in here decides where this pass lands and
/// where it reads, and the file beside the binary is what a compiler of the registry reads when a
/// run named it nothing. A file left by a run above states that run's root, so it answers only
/// where this run names none: a stale word taken first moves every landing and every reading to
/// another tree, and the cards of the root this run names are then read by no pass at all.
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
    if let Some(declaration) = locate() {
        let root = repository_of(&declaration);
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
    if route_is_settled() {
        eprintln!(
            "[lvpa-wrapper] FATAL: the run states its repository, and neither that directory nor any directory above it \
             is a repository. Nothing is rewritten against a root this pass cannot name."
        );
        std::process::exit(97);
    }
    None
}

/// Whether the root was handed to this run rather than searched for: a run that was handed one and
/// finds no repository above it says so instead of reading the tree as one nothing is declared for.
fn route_is_settled() -> bool {
    std::env::var_os(REPOSITORY_ENV).is_some_and(|text| !text.is_empty())
}

pub fn repository_root() -> PathBuf {
    workspace_root().unwrap_or_else(|| {
        eprintln!(
            "[lvpa-wrapper] FATAL: the workspace root could not be resolved, so no path this pass writes can be \
             named relative to it. Nothing is rewritten."
        );
        std::process::exit(97);
    })
}

/// The root a run stated beside its own binary. Every compiler this binary starts reaches that
/// directory through its own executable, so the root survives a start whose working directory and
/// inherited environment belong to a crate of the registry.
fn root_beside_the_binary() -> Option<PathBuf> {
    let beside = std::env::current_exe().ok()?.parent()?.join(ROOT_BESIDE);
    let text = std::fs::read_to_string(&beside).ok()?;
    let path = PathBuf::from(text.trim());
    if path.is_dir() {
        return Some(path);
    }
    eprintln!(
        "[lvpa-wrapper] FATAL: {} states {path:?} as the workspace root, and that directory does not stand. The \
         root a run settles is read by every compiler it starts, so a root that no longer stands is no root. \
         Nothing is rewritten.",
        beside.display()
    );
    std::process::exit(97);
}

/// State the root beside this binary: the file is what a compiler started from here reads.
pub fn state_the_root_beside_the_binary(root: &Path) {
    let Ok(executable) = std::env::current_exe() else {
        eprintln!(
            "[lvpa-wrapper] FATAL: the executable cannot be named, so the root {root:?} a compiler of the registry \
             reads stands nowhere. Nothing is rewritten."
        );
        std::process::exit(97);
    };
    let Some(directory) = executable.parent() else {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} sits in no directory, so the root {root:?} a compiler of the registry reads \
             stands nowhere. Nothing is rewritten.",
            executable.display()
        );
        std::process::exit(97);
    };
    let beside = directory.join(ROOT_BESIDE);
    let _ = std::fs::remove_file(&beside);
    if let Err(error) = std::fs::write(&beside, root.to_string_lossy().as_ref()) {
        eprintln!(
            "[lvpa-wrapper] FATAL: {} cannot be written, so the root {root:?} a compiler of the registry reads \
             stands nowhere: {error}",
            beside.display()
        );
        std::process::exit(97);
    }
}

pub fn locate() -> Option<PathBuf> {
    // the statement this pass reads is the one its own repository states: a pointed declaration is
    // honoured only where it is the statement of a repository, not a path copied out of another
    if let Some(explicit) = std::env::var_os(DECLARATION_ENV) {
        let path = PathBuf::from(explicit);
        let held = repository_of(&path);
        if path.is_file() && declaration_of(&held).is_some() {
            return Some(path);
        }
        eprintln!(
            "[lvpa-wrapper] FATAL: {DECLARATION_ENV} states {}, and that file is not the declaration of the \
             repository it names. Nothing is rewritten against a declaration this pass cannot read.",
            path.display()
        );
        std::process::exit(97);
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
    let Some(working) = std::env::current_dir().ok() else {
        return None;
    };
    let mut candidate = working.canonicalize().unwrap_or(working);
    loop {
        let path = candidate.join(DECLARATION_RELATIVE);
        if path.is_file() {
            let text = path.to_string_lossy();
            return Some(PathBuf::from(strip_verbatim(&text).into_owned()));
        }
        match candidate.parent() {
            Some(parent) => candidate = parent.to_path_buf(),
            None => break,
        }
    }
    None
}

pub fn repository_of(declaration: &Path) -> PathBuf {
    declaration
        .parent()
        .and_then(Path::parent)
        .map(Path::to_path_buf)
        .unwrap_or_else(repository_root)
}

/// The declaration a directory states for itself, named by the position this repository fixes and
/// by nothing the directory happens to hold.
fn declaration_of(repository: &Path) -> Option<PathBuf> {
    let path = repository.join(DECLARATION_RELATIVE);
    path.is_file().then_some(path)
}

pub fn trees() -> Result<(PathBuf, Vec<SourceTree>), SourcesError> {
    let path = locate().ok_or_else(|| SourcesError::Missing {
        path: repository_root().join(DECLARATION_RELATIVE),
    })?;
    let text = std::fs::read_to_string(&path).map_err(|error| SourcesError::Unreadable {
        path: path.clone(),
        detail: error.to_string(),
    })?;
    let trees = parse_projects(&text, &path)?;
    Ok((repository_of(&path), trees))
}

fn parse_projects(text: &str, path: &Path) -> Result<Vec<SourceTree>, SourcesError> {
    let entries = projects_array(text);
    if entries.is_empty() {
        return Err(SourcesError::NoProjects {
            path: path.to_path_buf(),
        });
    }
    let mut trees: Vec<SourceTree> = Vec::new();
    for (index, entry) in entries.iter().enumerate() {
        let id = string_value(entry, "id").ok_or_else(|| SourcesError::IncompleteEntry {
            path: path.to_path_buf(),
            index,
        })?;
        let root = string_value(entry, "root").ok_or_else(|| SourcesError::IncompleteEntry {
            path: path.to_path_buf(),
            index,
        })?;
        if trees.iter().any(|tree| tree.id == id) {
            return Err(SourcesError::DuplicateId { value: id });
        }
        if trees.iter().any(|tree| tree.root == root) {
            return Err(SourcesError::DuplicateRoot { value: root });
        }
        trees.push(SourceTree { id, root });
    }
    Ok(trees)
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

/// The member directories one tree's own root card lists, read as that card writes them.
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

/// The line that opens the members array, read at whatever indentation the card writes it: the
/// anchor is the key and the bracket, not the spacing a card happens to use.
fn members_opened(trimmed: &str) -> bool {
    let Some(rest) = trimmed.strip_prefix("members") else {
        return false;
    };
    let Some(rest) = rest.trim_start().strip_prefix('=') else {
        return false;
    };
    rest.trim_start().starts_with('[')
}

/// The one place a mirrored tree stands: the merge writes each tree here and writes its cards here,
/// so this is the only reading a pass that reads a card or a crate takes.
pub fn mirror_root(repository: &Path) -> PathBuf {
    repository.join(WORK_ROOT).join(MIRROR_DIR)
}

/// The directory a tree's static source is built from: the mirror carries each tree at a root of its own, named by
/// the tree rather than by the path that tree is laid at in this repository. A tree whose root is the host itself is
/// named as its id names it, so the reading is the id and never the declared path: the chain writes every tree under
/// its own name, and a pass that looked the declared path up would stand outside every tree this chain wrote.
pub fn resolve_root(tree: &SourceTree, repository: &Path) -> PathBuf {
    let root = Path::new(&tree.id);
    if root.is_absolute() {
        return root.to_path_buf();
    }
    mirror_root(repository).join(root)
}

/// The place a tree is copied to below this repository, read off its declaration rather than by any directory of a
/// like name: a tree is taken in whole and the copy stands at its declared place. A declaration of `.` names the
/// repository root itself and so names no copy.
pub fn copied_place(tree: &SourceTree, repository: &Path) -> Option<PathBuf> {
    let declared = tree.root.trim_matches('/');
    if declared == "." || declared.is_empty() || Path::new(declared).is_absolute() {
        return None;
    }
    Some(
        declared
            .split('/')
            .filter(|segment| !segment.is_empty())
            .fold(repository.to_path_buf(), |at, segment| at.join(segment)),
    )
}

/// The root one reading of a tree answers at: a crate laid out of a copy is compiled as the tree it was taken from,
/// not as the place the copy stands at, so the root is the tree's declared place while that copy stands and the
/// mirror while it does not. No process writes down that it once stood elsewhere.
pub fn reading_root(tree: &SourceTree, repository: &Path) -> PathBuf {
    if let Some(place) = copied_place(tree, repository) {
        if place.is_dir() {
            return place;
        }
    }
    resolve_root(tree, repository)
}

/// The copy the absorbed trees are read from, when this process is compiling a crate of one: the run's own crate
/// stands under the crate's place in the repository inside that copy, so the copy is the executable's place with the
/// claim walked back off it. A pass that finds itself there reads every tree at that copy, and a pass started beside
/// the sources reads none. Nothing is written down: the place the executable was started from is the reading.
pub fn standing_place(repository: &Path) -> Option<PathBuf> {
    let executable = std::env::current_exe().ok()?;
    let text = executable.to_string_lossy().replace('\\', "/");
    let claim = format!(
        "/{OWN_CRATE}/target/"
    );
    let cut = text.find(&claim)?;
    let base = PathBuf::from(&text[..cut]);
    if !base.is_dir() {
        return None;
    }
    let held = repository.to_string_lossy().replace('\\', "/");
    let strip = base.to_string_lossy().replace('\\', "/");
    if !strip.starts_with(&held) {
        return None;
    }
    Some(base)
}

/// The reading of one tree's source: the copy this process was laid at when that copy holds the tree, and the mirror
/// or the tree's own place otherwise.
pub fn reading_of(tree: &SourceTree, repository: &Path) -> PathBuf {
    if let Some(base) = standing_place(repository) {
        let at = base.join(tree.id.trim_matches('/'));
        if at.is_dir() && at.join("Cargo.toml").is_file() {
            return at;
        }
    }
    reading_root(tree, repository)
}

/// The members the host manifest states, read off the one card cargo resolves a graph by: a member
/// is written once there, so a member list read here is the list the build reads. The list is the
/// first `members = [` the card opens; a line closing it names no member, and a member is the one
/// quoted path such a line carries.
fn host_members(text: &str) -> Vec<String> {
    let mut members = Vec::new();
    let mut inside = false;
    for line in text.lines() {
        let trimmed = line.trim();
        if !inside {
            if members_opened(trimmed) {
                inside = true;
            }
            continue;
        }
        if trimmed.starts_with(']') {
            break;
        }
        if let Some(name) = trimmed.split('"').nth(1) {
            members.push(name.to_string());
        }
    }
    members
}

/// The members a tree states, read off the root card it stands at in the mirror: the mirror carries
/// the tree's own root card, so what it lists is the whole of what that tree hands in.
pub fn taken_members(repository: &Path, tree: &SourceTree) -> Vec<String> {
    let card = resolve_root(tree, repository).join(HOST_MANIFEST);
    let text = match std::fs::read_to_string(&card) {
        Ok(held) => held,
        Err(error) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: the root card of {} did not read ({error}), so the members that tree hands in \
                 stand nowhere and the host manifest names one member this pass cannot find. Nothing is rewritten.",
                tree.id
            );
            std::process::exit(97);
        }
    };
    members_of(&text)
}

/// The members of the mirrored trees as the host manifest carries them, each at its path from the
/// repository root: the manifest writes a tree's member under the tree's root, which is where the
/// mirror holds it once the merge has written it there. A member belongs to no tree when its path
/// stands under no tree's root; the trees are one workspace, so no member is read twice.
pub fn mirrored_members(repository: &Path, trees: &[SourceTree]) -> Vec<String> {
    let manifest = repository.join(HOST_MANIFEST);
    let text = match std::fs::read_to_string(&manifest) {
        Ok(held) => held,
        Err(error) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} did not read ({error}), so the members the mirror carries stand nowhere and \
                 no series landed in one of their cards can be told from one landed nowhere. Nothing is rewritten.",
                manifest.display()
            );
            std::process::exit(97);
        }
    };
    let roots: Vec<String> = trees
        .iter()
        .map(|tree| {
            resolve_root(tree, repository)
                .strip_prefix(repository)
                .map(|held| held.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| tree.root.clone())
                .trim_matches('/')
                .to_string()
        })
        .collect();
    let mut out: Vec<String> = Vec::new();
    for member in host_members(&text) {
        let at = member.replace('\\', "/");
        let at = at.trim_start_matches("./").trim_end_matches('/').to_string();
        let under = roots
            .iter()
            .any(|root| at == *root || at.starts_with(&format!("{root}/")));
        if !under || out.contains(&at) {
            continue;
        }
        out.push(at);
    }
    out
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
