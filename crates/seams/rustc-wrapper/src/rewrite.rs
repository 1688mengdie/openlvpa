use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::exit;

use crate::edges::{Stated, Version};
use crate::rules::{self, Rule};
use crate::sources;

pub struct Restored {
    pub path: PathBuf,
    pub original: Option<Vec<u8>>,
}

#[derive(Default)]
pub struct Footprint {
    pub files: Vec<Restored>,
    pub dirs: Vec<PathBuf>,
}

impl Footprint {
    fn absorb(&mut self, other: Footprint) {
        for entry in other.files {
            if self.files.iter().any(|saved| saved.path == entry.path) {
                continue;
            }
            self.files.push(entry);
        }
        self.dirs.extend(other.dirs);
    }

    fn restore(&mut self) {
        for entry in self.files.drain(..).rev() {
            match entry.original {
                Some(bytes) => {
                    let _ = fs::write(&entry.path, bytes);
                }
                None => {
                    let _ = fs::remove_file(&entry.path);
                }
            }
        }
        for dir in self.dirs.drain(..).rev() {
            let _ = fs::remove_dir(&dir);
        }
    }
}

pub struct Report {
    pub rewrote: Vec<String>,
    pub footprint: Footprint,
}

/// One pass of this wrapper over one compiler invocation: every rule the covered crate owes lands, or not one byte of the
/// tree is left written. The footprint of a pass that stops is the whole of what it wrote, carried out with it.
pub fn apply(args: &mut Vec<String>) -> Report {
    let Some(crate_src) = crate_of(args) else {
        return Report {
            rewrote: Vec::new(),
            footprint: Footprint::default(),
        };
    };
    let mut report = Report {
        rewrote: Vec::new(),
        footprint: Footprint::default(),
    };
    let rules::Covered { trees, coverage } = rules::cover(&sources::normalize(&crate_src));
    let Some(spec) = coverage else {
        return report;
    };

    let mut missing: Vec<(&str, String)> = Vec::new();
    for seam in spec.seams {
        let source = seam.owned.source();
        if !source.is_file() {
            missing.push((seam.owned.landed, format!("{} is not a readable file", source.display())));
        }
    }
    for rule in spec.rules {
        let file = spec.file_of(rule);
        if !file.is_file() {
            missing.push((rule.id, format!("{} states no file of the crate", rule.file)));
        }
    }
    if !missing.is_empty() {
        for (module, reason) in &missing {
            eprintln!(
                "[lvpa-wrapper] FATAL: covered crate {} cannot carry seam {module}: {reason}",
                spec.package
            );
        }
        stop(&mut report, 93);
    }

    let mut landed = Landed::default();
    if let Err(error) = land(&crate_src, spec, &trees, &mut landed) {
        eprintln!(
            "[lvpa-wrapper] FATAL: could not land the seams of {}: {error}",
            crate_src.display()
        );
        report.footprint.absorb(landed.footprint);
        stop(&mut report, 93);
    }
    report.rewrote.extend(landed.rules.iter().map(|id| qualified_id(spec, id)));
    report.footprint.absorb(landed.footprint);
    LIVE_LOCKS.with(|cell| cell.borrow_mut().push(landed.lock));
    report
}

fn qualified_id(spec: &'static rules::CrateSpec, id: &str) -> String {
    match spec.rules.iter().find(|rule| rule.id == id) {
        Some(rule) => rule.reported_id(spec.source_tree),
        None => format!("{}.{}", spec.source_tree, id),
    }
}

#[derive(Default)]
struct Landed {
    rules: Vec<String>,
    footprint: Footprint,
    lock: Option<InjectionLock>,
}

/// Every seam of the covered crate reaches the card that reads it, and every rule of it lands past the unit it names.
fn land(
    crate_src: &Path,
    spec: &'static rules::CrateSpec,
    trees: &rules::Trees,
    landed: &mut Landed,
) -> std::io::Result<()> {
    landed.lock = Some(take_injection_lock(crate_src)?);
    let host_manifest = crate_src
        .ancestors()
        .find(|dir| dir.join(sources::HOST_MANIFEST).is_file())
        .map(|dir| dir.join(sources::HOST_MANIFEST))
        .ok_or_else(|| {
            std::io::Error::new(
                std::io::ErrorKind::NotFound,
                format!("no manifest stands above {}, so no edge onto it can be stated", crate_src.display()),
            )
        })?;

    let mut cards: BTreeMap<PathBuf, Vec<&'static rules::SeamDependency>> = BTreeMap::new();
    for seam in spec.seams {
        for dependency in seam.edges {
            if matches!(
                dependency.landing,
                rules::Landing::MemberManifest {
                    read_by: rules::ReadBy::Crate,
                    ..
                }
            ) {
                let card = dependency.card(&host_manifest, trees).map_err(unresolved(crate_src, dependency))?;
                cards.entry(card).or_default().push(dependency);
            }
        }
    }
    for (card, dependencies) in cards {
        let mut text = normalize(&fs::read_to_string(&card)?);
        for dependency in dependencies {
            text = state_the_edge(&text, dependency, &card);
        }
        hold_the_sub_dependencies(&mut text, &card);
        write_in_place(&card, text.into_bytes(), &mut landed.footprint)?;
    }
    for hosted in spec.hosted {
        let (card, name) = hosted.edge();
        let card = PathBuf::from(card);
        let mut text = normalize(&fs::read_to_string(&card)?);
        let stated = crate::edges::rows_naming(&text, name);
        match stated.len() {
            0 => {}
            1 => continue,
            count => {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    format!("`{name}` is stated {count} times across the sections of {}", card.display()),
                ));
            }
        }
        let row = format!(
            "{} = {{ package = {:?}, path = {:?} }}\n",
            dependency_key(name),
            name,
            relative_manifest_path(&hosted_crate(spec, hosted), &card)
        );
        text = insert_row(&text, &row, "dependencies");
        write_in_place(&card, text.into_bytes(), &mut landed.footprint)?;
    }

    let mut rules_by_file: BTreeMap<PathBuf, Vec<&'static Rule>> = BTreeMap::new();
    for rule in spec.rules {
        rules_by_file.entry(spec.file_of(rule)).or_default().push(rule);
    }
    for (file, rules) in rules_by_file {
        let source = normalize(&fs::read_to_string(&file)?);
        let mut current = source.clone();
        for rule in rules {
            let next = rules::passage::rewrite(&current, rule).ok_or_else(|| {
                std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    format!(
                        "rule {} names `{}` as a {} of {}, and it stands there as no such unit this pass reads twice or none",
                        rule.id,
                        rule.name,
                        rule.kind.stated(),
                        rule.file
                    ),
                )
            })?;
            current = next;
            landed.rules.push(rule.id.to_string());
        }
        if current != source {
            write_in_place(&file, current.into_bytes(), &mut landed.footprint)?;
        }
    }
    Ok(())
}

fn host_crate(spec: &'static rules::CrateSpec) -> PathBuf {
    sources::repository_root().join(spec.crate_root)
}

fn hosted_crate(spec: &'static rules::CrateSpec, hosted: &rules::HostedSeam) -> PathBuf {
    host_crate(spec).join(hosted.path.trim_matches('/')).join(hosted.seam.owned.landed)
}

fn unresolved(
    crate_src: &Path,
    dependency: &'static rules::SeamDependency,
) -> impl Fn(rules::Unresolved) -> std::io::Error + 'static {
    let crate_src = crate_src.to_path_buf();
    move |error| {
        std::io::Error::new(
            std::io::ErrorKind::NotFound,
            format!(
                "`{}` lands in a card this pass resolved to no root ({error}), and {} is the crate it reads",
                dependency.package,
                crate_src.display()
            ),
        )
    }
}

fn dependency_key(name: &str) -> String {
    name.replace('-', "_")
}

fn insert_row(text: &str, row: &str, section: &str) -> String {
    match section_end(text, section) {
        Some(at) => {
            let mut landed = text.to_string();
            landed.insert_str(at, row);
            landed
        }
        None => {
            let mut landed = text.to_string();
            if !landed.ends_with('\n') {
                landed.push('\n');
            }
            landed.push_str(&format!("[{section}]\n{row}"));
            landed
        }
    }
}

/// The edge the seam crate is read by, stated once in the card of the tree's crate: a row the card already carries under
/// the key is left as the card states it, so this repository adds no second statement of one edge.
fn state_the_edge(text: &str, dependency: &rules::SeamDependency, manifest: &Path) -> String {
    let key = dependency.declared_name();
    if crate::edges::rows_naming(text, &key).is_empty() {
        let line = manifest_edge_line(dependency, manifest, text);
        return insert_row(text, &line, "dependencies");
    }
    settle_the_edge(text, dependency, manifest)
}

fn settle_the_edge(text: &str, dependency: &rules::SeamDependency, manifest: &Path) -> String {
    let key = dependency.declared_name();
    let line = manifest_edge_line(dependency, manifest, text);
    let mut standing = false;
    let mut out = String::with_capacity(text.len() + line.len() + 1);
    for held in text.split_inclusive('\n') {
        let trimmed = held.trim();
        let at_key = !trimmed.starts_with(['#', '['])
            && crate::edges::key_of(held).is_some_and(|one| crate::edges::same_crate(&one, &key));
        if !at_key {
            out.push_str(held);
            continue;
        }
        if standing {
            continue;
        }
        standing = true;
        out.push_str(line.trim_end());
        out.push('\n');
    }
    out
}

fn manifest_edge_line(dependency: &rules::SeamDependency, manifest: &Path, card: &str) -> String {
    let key = dependency.declared_name();
    let workspace = card
        .lines()
        .map(str::trim)
        .filter_map(|line| crate::edges::key_of(line))
        .any(|held| crate::edges::same_crate(&held, &key) || crate::edges::same_crate(&held, &dependency.package));
    let line = dependency.line(&inline_origin(dependency, manifest, workspace));
    match line.ends_with('\n') {
        true => line,
        false => format!("{line}\n"),
    }
}

type EdgeRows = BTreeMap<String, (String, Vec<(String, String)>)>;

fn edge_statements(text: &str) -> Vec<(String, String, EdgeRows)> {
    let mut rows: EdgeRows = BTreeMap::new();
    let mut section = String::new();
    let mut out: Vec<(String, String, EdgeRows)> = Vec::new();
    let mut at = 0usize;
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    while at < lines.len() {
        let mut whole = String::from(lines[at]);
        at += 1;
        while crate::edges::inline_holds(&whole) && at < lines.len() {
            whole.push_str(lines[at]);
            at += 1;
        }
        edge_statement(&whole, &mut rows, &mut section);
        let ending = match whole.ends_with('\n') {
            true => "\n",
            false => "",
        };
        out.push((whole, ending.to_string(), rows.clone()));
    }
    out
}

fn edge_statement(whole: &str, rows: &mut EdgeRows, section: &mut String) {
    let trimmed = whole.trim_start_matches('\u{feff}').trim();
    if trimmed.starts_with('[') {
        *section = trimmed.trim_matches(|one| one == '[' || one == ']').trim().to_string();
        return;
    }
    let Some(key) = crate::edges::key_of(whole) else {
        return;
    };
    rows.insert(key, (section.clone(), crate::edges::fields_beside(whole)));
}

fn read_held(card: &str) -> EdgeRows {
    edge_statements(card).pop().map(|(_, _, rows)| rows).unwrap_or_default()
}

fn states_the_origin(fields: &[(String, String)]) -> bool {
    fields
        .iter()
        .any(|(name, _)| matches!(name.as_str(), "path" | "git" | "workspace"))
}

fn held_version(fields: &[(String, String)]) -> Stated<Version> {
    Stated::from(
        fields
            .iter()
            .find(|(name, _)| name == "version")
            .map(|(_, value)| value.trim_matches(|one| one == '"' || one == '\'').to_string())
            .as_deref(),
    )
}

fn is_sub_dependency(section: &str) -> bool {
    match section.rsplit_once('.') {
        Some((head, kind)) => head != "workspace" && !head.contains('.') && matches!(kind, "dependencies" | "build-dependencies"),
        None => false,
    }
}

fn hold_the_sub_dependencies(text: &mut String, card: &Path) {
    let Some(parent) = card.parent().and_then(Path::parent) else {
        return;
    };
    let parent = parent.join(sources::HOST_MANIFEST);
    let Ok(above) = fs::read_to_string(&parent) else {
        return;
    };
    narrow_the_sub_dependencies(text, &read_held(&above));
}

fn narrow_the_sub_dependencies(text: &mut String, above: &EdgeRows) {
    let mut out = String::with_capacity(text.len());
    for (whole, ending, rows) in edge_statements(text) {
        let narrowed = crate::edges::key_of(&whole).and_then(|key| {
            let (section, fields) = rows.get(&key)?;
            let (_, stated) = above.get(&key)?;
            if !is_sub_dependency(section) || !states_the_origin(fields) {
                return None;
            }
            match held_version(stated) {
                Stated::None => None,
                Stated::Given(version) => Some(format!("{} = \"{}\"", key, version.as_str())),
            }
        });
        match narrowed {
            Some(line) => {
                out.push_str(&line);
                out.push_str(&ending);
            }
            None => out.push_str(&whole),
        }
    }
    *text = out;
}

fn section_end(text: &str, section: &str) -> Option<usize> {
    let header = format!("[{section}]");
    let mut at = 0usize;
    let mut found = false;
    let mut last = 0usize;
    for line in text.split_inclusive('\n') {
        let body = line.trim();
        if body.starts_with('[') {
            if found {
                return Some(last);
            }
            found = body == header;
            at += line.len();
            continue;
        }
        at += line.len();
        if found && !body.is_empty() {
            last = at;
        }
    }
    found.then_some(last)
}

fn write_in_place(path: &Path, bytes: Vec<u8>, footprint: &mut Footprint) -> std::io::Result<()> {
    save_before_write(path, footprint)?;
    let mut file = fs::File::create(path)?;
    std::io::Write::write_all(&mut file, &bytes)?;
    std::io::Write::flush(&mut file)?;
    drop(file);
    let held = fs::read(path).unwrap_or_default();
    if held != bytes {
        return Err(std::io::Error::new(
            std::io::ErrorKind::Other,
            format!(
                "{} holds {} bytes right after {} were written, so the tree under it is not the file this pass wrote",
                path.display(),
                held.len(),
                bytes.len()
            ),
        ));
    }
    Ok(())
}

fn save_before_write(path: &Path, footprint: &mut Footprint) -> std::io::Result<()> {
    if footprint.files.iter().any(|saved| saved.path == path) {
        return Ok(());
    }
    if let Some(dir) = path.parent() {
        create_dir_recording(dir, footprint)?;
    }
    match fs::read(path) {
        Ok(original) => footprint.files.push(Restored {
            path: path.to_path_buf(),
            original: Some(original),
        }),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            footprint.files.push(Restored {
                path: path.to_path_buf(),
                original: None,
            });
        }
        Err(error) => return Err(error),
    }
    Ok(())
}

fn create_dir_recording(dir: &Path, footprint: &mut Footprint) -> std::io::Result<()> {
    let mut walked: Vec<&Path> = Vec::new();
    let mut cursor = Some(dir);
    while let Some(path) = cursor {
        if footprint.dirs.iter().any(|held| held == path) {
            break;
        }
        walked.push(path);
        cursor = path.parent();
    }
    for path in walked.iter().rev() {
        if !path.is_dir() {
            fs::create_dir(path)?;
        }
        if path.starts_with(dir) && !footprint.dirs.iter().any(|held| held == path) {
            footprint.dirs.push((*path).to_path_buf());
        }
    }
    Ok(())
}

/// The crate a compiler invocation was handed: the last source it names, and the directory that source stands in.
fn crate_of(args: &[String]) -> Option<PathBuf> {
    let root = args.iter().rev().find(|arg| arg.ends_with(".rs") && !arg.starts_with('-'))?;
    let source = PathBuf::from(root);
    let source = fs::canonicalize(&source).unwrap_or(source);
    source.parent().map(Path::to_path_buf)
}

fn relative_manifest_path(crate_dir: &Path, manifest: &Path) -> String {
    let Some(manifest_dir) = manifest.parent() else {
        return crate_dir.display().to_string().replace('\\', "/");
    };
    let crate_dir = if crate_dir.is_absolute() {
        crate_dir.to_path_buf()
    } else {
        manifest_dir.join(crate_dir)
    };
    let crate_dir = crate_dir.as_path();
    let mut common = manifest_dir.components().count();
    while common > 0 {
        let prefix: PathBuf = manifest_dir.components().take(common).collect();
        if crate_dir.starts_with(&prefix) {
            break;
        }
        common -= 1;
    }
    let mut out = String::new();
    for _ in common..manifest_dir.components().count() {
        out.push_str("../");
    }
    let tail: PathBuf = crate_dir.components().skip(common).collect();
    out.push_str(&tail.display().to_string().replace('\\', "/"));
    if out.is_empty() {
        out.push('.');
    }
    out
}

fn inline_origin(dependency: &rules::SeamDependency, manifest: &Path, workspace: bool) -> String {
    if workspace {
        return dependency.path.to_string();
    }
    let root = sources::repository_root();
    relative_manifest_path(&root.join(dependency.path), manifest)
}

fn normalize(text: &str) -> String {
    text.replace("\r\n", "\n")
}

pub fn restore(report: &Report) {
    for entry in &report.footprint.files {
        match &entry.original {
            Some(bytes) => {
                let _ = fs::write(&entry.path, bytes);
            }
            None => {
                let _ = fs::remove_file(&entry.path);
            }
        }
    }
    for dir in report.footprint.dirs.iter().rev() {
        let _ = fs::remove_dir(dir);
    }
    release_injection_locks();
}

fn release_injection_locks() {
    let mut held: Vec<InjectionLock> = LIVE_LOCKS.with(|cell| std::mem::take(&mut *cell.borrow_mut()));
    for lock in held.iter_mut() {
        lock.release();
    }
}

fn stop(report: &mut Report, code: i32) -> ! {
    restore(report);
    exit(code);
}

fn take_injection_lock(crate_src: &Path) -> std::io::Result<InjectionLock> {
    let path = injection_lock_path(crate_src);
    let file = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(&path)?;
    file.lock()?;
    Ok(InjectionLock {
        path: Some(path),
        file: Some(file),
    })
}

fn injection_lock_path(crate_src: &Path) -> PathBuf {
    let key = crate_key(crate_src);
    let name = format!("{SEAM_INJECTION_LOCK}{key}{SEAM_RUN_LOCK_SUFFIX}");
    std::env::temp_dir().join(name)
}

fn crate_key(crate_src: &Path) -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut hasher = DefaultHasher::new();
    crate_src.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

struct InjectionLock {
    path: Option<PathBuf>,
    file: Option<fs::File>,
}

impl InjectionLock {
    fn release(&mut self) {
        if let Some(file) = self.file.take() {
            let _ = file.unlock();
        }
        if let Some(path) = self.path.take() {
            let _ = fs::remove_file(path);
        }
    }
}

impl Drop for InjectionLock {
    fn drop(&mut self) {
        self.release();
    }
}

thread_local! {
    static LIVE_LOCKS: std::cell::RefCell<Vec<InjectionLock>> = const { std::cell::RefCell::new(Vec::new()) };
}

const SEAM_RUN_LOCK_SUFFIX: &str = ".lock";

const SEAM_INJECTION_LOCK: &str = ".lvpa-seam-injection.lock";
