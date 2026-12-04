use std::path::Path;
use std::process::exit;

pub mod ai_adapters;
pub mod composition;
pub mod completion;
pub mod computer_use;
pub mod desktop;
pub mod openalgo;
pub mod passage;
pub mod relay_service;
pub mod rename;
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

specs!(ai_adapters, computer_use, desktop, openalgo, webdriver);

pub struct CrateSpec {
    pub crate_path: &'static str,
    pub source_tree: &'static str,
    pub package: &'static str,
    pub crate_name: &'static str,
    pub package_module: Option<&'static str>,
    pub root: Option<&'static str>,
    pub dependencies: &'static [SeamDependency],
    pub seams: &'static [Seam],
    pub rules: &'static [Rule],
}

pub struct SeamHost(&'static str);

pub struct SeamBody(&'static str);

impl SeamHost {
    pub const fn of(path: &'static str) -> Self {
        Self(path)
    }

    pub const fn as_str(&self) -> &'static str {
        self.0
    }

    pub fn at(&self, root: &Path) -> std::path::PathBuf {
        root.join(self.0)
    }
}

impl SeamBody {
    pub const fn of(path: &'static str) -> Self {
        Self(path)
    }

    pub const fn as_str(&self) -> &'static str {
        self.0
    }
}

fn inlines_a_seam(seam: &Seam) -> bool {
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
}
impl SeamDependency {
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

    pub fn alias(&self) -> Option<String> {
        Some(self.package.replace('-', "_"))
    }

    pub fn declared_name(&self) -> String {
        match self.declared.is_empty() {
            false => self.declared.to_string(),
            true => self.alias().unwrap_or_else(|| self.name.to_string()),
        }
    }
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
    Surround(rename::Surround),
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
        let card = root.join(&member).join("Cargo.toml");
        let Ok(body) = std::fs::read_to_string(&card) else {
            continue;
        };
        if body.lines().any(|line| line.trim() == format!("name = \"{}\"", spec.package)) {
            return Some(card);
        }
    }
    None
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
            let card = root.join(&name).join("Cargo.toml");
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
    let repository = crate::sources::repository_root();
    let (_, trees) = crate::sources::trees().ok()?;
    let tree = trees.iter().find(|tree| tree.id == spec.source_tree)?;
    let mirrored = crate::sources::resolve_root(tree, &repository).join(spec.crate_path);
    match spec.root {
        Some(root) => Some(crate::sources::normalize(&mirrored.join(root))),
        None => holds_a_crate_root(&mirrored).then(|| crate::sources::normalize(&mirrored)),
    }
}

fn holds_a_crate_root(src: &Path) -> bool {
    src.read_dir()
        .map(|entries| {
            entries.flatten().any(|entry| {
                entry.path().is_file() && entry.path().extension().is_some_and(|ext| ext == "rs")
            })
        })
        .unwrap_or(false)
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
    let nested = spec.crate_path.trim_matches('/');
    match spec.root {
        Some(root) => format!("{nested}/{}", root.trim_matches('/')),
        None => nested.to_string(),
    }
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
        1 if matches[0].crate_path.ends_with("/src") => Coverage::Orphan,
        _ => {
            let paths: Vec<String> = matches
                .iter()
                .map(|spec| format!("{} in tree `{}`", spec.crate_path, spec.source_tree))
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
