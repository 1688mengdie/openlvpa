use std::path::{Path, PathBuf};
use std::process::exit;

pub mod ai_adapters;
pub mod holds;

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
    /// The crate this spec acts on, stated from the tree root, and the tree that crate is read below.
    pub crate_root: &'static str,
    pub source_tree: &'static str,
    /// The one directory of this repository a site's body is read from, stated from the repository root.
    pub seed_root: &'static str,
    pub hosted: &'static [HostedSeam],
    pub seams: &'static [Seam],
    /// The units of the crate the seed states a body for, each named by the form it is written in and the name it carries.
    pub holds: &'static [holds::Site<'static>],
}

impl CrateSpec {
    /// The directory the seed states the sites of this crate below: the path a site names is read under it, and every
    /// site of this pass reads one base.
    pub fn seed(&self) -> PathBuf {
        crate::sources::repository_root().join(self.seed_root)
    }
}

/// The crate a seam is: the place it stands at below the repository root, the package its card states, the name its body
/// carries once it lands in the crate this pass acts on, and the source its body is read from at that place.
pub struct OwnedCrate {
    pub path: &'static str,
    pub package: &'static str,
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
    pub owned: OwnedCrate,
    pub edges: &'static [SeamDependency],
}

pub struct SeamDependency {
    pub package: &'static str,
    pub version: Option<&'static str>,
    pub declared: &'static str,
    pub features: &'static [String],
    pub tree: &'static str,
    pub path: &'static str,
}

impl SeamDependency {
    /// An edge a seam's own card already states: the card at `path` is the one declaration of the version and the features, so
    /// the seam names the package and the place and reads neither a second time.
    pub const fn member(package: &'static str) -> Self {
        Self {
            package,
            version: None,
            declared: "",
            features: &[],
            tree: "",
            path: "",
        }
    }

    /// An edge the crate of a tree reads: it lands in the card at `path` below the root of `tree`, and the card states the
    /// name the crate is read by.
    pub const fn read_by_tree(package: &'static str, tree: &'static str, path: &'static str, declared: &'static str) -> Self {
        Self {
            package,
            version: None,
            declared,
            features: &[],
            tree,
            path,
        }
    }

    pub fn origin(&self, relative: &str) -> String {
        match self.version {
            Some(version) => format!("version = \"{version}\", path = \"{relative}\""),
            None => format!("path = \"{relative}\""),
        }
    }

    pub fn line(&self, key: &str, relative: &str) -> String {
        let origin = self.origin(relative);
        let mut spec = format!("{{ package = \"{}\", {origin}", self.package);
        if !self.features.is_empty() {
            let features: Vec<String> = self.features.iter().map(|feature| format!("\"{feature}\"")).collect();
            spec.push_str(&format!(", features = [{}]", features.join(", ")));
        }
        spec.push('}');
        format!("{key} = {spec}")
    }

    /// The key the edge stands under in the card the tree holds it at: the name the card joins, which is the crate name the
    /// code the card serves spells.
    pub fn declared_name(&self) -> String {
        match self.declared.is_empty() {
            false => self.declared.to_string(),
            true => self.package.replace('-', "_"),
        }
    }

    /// The one statement of the card an edge lands in: the card of the crate of a tree, at `path` below the root of `tree`.
    pub fn card(&self, trees: &Trees) -> Result<PathBuf, Unresolved> {
        Ok(trees
            .root(self.tree)
            .ok_or(Unresolved::NoTree(self.tree))?
            .join(self.path)
            .join(crate::sources::HOST_MANIFEST))
    }
}

pub use crate::sources::{Trees, Unresolved};

/// A seam whose body lands in a crate of a tree stands beside that crate, so the crate's own card states the edge onto
/// this repository's crate: the seam is read down from the tree, and the tree's crate reads this repository's crate.
pub struct HostedSeam {
    pub seam: &'static Seam,
    pub tree: &'static str,
    pub path: &'static str,
}

impl HostedSeam {
    pub const fn of(seam: &'static Seam, tree: &'static str, path: &'static str) -> Self {
        Self { seam, tree, path }
    }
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

/// Every unit every spec holds, stated once: a unit this pass writes is written once for the whole pass, so a second spec
/// naming the same file and the same unit stops the pass rather than closing over the body the first one laid.
pub fn held_units() -> Vec<(&'static CrateSpec, &'static holds::Site<'static>)> {
    let mut held: Vec<(&'static CrateSpec, &'static holds::Site<'static>)> = Vec::new();
    let mut seen: Vec<(String, String, String)> = Vec::new();
    for spec in registered() {
        for site in spec.holds {
            let key = (spec.source_tree.to_string(), site.file.to_string(), site.name.to_string());
            if seen.contains(&key) {
                eprintln!(
                    "[lvpa-wrapper] FATAL: {} states `{}` `{}` of the tree `{}` twice, and a unit this pass holds stands \
                     there once. The pass stops here.",
                    spec.seed_root, site.form, site.name, spec.source_tree
                );
                exit(93);
            }
            seen.push(key);
            held.push((spec, site));
        }
    }
    held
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
/// this pass declares.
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
