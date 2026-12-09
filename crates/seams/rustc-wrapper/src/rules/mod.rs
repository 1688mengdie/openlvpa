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
    pub source_dir: &'static str,
    pub source_tree: &'static str,
    pub package: &'static str,
    pub dependencies: &'static [SeamDependency],
    pub seams: &'static [Seam],
    pub rules: &'static [Rule],
}

/// A seam's own crate: the crate the seam's source is written into, and the card it stands as.
pub struct OwnedCrate {
    pub path: &'static str,
    pub package: &'static str,
    pub edges: &'static [SeamDependency],
}

impl OwnedCrate {
    /// The name the covered crate reads this crate by as a module: the one statement of it, which every reader of that name
    /// takes it from.
    pub fn module(&self) -> String {
        self.package.replace('-', "_")
    }

    pub fn card(&self) -> PathBuf {
        crate::sources::repository_root()
            .join(self.path.trim_end_matches('/'))
            .join(crate::sources::HOST_MANIFEST)
    }

    /// The source of the module this crate stands as, read below the root its card stands in: a card carrying no module
    /// source is no crate this pass can land a seam body from, so it stops the pass at the place it was read.
    pub fn source(&self, card: &Path) -> std::io::Result<PathBuf> {
        let source = card.parent().unwrap_or(card).join(MODULE_SOURCE);
        match source.is_file() {
            true => Ok(source),
            false => Err(std::io::Error::new(
                std::io::ErrorKind::NotFound,
                format!("{} states no module source at {}", card.display(), source.display()),
            )),
        }
    }
}

const MODULE_SOURCE: &str = "src/lib.rs";

const NO_FEATURES: &[String] = &[];

pub struct Seam {
    pub module: &'static str,
    pub seeds: &'static [&'static str],
    pub owned: &'static OwnedCrate,
}

pub struct SeamDependency {
    pub name: &'static str,
    pub package: &'static str,
    pub version: Option<&'static str>,
    pub declared: &'static str,
    pub features: &'static [String],
    pub stands_down: bool,
    pub landing: Landing,
    pub managed: Managed,
}

impl SeamDependency {
    /// An edge a crate already states on its own card: the card the landing names is the one declaration of the version and
    /// the features, so the edge names the package and the place and reads neither a second time.
    const fn stated(package: &'static str, landing: Landing, managed: Managed) -> Self {
        Self {
            name: package,
            package,
            version: None,
            declared: "",
            features: NO_FEATURES,
            stands_down: false,
            landing,
            managed,
        }
    }

    /// An edge a seam's own crate states in its own card: the card that crate stands as is the one declaration of the
    /// version and the features, so the edge names the package and reads neither a second time.
    pub const fn member(package: &'static str) -> Self {
        Self {
            name: package,
            package,
            version: None,
            declared: "",
            features: NO_FEATURES,
            stands_down: false,
            landing: Landing::MemberManifest { tree: "", path: "" },
            managed: Managed::Replaced,
        }
    }

    /// The edge the covered crate reads this seam's own crate through: it lands in the card of that crate, and every crate
    /// of this repository states it under the package's name at the place `path` names.
    pub const fn hosted(package: &'static str, path: &'static str) -> Self {
        Self::stated(package, Landing::HostManifest { path }, Managed::Consolidated)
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
            Landing::MemberManifest { .. } => None,
            Landing::HostManifest { .. } => Some(self.declared_name()),
        }
    }

    /// The name a package is read by as a crate: the one statement of it, which every name below is taken from.
    pub fn alias(&self) -> Option<String> {
        Some(self.package.replace('-', "_"))
    }

    /// The key the edge stands under, read by the landing it carries: a crate of this repository states its edge under the
    /// package's name, and an edge landed in a card the pass writes is read by the crate name the package is, since that is
    /// the name the code the card serves spells.
    pub fn declared_name(&self) -> String {
        match self.declared.is_empty() {
            false => self.declared.to_string(),
            true => self.alias().unwrap_or_else(|| self.name.to_string()),
        }
    }

    /// The place this edge's own crate stands at, read below the tree its landing states: an edge landing in the card of the
    /// crate the pass was handed stands at no place of its own.
    pub fn declared_crate_root(&self, trees: &Trees) -> Option<PathBuf> {
        match &self.landing {
            Landing::HostManifest { .. } => None,
            Landing::MemberManifest { tree, path } => Some(trees.root(tree)?.join(path.trim_end_matches('/'))),
        }
    }

    /// The one place this edge's card stands, read by the landing it carries: the card the pass was handed, or the card at
    /// the place the landing states. An edge whose landing states no place stands on the card the crate it is owed by states,
    /// which is the card the pass was handed.
    pub fn card(&self, host_manifest: &Path, trees: &Trees) -> PathBuf {
        match &self.landing {
            Landing::HostManifest { .. } => host_manifest.to_path_buf(),
            Landing::MemberManifest { .. } => {
                let root = match self.declared_crate_root(trees) {
                    Some(root) => root,
                    None => return host_manifest.to_path_buf(),
                };
                root.join(crate::sources::HOST_MANIFEST)
            }
        }
    }
}

/// Every tree root the pass acts on, resolved once: the tree a spec is written for and the tree a landing is read by are
/// read off the one table this pass was handed, and every tree a landing names stands resolved here before the pass reads a
/// card below it.
pub struct Trees {
    roots: BTreeMap<String, PathBuf>,
}

impl Trees {
    pub fn resolve() -> Result<Self, Unresolved> {
        let (repository, trees) = crate::sources::trees().map_err(|error| Unresolved::NoTable(error.to_string()))?;
        let mut roots = BTreeMap::new();
        for held in &trees {
            roots.insert(held.id.clone(), crate::sources::resolve_root(held, &repository));
        }
        let mut named: Vec<&'static str> = registered().iter().map(|spec| spec.source_tree).collect();
        for spec in registered() {
            for dependency in spec.dependencies.iter() {
                if let Some((tree, _)) = dependency.landing.standing() {
                    named.push(tree);
                }
            }
            for seam in spec.seams {
                for dependency in seam.owned.edges.iter() {
                    if let Some((tree, _)) = dependency.landing.standing() {
                        named.push(tree);
                    }
                }
            }
        }
        for tree in named {
            if !roots.contains_key(tree) {
                return Err(Unresolved::NoTree(tree));
            }
        }
        Ok(Self { roots })
    }

    pub fn root(&self, tree: &str) -> Option<PathBuf> {
        self.roots.get(tree).cloned()
    }
}

/// Why a tree of this pass stands unresolved: the declaration the roots are read off reads as no table at all, or it marks no
/// root for one tree a spec or a landing names.
pub enum Unresolved {
    NoTable(String),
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
            Unresolved::NoTree(tree) => {
                write!(formatter, "the tree `{tree}` a spec is declared against stands in no table this pass reads")
            }
        }
    }
}

pub enum Managed {
    Consolidated,
    Replaced,
}

impl Managed {
    pub fn adds_an_edge(&self) -> bool {
        matches!(self, Self::Consolidated | Self::Replaced)
    }
}

/// The card an edge lands in, carried by the edge itself: the place a card stands is the landing's own field, so the pass
/// never spells a card a second time, and no edge lands in a card standing nowhere.
pub enum Landing {
    /// The card of the crate the pass was handed, which states the edges that crate reads its host through, at the place
    /// the edge stands at from this repository's root.
    HostManifest { path: &'static str },
    /// The card of a crate of an absorbed tree, read at the tree the tree table states. A landing stating no tree stands on
    /// the card of the crate it is owed by, which is the card the pass was handed.
    MemberManifest { tree: &'static str, path: &'static str },
}

impl Landing {
    /// The tree this landing's card is read below, and the place it holds there: a card read below no tree states none, so
    /// every tree a card is read below is resolved before any card is read.
    pub fn standing(&self) -> Option<(&'static str, &'static str)> {
        let (tree, path) = match self {
            Landing::HostManifest { .. } => return None,
            Landing::MemberManifest { tree, path } => (*tree, *path),
        };
        match tree.is_empty() {
            true => None,
            false => Some((tree, path)),
        }
    }

    /// The place this landing states the edge stands at, which every reader of that place takes it from.
    pub fn path(&self) -> &'static str {
        match self {
            Landing::HostManifest { path } | Landing::MemberManifest { path, .. } => path,
        }
    }
}

impl PartialEq for Landing {
    fn eq(&self, other: &Self) -> bool {
        matches!(
            (self, other),
            (Landing::HostManifest { .. }, Landing::HostManifest { .. })
                | (Landing::MemberManifest { .. }, Landing::MemberManifest { .. })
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

    use super::{CrateSpec, DECLARATIONS};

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
            if seam.module == module {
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
        let tree = trees.root(spec.source_tree).ok_or_else(|| Unresolved::NoTree(spec.source_tree))?;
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
    /// Every spec's tree root stands resolved and no spec names this crate root: it owes nothing, and nothing lands.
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
        eprintln!("[lvpa-wrapper] FATAL: {unresolved}. No crate of this pass stands stated against a tree, so the pass stops here.");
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
    for (spec, root) in claimed {
        if declares(crate_src, &root) {
            matches.push(spec);
        } else if declared_subdirectory(crate_src, &root) {
            inside.push(spec);
        }
    }
    let coverage = match inside.len() {
        0 => match matches.len() {
            1 => Coverage::Claimed(matches[0]),
            0 => Coverage::Uncovered,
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
        },
        1 => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {crate_src} sits in the tree of `{}` and no crate declaration names it. A crate \
                 the declaration does not name would be built without the seam it owes, so the pass stops here.",
                inside[0].crate_root
            );
            exit(93);
        }
        _ => {
            let paths: Vec<String> = inside
                .iter()
                .map(|spec| format!("{} in tree `{}`", spec.crate_root, spec.source_tree))
                .collect();
            eprintln!(
                "[lvpa-wrapper] FATAL: {} crate roots this pass declares stand above {crate_src}: {paths:?}. \
                 A crate must stand in exactly one tree of this pass; resolve the overlap before building.",
                inside.len()
            );
            exit(94);
        }
    };
    Covered { trees, coverage }
}
