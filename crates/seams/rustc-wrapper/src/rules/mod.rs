use std::collections::BTreeMap;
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
    pub source_tree: &'static str,
    pub package: &'static str,
    pub dependencies: &'static [SeamDependency],
    pub seams: &'static [Seam],
    pub rules: &'static [Rule],
}

/// The crate a seam is: the place it stands at below the repository root, the package its card states, the module its body
/// stands as in the crate this pass writes, and the source its body is read from at that place.
pub struct OwnedCrate {
    pub path: &'static str,
    pub package: &'static str,
    pub module: &'static str,
    pub source: &'static str,
}

impl OwnedCrate {
    pub fn card(&self) -> PathBuf {
        crate::sources::repository_root().join(self.path).join(crate::sources::HOST_MANIFEST)
    }

    pub fn source(&self) -> PathBuf {
        crate::sources::repository_root().join(self.path).join(self.source)
    }
}

pub struct Seam {
    pub module: &'static str,
    pub seeds: &'static [&'static str],
    /// The crate this seam is, written at the place the seam is declared rather than read back off `edges`.
    pub owned: OwnedCrate,
    pub edges: &'static [SeamDependency],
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
    /// An edge of a crate of this repository: it lands in the card of that crate, which stands at the place it states from
    /// the repository root, and it is read by the crate of `read_by` below the tree that crate stands in.
    pub const fn seam_crate(package: &'static str, path: &'static str, read_by: Option<&'static str>) -> Self {
        Self {
            name: package,
            package,
            version: None,
            path,
            declared: "",
            features: &[],
            stands_down: false,
            read_by,
            landing: Landing::SeamModule { path },
            managed: Managed::Host,
        }
    }

    /// The same edge landing in the host card instead, as the dependency item that names the seam crate by its place.
    pub const fn hosted(self) -> Self {
        Self {
            landing: Landing::HostManifest,
            managed: Managed::Consolidated,
            ..self
        }
    }

    /// An edge a seam's own card already states: the card at `path` is the one declaration of the version and the features, so the
    /// seam names the package and the place and reads neither a second time.
    pub const fn member(package: &'static str) -> Self {
        Self {
            name: package,
            package,
            version: None,
            path: "",
            declared: "",
            features: &[],
            stands_down: false,
            read_by: None,
            landing: Landing::MemberManifest { tree: "", path: "" },
            managed: Managed::Replaced,
        }
    }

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
            Landing::SeamModule { .. } | Landing::HostManifest => Some(self.declared_name()),
            Landing::MemberManifest { .. } => None,
        }
    }

    pub fn kind(&self) -> LandingKind {
        self.landing.kind()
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
            Landing::SeamModule { .. } => self.package.to_string(),
            Landing::HostManifest | Landing::MemberManifest { .. } => match self.declared.is_empty() {
                false => self.declared.to_string(),
                true => self.alias().unwrap_or_else(|| self.name.to_string()),
            },
        }
    }

    /// The place the edge stands at, read below the root its own `path` is anchored to: an edge of this repository's seam
    /// crate states `crates/seams/<name>` from the repository root, and a crate of an absorbed tree states the place it holds
    /// below that tree. `trees` is the one resolution of every tree root this pass acts on, so a tree missing from it was
    /// never resolved.
    pub fn declared_crate_root(&self, trees: &Trees) -> Result<PathBuf, Unresolved> {
        let anchor = match self.landing {
            Landing::HostManifest | Landing::SeamModule { .. } => crate::sources::repository_root(),
            Landing::MemberManifest { .. } => match self.read_by {
                Some(tree) => trees.root(tree).ok_or(Unresolved::NoTree(tree))?,
                None => return Err(Unresolved::NoTree(self.package)),
            },
        };
        Ok(anchor.join(self.path.trim_end_matches('/')))
    }

    /// The one statement of the card an edge lands in: the host card for an edge of the crate this pass writes, the card of
    /// the seam crate itself for an edge a seam states, and the card the tree holds it at for a member's edge.
    pub fn card(&self, host_manifest: &Path, trees: &Trees) -> Result<PathBuf, Unresolved> {
        Ok(match &self.landing {
            Landing::HostManifest => host_manifest.to_path_buf(),
            Landing::SeamModule { .. } => self
                .declared_crate_root(trees)?
                .join(crate::sources::HOST_MANIFEST),
            Landing::MemberManifest { tree, path } => trees
                .root(tree)
                .ok_or(Unresolved::NoTree(tree))?
                .join(path)
                .join(crate::sources::HOST_MANIFEST),
        })
    }
}

/// Every tree root the pass acts on, resolved once: the tree a spec is written for and the tree an edge is read by are read
/// off the one table this pass was handed, and no crate stands anywhere but below a root standing here.
pub struct Trees {
    roots: BTreeMap<String, PathBuf>,
}

impl Trees {
    /// The trees this pass stands over, each read at the root the one declaration names for it, or the tree standing at no
    /// such root and why. A tree the table states no root for stands nowhere this pass can read.
    pub fn resolve() -> Result<Self, Unresolved> {
        let (repository, trees) = crate::sources::trees().map_err(|error| Unresolved::NoTable(error.to_string()))?;
        let mut roots = BTreeMap::new();
        for held in &trees {
            let root = crate::sources::resolve_root(held, &repository);
            if !root.is_dir() {
                return Err(Unresolved::NoRoot { tree: held.id.clone(), at: root });
            }
            roots.insert(held.id.clone(), root);
        }
        Ok(Self { roots })
    }

    /// The root a tree of this pass stands at, or nothing for a tree this pass never resolved.
    pub fn root(&self, tree: &str) -> Option<PathBuf> {
        self.roots.get(tree).cloned()
    }
}

/// Why a tree root of this pass stands unresolved: the declaration the roots are read off reads as no table at all, or it
/// marks no root for one tree, or the root it marks stands at no directory.
pub enum Unresolved {
    NoTable(String),
    NoRoot { tree: String, at: PathBuf },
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
            Unresolved::NoTree(tree) => {
                write!(formatter, "the tree `{tree}` a spec is declared against stands in no table this pass reads")
            }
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
    /// The card of the crate this pass writes.
    HostManifest,
    /// The card of a seam crate of this repository, at the place it states from the repository root, which lands the edge
    /// in its own `Cargo.toml`.
    SeamModule { path: &'static str },
    /// The card of a crate of an absorbed tree, at `path` below the root of `tree`.
    MemberManifest { tree: &'static str, path: &'static str },
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum LandingKind {
    HostManifest,
    SeamModule,
    MemberManifest,
}

impl Landing {
    pub fn kind(&self) -> LandingKind {
        match self {
            Landing::HostManifest => LandingKind::HostManifest,
            Landing::SeamModule { .. } => LandingKind::SeamModule,
            Landing::MemberManifest { .. } => LandingKind::MemberManifest,
        }
    }
}

impl PartialEq for Landing {
    fn eq(&self, other: &Self) -> bool {
        self.kind() == other.kind()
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

    use super::CrateSpec;

    pub struct Declared {
        pub registered: Vec<&'static CrateSpec>,
    }

    static DECLARED: OnceLock<Declared> = OnceLock::new();

    pub fn declared() -> &'static Declared {
        DECLARED.get_or_init(|| Declared {
            registered: DECLARATIONS.0.to_vec(),
        })
    }
}

pub struct Specs(&'static [&'static CrateSpec]);

pub const DECLARATIONS: Specs = Specs(DECLARED_LIST);

pub fn registered() -> Vec<&'static CrateSpec> {
    decl::declared().registered.clone()
}

pub fn seams_named(module: &str) -> Vec<&'static Seam> {
    let mut out: Vec<&'static Seam> = Vec::new();
    for spec in registered() {
        for seam in spec.seams.iter() {
            if seam.module == module && !out.iter().any(|one| std::ptr::eq(*one, seam)) {
                out.push(seam);
            }
        }
    }
    out
}

/// Every spec of this pass with the crate root it claims, each read at the tree root resolved for it: one resolution answers
/// every root the pass acts on, and a spec whose tree stands unresolved leaves the whole of it unresolved.
fn claimed_roots(trees: &Trees) -> Result<Vec<(&'static CrateSpec, String)>, Unresolved> {
    let mut claimed = Vec::new();
    for spec in registered() {
        let tree = trees.root(spec.source_tree).ok_or(Unresolved::NoTree(spec.source_tree))?;
        let root = tree.join(spec.crate_root.trim_matches('/'));
        claimed.push((spec, crate::sources::normalize(&root)));
    }
    Ok(claimed)
}

fn declares(subject: &str, claimed: &str) -> bool {
    crate::sources::normalize(Path::new(subject))
        .strip_suffix(claimed)
        .is_some_and(|head| head.is_empty() || head.ends_with('/'))
}

fn declared_subdirectory(subject: &str, claimed: &str) -> bool {
    if declares(subject, claimed) {
        return false;
    }
    let nested = crate::sources::normalize(Path::new(subject));
    nested.find(claimed).is_some_and(|at| at == 0 || nested.as_bytes().get(at - 1) == Some(&b'/'))
}

/// What this pass says about one crate it was handed, in the one term the pass acts on: the spec whose crate root this is,
/// which lands its seams, or nothing, which lands nothing. A spec lands every seam it declares, whether or not a rule of
/// that spec names it, so which of its seam sets lands stands in the spec rather than beside the answer.
pub enum Coverage {
    /// The crate root of this spec, which carries its seams and the rules that spec declares.
    Claimed(&'static CrateSpec),
    /// The crate stands below no spec's crate root and inside no tree a spec declares: a pass handed it means `scripts/`
    /// and the declarations state different sources, so the pass stops.
    Uncovered,
}

/// What this pass covers, in the one term the pass acts on: every tree root it read a crate root off, kept for the seams
/// that are read at the same roots, and which spec the crate it was handed belongs to.
pub struct Covered {
    pub trees: Trees,
    pub coverage: Coverage,
}

pub fn cover(crate_src: &str) -> Covered {
    let trees = Trees::resolve().unwrap_or_else(|unresolved| {
        eprintln!("[lvpa-wrapper] FATAL: {unresolved}. No crate of this pass has a root to be read at, so the pass stops here.");
        exit(93);
    });
    let claimed = claimed_roots(&trees).unwrap_or_else(|unresolved| {
        eprintln!(
            "[lvpa-wrapper] FATAL: {unresolved}, and every spec this pass declares is written against a tree standing \
             resolved. The pass stops here."
        );
        exit(93);
    });
    let mut matches: Vec<&'static CrateSpec> = Vec::new();
    let mut inside: Vec<&'static CrateSpec> = Vec::new();
    for (spec, root) in &claimed {
        if declares(crate_src, root) {
            matches.push(spec);
        } else if declared_subdirectory(crate_src, root) {
            inside.push(spec);
        }
    }
    let coverage = match (matches.len(), inside.len()) {
        (1, 0) => Coverage::Claimed(matches[0]),
        (0, 0) => Coverage::Uncovered,
        (0, trees) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {crate_src} sits inside the tree(s) this pass declares and no crate declaration \
                 names it, and {trees} trees hold this crate. A crate the declaration does not name would be built \
                 without the seam it owes, so the pass stops here."
            );
            exit(93);
        }
        (1, trees) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {crate_src} sits inside the tree(s) this pass declares and no crate declaration \
                 names it, and {trees} trees hold this crate. A crate the declaration does not name would be built \
                 without the seam it owes, so the pass stops here."
            );
            exit(93);
        }
        (claimed, _trees) => {
            let paths: Vec<String> = matches
                .iter()
                .map(|spec| format!("{} in tree `{}`", spec.crate_root, spec.source_tree))
                .collect();
            eprintln!(
                "[lvpa-wrapper] FATAL: {claimed} specs claim the same crate root {crate_src}: {paths:?}. A crate must be \
                 covered by exactly one spec; resolve the overlap before building."
            );
            exit(94);
        }
    };
    Covered { trees, coverage }
}
