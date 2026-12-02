use std::path::Path;
use std::process::exit;

use syn::spanned::Spanned;

pub mod codebuddy;
pub mod composition;
pub mod completion;
pub mod landing;
pub mod passage;
pub mod rename;

pub mod computer_use;
pub mod desktop;
pub mod openalgo;
pub mod qoder;
pub mod relay_service;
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

specs!(codebuddy, computer_use, desktop, openalgo, qoder, webdriver);

pub const DECLARATION: &str = "scripts/absorbed-sources.json";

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
    pub carries: &'static [Carry],
}

pub struct SeamHost(&'static str);

pub struct SeamBody(&'static str);

impl SeamHost {
    pub const fn checked(path: &'static str) -> Self {
        assert!(
            is_workspace_relative_crate(path),
            "a seam host must be a workspace-root-relative crate directory"
        );
        Self(path)
    }

    pub const fn as_str_checked(&self) -> &'static str {
        self.0
    }
}

impl SeamBody {
    pub const fn checked(path: &'static str) -> Self {
        assert!(
            is_workspace_relative_crate(path),
            "a seam body must be a workspace-root-relative crate directory"
        );
        Self(path)
    }

    pub const fn as_str_checked(&self) -> &'static str {
        self.0
    }
}

const fn is_workspace_relative_crate(path: &str) -> bool {
    let bytes = path.as_bytes();
    if bytes.is_empty() || bytes[0] == b'/' || bytes[0] == b'\\' || (bytes.len() >= 2 && bytes[1] == b':') {
        return false;
    }
    let mut index = 0;
    while index + 1 < bytes.len() {
        if bytes[index] == b'.' && bytes[index + 1] == b'.' {
            return false;
        }
        index += 1;
    }
    true
}

fn workspace_root_path() -> Option<std::path::PathBuf> {
    crate::sources::workspace_root()
}

pub fn rows_file_of(seam: &str) -> Option<std::path::PathBuf> {
    let seam_body = registered()
        .iter()
        .flat_map(|spec| spec.seams.iter())
        .find(|body| body.module == seam)
        .map(|body| body.host.as_str_checked().to_string())?;
    let at = workspace_root_path()?.join(seam_body);
    Some(at.with_file_name("lvpa_rows_of_the_program.rs"))
}

pub fn hold_the_rows(seam: &str, rows: &str) {
    let Some(at) = rows_file_of(seam) else {
        return;
    };
    let held = std::fs::read_to_string(&at).unwrap_or_default();
    if held.trim() == rows.trim() {
        return;
    }
    if let Some(parent) = at.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = std::fs::write(&at, rows.trim_end() .to_string() + "\n");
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
            Landing::SeamModule | Landing::HostManifest => self.alias(),
        }
    }

    pub fn alias(&self) -> Option<String> {
        match self.declared.is_empty() {
            true => self
                .package
                .strip_prefix("lvpa-")
                .map(|_| self.name.replace('-', "_")),
            false => Some(self.name.replace('-', "_")),
        }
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

pub struct Carry {
    pub id: &'static str,
    pub file: &'static str,
    pub from: &'static str,
    pub to: &'static str,
}

pub struct Rule {
    pub id: &'static str,
    pub file: &'static str,
    pub hold_back_in: Option<&'static str>,
    pub locate: Locate,
}

pub struct Carries {
    pub statements: &'static [Carry],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RuleUnit {
    Any,
    Library,
    NonLibrary,
    TestTarget,
    UnitTest,
}

impl std::fmt::Display for RuleUnit {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}

impl RuleUnit {
    pub fn runs_in(self, present: RuleUnit) -> bool {
        match self {
            RuleUnit::Any => matches!(
                present,
                RuleUnit::Library | RuleUnit::NonLibrary | RuleUnit::UnitTest
            ),
            RuleUnit::Library => present == RuleUnit::Library,
            RuleUnit::NonLibrary => present == RuleUnit::NonLibrary,
            RuleUnit::TestTarget => present == RuleUnit::TestTarget,
            RuleUnit::UnitTest => present == RuleUnit::UnitTest,
        }
    }
}

impl Rule {
    pub fn reported_id(&self, source_tree: &str) -> String {
        format!("{source_tree}.{}", self.id)
    }
}

pub enum Locate {
    Composition(composition::Composition),
    Completion(completion::Completion),
    Rename(rename::Rename),
    Surround(rename::Surround),
    Verified(passage::Narrowing),
}

impl Locate {
    pub fn anchor(&self) -> &str {
        match self {
            Locate::Composition(_) => "its envelope",
            Locate::Completion(completion) => completion.exports,
            Locate::Rename(rename) => rename.from,
            Locate::Surround(surround) => surround.from,
            Locate::Verified(carried) => carried.from,
        }
    }
}

pub enum Landed {
    Rewritten(String),
    NotApplicable,
    AnchorMissing,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct TextRange {
    start: proc_macro2::LineColumn,
    end: proc_macro2::LineColumn,
}

impl TextRange {
    pub fn line(self) -> usize {
        self.start.line
    }

    pub fn of_call(call: &syn::ExprMethodCall) -> Result<Self, String> {
        let mut innermost = call;
        let mut cursor = call.receiver.as_ref();
        while let syn::Expr::MethodCall(nested) = cursor {
            if nested.method != call.method {
                break;
            }
            innermost = nested;
            cursor = nested.receiver.as_ref();
        }
        Self::between(innermost.receiver.span().start(), call.span().end())
    }

    pub fn between(start: proc_macro2::LineColumn, end: proc_macro2::LineColumn) -> Result<Self, String> {
        match (start.line, end.line) {
            (0, _) | (_, 0) => Err("a seam site carried no position to rewrite".to_string()),
            _ if (end.line, end.column) < (start.line, start.column) => {
                Err("a seam site ended before it began".to_string())
            }
            _ => Ok(Self { start, end }),
        }
    }

    pub fn at(at: proc_macro2::LineColumn, text: &str) -> Option<usize> {
        at_text(at, text)
    }

    pub fn contains(&self, inner: &Self) -> bool {
        (self.start.line, self.start.column) < (inner.start.line, inner.start.column)
            && (inner.end.line, inner.end.column) <= (self.end.line, self.end.column)
    }

    pub fn after(self, cursor: usize) -> bool {
        (self.start.line - 1) * LOWEST_LINE + self.start.column >= cursor && (self.end.line, self.end.column) > (self.start.line, self.start.column)
    }

    pub fn widened(self, width: usize) -> Self {
        Self {
            end: proc_macro2::LineColumn {
                line: self.end.line,
                column: self.end.column + width,
            },
            start: self.start
        }
    }

    pub fn bytes(self, text: &str) -> Option<(usize, usize)> {
        let start = at_text(self.start, text)?;
        let end = at_text(self.end, text)?;
        if start <= end && text.is_char_boundary(start) && text.is_char_boundary(end) {
            Some((start, end))
        } else {
            None
        }
    }

}

pub(crate) fn at_text(position: proc_macro2::LineColumn, text: &str) -> Option<usize> {
    let mut at = 0usize;
    for _ in 1..position.line {
        at += text.get(at..)?.find('\n')? + 1;
    }
    let at = at + position.column;
    if at <= text.len() && text.is_char_boundary(at) {
        Some(at)
    } else {
        None
    }
}

const LOWEST_LINE: usize = 1_048_576;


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
    let root = crate::sources::reading_of(tree, &repository);
    for member in crate::sources::taken_members(&repository, tree) {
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
        let root = crate::sources::reading_of(tree, &repository);
        for name in crate::sources::taken_members(&repository, tree) {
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

pub fn lands_in(spec: &CrateSpec, crate_root: &str) -> bool {
    let Some(root) = crate::sources::workspace_root() else {
        return false;
    };
    let subject = crate::sources::normalize(Path::new(crate_root));
    let cut = subject.trim_end_matches("/src").to_string();
    let Some(parent) = Path::new(crate_root).parent() else {
        return false;
    };
    let Ok(body) = std::fs::read_to_string(parent.join("Cargo.toml")) else {
        return false;
    };
    let _ = root;
    let _ = cut;
    let Some(name) = body
        .lines()
        .find_map(|line| line.trim().strip_prefix("name = "))
    else {
        return false;
    };
    name.trim().trim_matches('"') == spec.package
}

pub fn declaration_state() -> Result<(), String> {
    let specs = registered();
    for spec in &specs {
        for seam in spec.seams {
            if seam.dependencies.is_empty() {
                continue;
            }
            landing::read_identity()?;
        }
    }
    Ok(())
}

pub fn seam_sources() -> Vec<(&'static str, &'static str)> {
    let mut out: Vec<(&'static str, &'static str)> = Vec::new();
    for spec in registered() {
        for seam in spec.seams {
            let pair = (seam.module, seam.host.as_str_checked());
            if !out.contains(&pair) {
                out.push(pair);
            }
        }
    }
    out
}

pub fn covered_crate_packages() -> Vec<&'static str> {
    registered().iter().map(|spec| spec.package).collect()
}

pub fn covered_crate_rules() -> Vec<(&'static str, String, RuleUnit)> {
    let mut out: Vec<(&'static str, String, RuleUnit)> = Vec::new();
    for spec in registered() {
        for rule in spec.rules {
            out.push((
                spec.package,
                rule.reported_id(spec.source_tree),
                rule_unit(rule),
            ));
        }
    }
    out
}

fn rule_unit(rule: &Rule) -> RuleUnit {
    match &rule.locate {
        Locate::Composition(composition) => composition.unit(),
        Locate::Completion(completion) => completion.unit(),
        Locate::Rename(rename) => rename.unit(),
        Locate::Surround(surround) => surround.unit(),
        Locate::Verified(carried) => carried.unit(),
    }
}

pub fn spec_of_crate_root(root: &Path) -> Option<&'static CrateSpec> {
    let root = crate::sources::normalize(root);
    registered()
        .into_iter()
        .find(|spec| declared_root(spec).is_some_and(|declared| declared == root))
}

pub fn unresolved_declarations() -> Vec<(&'static str, String)> {
    let error = match crate::sources::workspace_root() {
        None => {
            eprintln!(
                "[lvpa-wrapper] FATAL: the workspace root could not be resolved, so neither the absorbed-source \
                 declaration nor the seam source it points at can be found, and nothing tells a seam that landed \
                 from one that did not. Nothing is rewritten."
            );
            exit(97);
        }
        Some(_) => match crate::sources::trees() {
            Ok(_) => return Vec::new(),
            Err(error) => error.to_string(),
        },
    };
    let mut out: Vec<(&'static str, String)> = Vec::new();
    for spec in registered() {
        if out.iter().any(|(tree, _)| *tree == spec.source_tree) {
            continue;
        }
        out.push((spec.source_tree, error.clone()));
    }
    out
}

pub fn trees_state() -> Result<(), String> {
    let (repository, trees) = match crate::sources::trees() {
        Ok(read) => read,
        Err(error) => return Err(error.to_string()),
    };
    let absent: Vec<String> = trees
        .iter()
        .filter(|tree| !crate::sources::resolve_root(tree, &repository).is_dir())
        .map(|tree| tree.root.clone())
        .collect();
    if absent.is_empty() {
        return Ok(());
    }
    Err(format!(
        "{} declares source tree(s) this checkout holds no mirror of: {}. The merge step has not run \
         against this checkout, so no rule can anchor anything.",
        DECLARATION,
        absent.join(", ")
    ))
}

fn declared_root(spec: &CrateSpec) -> Option<String> {
    let repository = crate::sources::repository_root();
    let (_, trees) = crate::sources::trees().ok()?;
    let tree = trees.iter().find(|tree| tree.id == spec.source_tree)?;
    let mirrored = crate::sources::reading_of(tree, &repository).join(spec.crate_path);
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
        let root = crate::sources::normalize(&crate::sources::reading_of(tree, &repository));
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
            "[lvpa-wrapper] FATAL: the rule table's declaration `{DECLARATION}` did not resolve, so whether {subject} \
             is a crate this pass covers cannot be told, and every seam would read as one that need not land. \
             Nothing is rewritten against an unresolved table."
        );
        exit(97);
    }
    within_a_tree_as(subject).is_some()
}

pub enum Coverage {
    Claimed(&'static CrateSpec),
    Absorbed,
    Uncovered,
    Orphan(&'static CrateSpec),
    Ruleless(&'static CrateSpec),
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
        1 if inside.is_empty() => match matches[0].rules.is_empty() && matches[0].carries.is_empty() {
            true => Coverage::Ruleless(matches[0]),
            false => Coverage::Claimed(matches[0]),
        },
        0 if inside.is_empty() => {
            if within_a_tree(crate_src) {
                Coverage::Absorbed
            } else {
                Coverage::Uncovered
            }
        }
        1 if matches[0].crate_path.ends_with("/src") => Coverage::Orphan(matches[0]),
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
