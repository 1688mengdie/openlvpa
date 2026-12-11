use std::path::{Path, PathBuf};
use std::process::exit;

pub mod ai_adapters;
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
    /// The crate the rules of this spec are read in, stated from the repository root, which is the one base every place
    /// this pass reads is stated from. `Rule::file` carries the tree's own path to a file, so neither is read as a path
    /// below the other.
    pub crate_root: &'static str,
    pub source_tree: &'static str,
    pub package: &'static str,
    pub hosted: &'static [HostedSeam],
    pub seams: &'static [Seam],
    pub rules: &'static [Rule],
}

impl CrateSpec {
    /// The file a rule of this spec stands in: the file's own path from the repository root, the same base the crate and
    /// every seam of this pass are stated from.
    pub fn file_of(&self, rule: &Rule) -> PathBuf {
        crate::sources::repository_root().join(rule.file)
    }
}

/// The crate a seam is: the place it stands at below the repository root, the package its card states, the module this
/// repository's crate is read by, the name its body carries once it lands in the crate this pass writes, and the source
/// its body is read from at that place.
pub struct OwnedCrate {
    pub path: &'static str,
    pub package: &'static str,
    pub module: &'static str,
    pub landed: &'static str,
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
            landing: Landing::MemberManifest {
                tree: "",
                path: "",
                read_by: ReadBy::Seam,
            },
            managed: Managed::Replaced,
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
            Landing::SeamModule { .. } | Landing::HostManifest => Some(self.declared_name()),
            Landing::MemberManifest { .. } => None,
        }
    }

    /// The key the edge stands under, read by the landing it carries: a seam crate this repository writes into a card of its own
    /// states its name as package and as crate, so the key is the package's name; an edge landed in a card the mirror writes is
    /// read by the crate name the package is, since that is the name the code the card serves spells.
    pub fn declared_name(&self) -> String {
        match self.landing {
            Landing::SeamModule { .. } => self.package.to_string(),
            Landing::HostManifest | Landing::MemberManifest { .. } => match self.declared.is_empty() {
                false => self.declared.to_string(),
                true => self.name.replace('-', "_"),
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
            Landing::MemberManifest { tree, path, .. } => trees
                .root(tree)
                .ok_or(Unresolved::NoTree(tree))?
                .join(path)
                .join(crate::sources::HOST_MANIFEST),
        })
    }
}

pub use crate::sources::{Trees, Unresolved};

pub enum Managed {
    Consolidated,
    Replaced,
    Host,
}

/// Who reads an edge: a seam of this repository, or a crate of the tree the seam lands in whose card is read above the seam's
/// own. The second is a crate the seam is carried by, so the edge it reads onto the seam is a link down this repository's
/// crate from the tree's own, never a link the tree's crate takes on this repository.
pub enum ReadBy {
    Seam,
    Crate,
}

pub enum Landing {
    /// The card of the crate this pass writes.
    HostManifest,
    /// The card of a seam crate of this repository, at the place it states from the repository root, which lands the edge
    /// in its own `Cargo.toml`.
    SeamModule { path: &'static str },
    /// The card of a crate of an absorbed tree, at `path` below the root of `tree`, read by the crate `read_by` states.
    MemberManifest {
        tree: &'static str,
        path: &'static str,
        read_by: ReadBy,
    },
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum LandingKind {
    HostManifest,
    SeamModule,
    MemberManifest,
}

impl LandingKind {
    fn of(landing: &Landing) -> Self {
        match landing {
            Landing::HostManifest => LandingKind::HostManifest,
            Landing::SeamModule { .. } => LandingKind::SeamModule,
            Landing::MemberManifest { .. } => LandingKind::MemberManifest,
        }
    }
}

impl PartialEq for Landing {
    fn eq(&self, other: &Self) -> bool {
        LandingKind::of(self) == LandingKind::of(other)
    }
}

/// A seam whose body is pasted into a crate of a tree stands in that crate, so the crate's own card states the edge onto
/// this repository's crate: the seam is read down from the tree, and the tree's crate reads this repository's crate. The
/// body lands in a directory of its own under `path`, so two seams of the one crate stand beside each other and neither
/// takes the other's file.
pub struct HostedSeam {
    pub seam: &'static Seam,
    pub tree: &'static str,
    pub path: &'static str,
    pub profile: &'static str,
}

impl HostedSeam {
    pub const fn of(seam: &'static Seam, tree: &'static str, path: &'static str, profile: &'static str) -> Self {
        Self {
            seam,
            tree,
            path,
            profile,
        }
    }

    /// The one statement of an edge onto a crate of this repository: the card of the crate of the tree that reads it, and the
    /// key it stands under there — the package's name as the crate is written, since that is what the card joins as a path
    /// dependency.
    pub fn edge(&self) -> (String, &'static str) {
        (
            format!("{}/{}", self.landed_below().trim_end_matches('/'), crate::sources::HOST_MANIFEST),
            self.seam.owned.package,
        )
    }

    /// The directory this seam's body lands in: the crate the hosted seams of a tree share, and one directory of its own
    /// below it, named by the profile the rules of it are written for.
    pub fn landed_below(&self) -> String {
        format!("{}/{}", self.path.trim_end_matches('/'), self.profile)
    }
}

/// A rule of this pass: the seam whose body takes one named unit's place in `file`, the function the body opens into for a
/// unit that is no whole item of its own, and the unit itself, named rather than spelled. `file` is stated from the
/// repository root exactly as the tree states it, which is the base `crate_root` is stated from.
pub struct Rule {
    pub id: &'static str,
    pub file: &'static str,
    pub hold_back_in: Option<&'static str>,
    pub profile: &'static str,
    pub seam: &'static str,
    pub entry: Option<&'static str>,
    pub name: &'static str,
    pub kind: Located,
    pub host: Option<&'static str>,
}

impl Rule {
    pub fn reported_id(&self, source_tree: &str) -> String {
        format!("{source_tree}.{}", self.id)
    }
}

pub use crate::sited::Located;

pub enum Landed {
    Rewritten(String),
    Unlanded,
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

/// The seam a rule is written for, read by the module its source spells rather than by the name it lands under: a rule
/// names the seam it acts on by the module name its `to` states, and so does the crate the seam lands in.
pub fn seams_named(module: &str) -> Vec<&'static Seam> {
    let mut out: Vec<&'static Seam> = Vec::new();
    for spec in registered() {
        for seam in spec.seams.iter() {
            if seam.owned.module == module && !out.iter().any(|one| std::ptr::eq(*one, seam)) {
                out.push(seam);
            }
        }
    }
    out
}

/// Every spec of this pass with the crate root it claims, each read at the tree root resolved for it: one resolution answers
/// every root the pass acts on, and a spec whose tree stands unresolved or whose crate root stands at no directory leaves
/// the whole of it unresolved.
fn claimed_roots(trees: &Trees) -> Result<Vec<(&'static CrateSpec, String)>, Unresolved> {
    let mut claimed = Vec::new();
    for spec in registered() {
        claimed.push((spec, crate::sources::normalize(&trees.crate_root(spec.source_tree, spec.crate_root)?)));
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

/// What this pass covers, in the one term the pass acts on: every tree root it read a crate root off, kept for the seams
/// that are read at the same roots, and the spec the crate it was handed belongs to, or nothing for a crate no spec of
/// this pass declares. A spec lands every seam it declares, whether or not a rule of that spec names it, so which of its
/// seam sets lands stands in the spec rather than beside the answer.
pub struct Covered {
    pub trees: Trees,
    pub coverage: Option<&'static CrateSpec>,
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
        (1, 0) => Some(matches[0]),
        (0, 0) => None,
        (0, _) => {
            let trees: Vec<String> = inside
                .iter()
                .map(|spec| format!("{} in tree `{}`", spec.crate_root, spec.source_tree))
                .collect();
            eprintln!(
                "[lvpa-wrapper] FATAL: {crate_src} sits inside tree(s) {trees:?} this pass declares and no crate \
                 declaration names it. A crate the declaration does not name would be built without the seam it owes, \
                 so the pass stops here."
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
