use std::path::{Path, PathBuf};
use std::process::exit;

pub mod ai_adapters;
pub mod composition;
pub mod completion;
pub mod computer_use;
pub mod desktop;
pub mod passage;
pub mod webdriver;

macro_rules! specs {
    ($($module:ident),* $(,)?) => {
        mod specs_list {
            $(use $crate::rules::$module;)*

            pub static DECLARED_LIST: &[&'static $crate::rules::CrateSpec] = &[
                $(&$module::SPEC,)*
            ];
        }

        pub use specs_list::DECLARED_LIST;
    };
}

specs!(ai_adapters, computer_use, desktop, webdriver);

pub struct CrateSpec {
    pub crate_root: &'static str,
    pub source_dir: &'static str,
    pub source_tree: &'static str,
    pub package: &'static str,
    pub crate_name: &'static str,
    pub package_module: Option<&'static str>,
    /// The edges this crate's card reads that the seam table writes: a card below a tree is read by the same rules as the
    /// seam crates, so an edge the crate needs to take in is stated here and not only on the seam that named it first.
    pub read_edges: &'static [CrateEdges],
    pub dependencies: &'static [SeamDependency],
    pub seams: &'static [Seam],
    pub rules: &'static [Rule],
}

pub struct SeamHost(&'static str);

pub struct SeamBody(&'static str);

/// A seam crate placed in the mirror workspace as a member: the place it stands at from the repository root, and the crate
/// the card at that place states itself as.
pub struct SeamMember(&'static str, &'static str);

impl SeamHost {
    pub const fn of(path: &'static str) -> Self {
        Self(path)
    }

    pub const fn named(&self) -> &'static str {
        self.0
    }

    /// The place the seam body stands at: a seam is this repository's own crate, placed under `crates/seams/<名>/` and taken
    /// in as a member of the mirror workspace, so the root a body is read from is the repository root every one is read from.
    pub fn at(&self) -> Option<PathBuf> {
        Some(crate::sources::workspace_root()?.join(self.0))
    }
}

impl SeamBody {
    pub const fn of(path: &'static str) -> Self {
        Self(path)
    }

    /// The place the body is written from, read the way its host is: both are places below the repository root, and one rule
    /// states which root a place of a seam is read from.
    pub fn at(&self) -> Option<PathBuf> {
        Some(crate::sources::workspace_root()?.join(self.0))
    }
}

impl SeamMember {
    pub const fn of(path: &'static str, package: &'static str) -> Self {
        Self(path, package)
    }

    pub const fn path(&self) -> &'static str {
        self.0
    }

    pub const fn into_dependency(self) -> SeamDependency {
        SeamDependency {
            name: self.1,
            package: self.1,
            version: None,
            path: self.0,
            declared: "",
            features: &[],
            stands_down: false,
            landing: Landing::SeamModule,
            managed: Managed::Host,
            within: "",
        }
    }
}

/// The edges a crate reads by a name the seam table writes into its card: the name the key states, the card the edge lands
/// in, and the crate the edge is taken to be below that card's directory. A card of the mirror is written by the mirror's own
/// member list, so every card below a tree is read the same way, whichever crate of the tree the card belongs to.
pub struct CrateEdges {
    pub member: &'static str,
    pub package: &'static str,
    pub declared: &'static str,
    pub features: &'static [&'static str],
}

impl CrateEdges {
    pub const fn of(
        member: &'static str,
        package: &'static str,
        declared: &'static str,
        features: &'static [&'static str],
    ) -> Self {
        Self {
            member,
            package,
            declared,
            features,
        }
    }

    pub fn edge(&self, tree: &str) -> SeamDependency {
        let mut edge = SeamDependency {
            name: self.package,
            package: self.package,
            version: None,
            path: self.member,
            declared: self.declared,
            features: &[],
            stands_down: false,
            landing: Landing::MemberManifest,
            managed: Managed::Host,
        };
        edge.within = tree;
        edge.features = self.features.iter().map(|feature| feature.to_string()).collect();
        edge
    }
}

pub fn inlines_a_seam(seam: &Seam) -> bool {
    seam.dependencies
        .iter()
        .any(|dependency| matches!(dependency.landing, Landing::SeamModule))
}

pub struct Seam {
    pub module: &'static str,
    pub host: SeamHost,
    pub body: SeamBody,
    pub seed: SeamSeed,
    pub seeds: &'static [&'static str],
    pub dependencies: &'static [SeamDependency],
}

impl Seam {
    /// The card the root lists this seam under: a seam is a member of the mirror workspace by the place it states, so the
    /// card that places it is the one the root writes it under and not one a tree carries.
    pub fn member(&self) -> Option<PathBuf> {
        let placed = self
            .dependencies
            .iter()
            .find(|dependency| matches!(dependency.landing, Landing::MemberManifest))?;
        let root = crate::sources::workspace_root()?;
        let card = root.join(placed.path.trim_end_matches('/')).join(crate::sources::HOST_MANIFEST);
        card.is_file().then_some(card)
    }

    pub fn named(&self) -> &'static str {
        self.module
    }
}

pub struct SeamDependency {
    pub name: &'static str,
    pub package: &'static str,
    pub version: Option<&'static str>,
    pub path: &'static str,
    pub declared: &'static str,
    pub features: &'static [String],
    pub stands_down: bool,
    pub landing: Landing,
    pub managed: Managed,
    /// The tree whose member list names the card this edge lands in; empty for a card this repository writes itself.
    pub within: &'static str,
}
impl SeamDependency {
    /// Whether two statements name the same edge: one crate, taken from one place, the same way.
    pub fn is(&self, other: &Self) -> bool {
        self.name == other.name && self.path == other.path && self.declared == other.declared
    }

    pub fn scope_of(&self) -> String {
        match self.landing {
            Landing::HostManifest | Landing::SeamModule => format!("dependencies.{}", self.declared_name()),
            Landing::MemberManifest => self.declared.to_string(),
        }
    }

    pub fn origin(&self, relative: &str) -> String {
        match self.version {
            Some(version) => format!("version = \"{version}\", path = \"{relative}\""),
            None => format!("path = \"{relative}\""),
        }
    }

    pub fn line(&self, relative: &str) -> String {
        let origin = self.origin(relative);
        let mut spec = format!("{{ package = \"{}\", {origin}", self.package);
        if !self.features.is_empty() {
            let features: Vec<String> = self.features.iter().map(|feature| format!("\"{feature}\"")).collect();
            spec.push_str(&format!(", features = [{}]", features.join(", ")));
        }
        spec.push('}');
        format!("{} = {}", self.declared_name(), spec)
    }

    pub fn extern_crate(&self) -> Option<String> {
        match self.landing {
            Landing::MemberManifest => None,
            Landing::SeamModule | Landing::HostManifest => Some(self.declared_name()),
        }
    }

    /// The name a package is read by as a crate: the one statement of it, which every name below is taken from.
    pub fn alias(&self) -> Option<String> {
        Some(self.package.replace('-', "_"))
    }

    /// The key the edge stands under, read by the landing it carries: a seam crate this repository writes into a card of its own
    /// states its name as package and as crate, so the key is the package's name; an edge landed in a card the mirror writes is
    /// read by the crate name the package is, since that is the name the code the card serves spells.
    pub fn declared_name(&self) -> String {
        match self.landing {
            Landing::SeamModule => self.package.to_string(),
            Landing::HostManifest | Landing::MemberManifest => match self.declared.is_empty() {
                false => self.declared.to_string(),
                true => self.alias().unwrap_or_else(|| self.name.to_string()),
            },
        }
    }

    /// The place the edge stands at, read below the root the edge's own `path` is anchored to: this repository's own seam
    /// crate states `crates/seams/<name>` from the repository root, and a crate of an absorbed tree states the place it holds
    /// below that tree. The anchoring follows the landing the edge carries, which is the one declaration a seam already makes.
    ///
    /// The repository root of a seam crate is the one `LVPA_REPO_ROOT` states: the wrapper runs with the mirror as its working
    /// directory, so the root a place of this repository is read from is named rather than walked to from where the compiler stands.
    /// An edge that states the tree whose member list names its card stands below that tree, so an edge stated on one crate of a
    /// tree is read by every crate of it.
    pub fn declared_crate_root(&self) -> Option<PathBuf> {
        let anchor = match self.landing {
            Landing::HostManifest | Landing::SeamModule => crate::sources::repository_root(),
            Landing::MemberManifest => self.tree_of_its_own()?,
        };
        Some(anchor.join(self.path.trim_end_matches('/')))
    }

    fn tree_of_its_own(&self) -> Option<PathBuf> {
        match self.within.is_empty() {
            true => tree_of_a_dependency(self),
            false => tree_root_named(self.within),
        }
    }
}

/// The root of the tree with this id, read from the same repository root every place of a tree is read from.
pub fn tree_root_named(tree: &str) -> Option<PathBuf> {
    let repository = crate::sources::repository_root();
    let (_, trees) = crate::sources::trees().ok()?;
    let tree = trees.iter().find(|held| held.id == tree)?;
    Some(crate::sources::resolve_root(tree, &repository))
}

fn tree_of_a_dependency(dependency: &SeamDependency) -> Option<PathBuf> {
    let spec = registered().into_iter().find(|spec| {
        spec.dependencies
            .iter()
            .any(|held| held.name == dependency.name && held.path == dependency.path)
    })?;
    tree_root_of(spec)
}

pub enum Managed {
    Consolidated,
    Replaced,
    Host,
}

impl Managed {
    pub fn adds_an_edge(&self) -> bool {
        matches!(self, Self::Consolidated | Self::Replaced)
    }
}

pub enum Landing {
    HostManifest,
    SeamModule,
    MemberManifest,
}

impl PartialEq for Landing {
    fn eq(&self, other: &Self) -> bool {
        matches!(
            (self, other),
            (Landing::HostManifest, Landing::HostManifest)
                | (Landing::SeamModule, Landing::SeamModule)
                | (Landing::MemberManifest, Landing::MemberManifest)
        )
    }
}

pub enum SeamSeed {
    Module,
    Imports,
}

pub struct Rule {
    pub id: &'static str,
    pub file: &'static str,
    pub hold_back_in: Option<&'static str>,
    pub locate: Locate,
}

impl Rule {
    pub fn reported_id(&self, source_tree: &str) -> String {
        format!("{source_tree}.{}", self.id)
    }
}

pub enum Locate {
    Composition(composition::Composition),
    Completion(completion::Completion),
    Verified(passage::Narrowing),
}

pub enum Landed {
    Rewritten(String),
    Unlanded,
}

/// A stretch of the text a file is read from, held as the bytes it stands at: the seams rewrite that text in place, so a
/// site is a place in the string and never a place a parser reports beside it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct TextRange {
    start: usize,
    end: usize,
}

impl TextRange {
    pub fn of_call(call: &syn::ExprMethodCall, source: &str, cursor: usize) -> Self {
        let mut innermost = call;
        let mut reached = cursor;
        let mut walked = call.receiver.as_ref();
        loop {
            let receiver = spelled_at(source, innermost.receiver.as_ref(), reached, reached);
            reached = receiver.start;
            match walked {
                syn::Expr::MethodCall(nested) if nested.method == call.method => {
                    innermost = nested;
                    walked = nested.receiver.as_ref();
                }
                _ => break,
            }
        }
        spelled_at(source, &syn::Expr::MethodCall(call.clone()), reached, reached)
    }

    pub fn of_text(start: usize, end: usize) -> Result<Self, String> {
        match end < start {
            true => Err("a seam site ended before it began".to_string()),
            false => Ok(Self { start, end }),
        }
    }

    pub fn start(self) -> usize {
        self.start
    }

    pub fn ends_at(self, at: usize) -> bool {
        self.end <= at
    }

    pub fn bytes(self) -> (usize, usize) {
        (self.start, self.end)
    }
}

/// The stretch a piece of the source covers in the text it was read from: a syntax tree carries no place in any text, so
/// the piece is the name its own tokens spell, found from where the piece before it ended, and a name that stands nowhere
/// after that place covers the place it was looked for from and nothing past it.
fn spelled_at(source: &str, piece: &syn::Expr, from: usize, unsettled: usize) -> TextRange {
    let spelled = quote::ToTokens::to_token_stream(piece).to_string();
    match search_in(source, &spelled, from) {
        Some(start) => TextRange {
            start,
            end: start + spelled.len(),
        },
        None => TextRange {
            start: unsettled,
            end: unsettled,
        },
    }
}

/// The place a stretch of source stands at in the text it was read from, after the stretch stated before it: the text a
/// seam rewrites is the text the parser was handed, so a stretch found nowhere past that place is a site this text does
/// not carry.
pub fn search_in(text: &str, spelled: &str, from: usize) -> Option<usize> {
    text.get(from..)?.find(spelled).map(|at| at + from)
}

mod decl {
    use std::sync::OnceLock;

    use super::{Spec, DECLARATIONS};

    pub struct Declared {
        pub registered: Vec<Spec>,
    }

    static DECLARED: OnceLock<Declared> = OnceLock::new();

    pub fn declared() -> &'static Declared {
        DECLARED.get_or_init(|| Declared {
            registered: DECLARATIONS.0.iter().map(|spec| Spec::of(spec)).collect(),
        })
    }
}

pub struct Spec(&'static CrateSpec);

impl Spec {
    pub fn of(spec: &'static CrateSpec) -> Self {
        Self(spec)
    }

    pub fn crate_spec(&self) -> &'static CrateSpec {
        self.0
    }
}

pub struct Specs(&'static [&'static CrateSpec]);

pub const DECLARATIONS: Specs = Specs(DECLARED_LIST);

pub fn card_of(spec: &CrateSpec) -> Option<std::path::PathBuf> {
    let (repository, trees) = crate::sources::trees().ok()?;
    let tree = trees.iter().find(|tree| tree.id == spec.source_tree)?;
    let root = crate::sources::resolve_root(tree, &repository);
    let members = match crate::sources::taken_members(&repository, tree) {
        Ok(members) => members,
        Err(error) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} does not read the card of the members it lists, so no card of {} is found: \
                 {error}. Nothing is rewritten.",
                tree.id, spec.package
            );
            exit(97);
        }
    };
    for member in members {
        let card = root.join(member).join("Cargo.toml");
        let Ok(body) = std::fs::read_to_string(&card) else {
            continue;
        };
        if body.lines().any(|line| line.trim() == format!("name = \"{}\"", spec.package)) {
            return Some(card);
        }
    }
    None
}

/// The direct contents of a crate's own source directory, read the way the compiler reads a module body: a rule of one crate
/// may leave a module it writes beside the file it lands in, and a file that exists but is stated by no `mod` line is still
/// reachable from the crate root.
pub fn own_files(dir: &Path) -> std::io::Result<Vec<String>> {
    let mut names = Vec::new();
    for entry in std::fs::read_dir(dir)? {
        let Ok(entry) = entry else { continue };
        let Ok(name) = entry.file_name().into_string() else { continue };
        if entry.path().is_file() {
            names.push(name);
        }
    }
    names.sort();
    Ok(names)
}

pub fn registered() -> Vec<&'static CrateSpec> {
    decl::declared()
        .registered
        .iter()
        .map(Spec::crate_spec)
        .collect()
}

pub fn member_card(key: &str) -> Option<std::path::PathBuf> {
    let (repository, trees) = crate::sources::trees().ok()?;
    let mut standing = Vec::new();
    for tree in &trees {
        let root = crate::sources::resolve_root(tree, &repository);
        let members = match crate::sources::taken_members(&repository, tree) {
            Ok(members) => members,
            Err(error) => {
                eprintln!(
                    "[lvpa-wrapper] FATAL: {} does not read the card of the members it lists, so the card of {key} is \
                     told from no other: {error}. Nothing is rewritten.",
                    tree.id
                );
                exit(97);
            }
        };
        for name in members {
            let card = root.join(name).join("Cargo.toml");
            let Ok(body) = std::fs::read_to_string(&card) else {
                continue;
            };
            let states = body
                .lines()
                .any(|line| crate::rewrite::edge_key_of(line).is_some_and(|held| crate::edges::same_crate(held, key)));
            if states && !standing.contains(&card) {
                standing.push(card);
            }
        }
    }
    match standing.len() {
        1 => standing.pop(),
        _ => None,
    }
}

pub fn seams_named(module: &str) -> Vec<&'static Seam> {
    let mut out: Vec<&'static Seam> = Vec::new();
    for spec in registered() {
        for seam in spec.seams.iter().filter(|seam| inlines_a_seam(seam)) {
            if seam.module == module && !out.iter().any(|one| std::ptr::eq(*one, seam)) {
                out.push(seam);
            }
        }
    }
    out
}

pub fn spec_of_crate_root(root: &Path) -> Option<&'static CrateSpec> {
    let root = crate::sources::normalize(root);
    let claimed = registered()
        .into_iter()
        .filter(|spec| declared_root(spec).is_some_and(|declared| declared == root))
        .collect::<Vec<&'static CrateSpec>>();
    match claimed.as_slice() {
        [only] => Some(*only),
        _ => None,
    }
}

pub fn declared_root(spec: &CrateSpec) -> Option<String> {
    let tree_root = tree_root_of(spec)?;
    Some(crate::sources::normalize(&tree_root.join(spec.crate_root)))
}

fn tree_root_of(spec: &CrateSpec) -> Option<std::path::PathBuf> {
    tree_root_named(spec.source_tree)
}

fn within_a_tree_as(subject: &str) -> Option<String> {
    let (repository, trees) = crate::sources::trees().ok()?;
    let nested = crate::sources::normalize(Path::new(subject));
    trees.iter().find_map(|tree| {
        let root = crate::sources::normalize(&crate::sources::resolve_root(tree, &repository));
        let below = nested.strip_prefix(&root)?.strip_prefix('/')?;
        (!below.is_empty()).then(|| format!("{}/{}", tree.id, below))
    })
}

fn declares(subject: &str, spec: &CrateSpec) -> bool {
    let claimed = declared_within_tree(spec);
    crate::sources::normalize(Path::new(subject))
        .strip_suffix(&claimed)
        .is_some_and(|head| head.is_empty() || head.ends_with('/'))
}

fn declared_subdirectory(spec: &CrateSpec, subject: &str) -> bool {
    let claimed = declared_within_tree(spec);
    let nested = crate::sources::normalize(Path::new(subject));
    if declares(subject, spec) {
        return false;
    }
    match nested.find(&claimed) {
        Some(at) => at == 0 || nested.as_bytes()[at - 1] == b'/',
        None => false,
    }
}

fn declared_within_tree(spec: &CrateSpec) -> String {
    spec.crate_root.trim_matches('/').to_string()
}

fn within_a_tree(subject: &str) -> bool {
    if crate::sources::trees().is_err() {
        eprintln!(
            "[lvpa-wrapper] FATAL: the rule table's declaration `{}` did not resolve, so whether {subject} \
             is a crate this pass covers cannot be told, and every seam would read as one that need not land. \
             Nothing is rewritten against an unresolved table.",
            crate::sources::DECLARATION_RELATIVE
        );
        exit(97);
    }
    within_a_tree_as(subject).is_some()
}

pub enum Coverage {
    Claimed(&'static CrateSpec),
    Absorbed,
    Uncovered,
    Orphan,
    ForSeams(&'static CrateSpec),
}

fn claims_only_seams(spec: &CrateSpec) -> bool {
    spec.rules.is_empty()
        && spec.seams.iter().any(|seam| inlines_a_seam(seam) || !seam.dependencies.is_empty())
}

pub fn cover(crate_src: &str) -> Coverage {
    let mut matches: Vec<&'static CrateSpec> = Vec::new();
    let mut inside: Vec<&'static CrateSpec> = Vec::new();
    for spec in registered() {
        if declares(crate_src, spec) {
            matches.push(spec);
        } else if declared_subdirectory(spec, crate_src) {
            inside.push(spec);
        }
    }
    match matches.len() {
        1 if inside.is_empty() => match claims_only_seams(matches[0]) {
            true => match within_a_tree(crate_src) {
                true => Coverage::Absorbed,
                false => Coverage::ForSeams(matches[0]),
            },
            false => Coverage::Claimed(matches[0]),
        },
        0 if inside.is_empty() => {
            if within_a_tree(crate_src) {
                Coverage::Absorbed
            } else {
                Coverage::Uncovered
            }
        }
        1 if matches[0].source_dir.ends_with("/src") => Coverage::Orphan,
        _ => {
            let paths: Vec<String> = matches
                .iter()
                .map(|spec| format!("{} in tree `{}`", spec.crate_root, spec.source_tree))
                .collect();
            eprintln!(
                "[lvpa-wrapper] FATAL: {} specs claim the same crate root {crate_src}: {paths:?}. \
                 A crate must be covered by exactly one spec; resolve the overlap before building.",
                matches.len()
            );
            exit(94);
        }
    }
}
