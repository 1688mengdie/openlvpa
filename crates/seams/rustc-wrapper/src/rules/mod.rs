use std::path::{Path, PathBuf};
use std::process::exit;

pub mod ai_adapters;
pub mod composition;
pub mod passage;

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

specs!(ai_adapters);

pub struct CrateSpec {
    pub crate_root: &'static str,
    pub source_dir: &'static str,
    pub source_tree: &'static str,
    pub package: &'static str,
    pub dependencies: &'static [SeamDependency],
    pub seams: &'static [Seam],
    pub rules: &'static [Rule],
}

/// A seam crate placed in the mirror workspace as a member: the place it stands at from the repository root, and the crate
/// the card at that place states itself as.
pub struct SeamMember(&'static str, &'static str);

impl SeamMember {
    pub const fn of(path: &'static str, package: &'static str) -> Self {
        Self(path, package)
    }

    /// One key a seam's source reads through `workspace = true`: the crate the seam is written into names it, and the row
    /// states no series of its own, since the table above the member states the one series the lock resolves.
    pub const fn member(key: &'static str) -> SeamDependency {
        SeamDependency {
            name: key,
            package: key,
            version: None,
            path: "",
            declared: "",
            features: &[],
            stands_down: false,
            read_by: None,
            landing: Landing::MemberManifest,
            managed: Managed::Replaced,
        }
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
            read_by: None,
            landing: Landing::SeamModule,
            managed: Managed::Host,
        }
    }
}

pub fn inlines_a_seam(seam: &Seam) -> bool {
    seam.dependencies
        .iter()
        .any(|dependency| matches!(dependency.landing, Landing::SeamModule))
}

/// One seam's own source, read at the place that seam is placed: the body is a crate of this repository, so the place it is read
/// from is the place the member card states, resolved below the repository root every card of this repository is read from.
pub fn seam_source(seam: &Seam) -> Option<PathBuf> {
    let placed = seam
        .dependencies
        .iter()
        .find(|dependency| matches!(dependency.landing, Landing::SeamModule))?;
    Some(crate::sources::workspace_root()?.join(placed.path.trim_end_matches('/')).join(SEAM_SOURCE))
}

const SEAM_SOURCE: &str = "src/lib.rs";

pub struct Seam {
    pub module: &'static str,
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
}

pub struct SeamDependency {
    pub name: &'static str,
    pub package: &'static str,
    pub version: Option<&'static str>,
    pub path: &'static str,
    pub declared: &'static str,
    pub features: &'static [String],
    pub stands_down: bool,
    /// An edge a crate of this repository reads: it lands in the card stated at `path` itself, which is the crate of `name`
    /// that reads it rather than the crate the spec stands on, and `declared` is the key it stands under there.
    pub read_by: Option<&'static str>,
    pub landing: Landing,
    pub managed: Managed,
}
impl SeamDependency {
    pub fn reads_a_crate(&self) -> bool {
        self.read_by.is_some()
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
    pub fn declared_crate_root(&self) -> Option<PathBuf> {
        let anchor = match self.landing {
            Landing::HostManifest | Landing::SeamModule => crate::sources::repository_root(),
            Landing::MemberManifest => self.card_of_the_reader()?,
        };
        Some(anchor.join(self.path.trim_end_matches('/')))
    }

    fn tree_root_named(tree: &str) -> Option<PathBuf> {
        let (repository, trees) = crate::sources::trees().ok()?;
        let held = trees.iter().find(|held| held.id == tree)?;
        Some(crate::sources::resolve_root(held, &repository))
    }

    fn card_of_the_reader(&self) -> Option<PathBuf> {
        let tree = self.read_by?;
        Some(Self::tree_root_named(tree)?.join(self.path.trim_end_matches('/')))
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
    Verified(passage::Narrowing),
}

pub enum Landed {
    Rewritten(String),
    Unlanded,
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

pub fn registered() -> Vec<&'static CrateSpec> {
    decl::declared()
        .registered
        .iter()
        .map(Spec::crate_spec)
        .collect()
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
    match crate::sources::trees() {
        Ok(_) => within_a_tree_as(subject).is_some(),
        Err(error) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: the rule table's declaration `{}` did not resolve ({error}), so whether {subject} \
                 is a crate this pass covers cannot be told, and every seam would read as one that need not land. \
                 Nothing is rewritten against an unresolved table.",
                crate::sources::DECLARATION_RELATIVE
            );
            exit(97);
        }
    }
}

/// What this pass says about one crate it was handed: a crate root of a spec, which carries that spec's seams and rules, or
/// a crate no spec's rule reaches, which lands nothing. A crate the spec names stands at that spec's crate root, so those
/// two names are the whole answer and neither stands for the other.
pub enum Coverage {
    /// The crate root of this spec, which carries its seams and its rules.
    Claimed(&'static CrateSpec),
    /// The crate root of this spec, which carries the spec's seams and none of its rules.
    Seamless(&'static CrateSpec),
    /// A crate of a tree this pass names none of whose files any spec's rule reaches: it owes no seam, and nothing lands.
    Absorbed,
    /// A crate no spec names and no tree carries, so no seam of this pass may land in it.
    Outside,
    /// The crate root of a spec, holding none of the rules that spec declares.
    Orphan,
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
        1 if inside.is_empty() && matches[0].rules.is_empty() => Coverage::Seamless(matches[0]),
        1 if inside.is_empty() => Coverage::Claimed(matches[0]),
        0 if inside.is_empty() => within_a_tree(crate_src).then_some(Coverage::Absorbed).unwrap_or(Coverage::Outside),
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
