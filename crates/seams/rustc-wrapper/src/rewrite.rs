use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::exit;

use crate::rules::{self, Locate, Rule};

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
    pub fn restore(&mut self) {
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

    pub fn forget(&mut self) {
        self.files.clear();
        self.dirs.clear();
    }
}

pub struct Report {
    pub rewrote: Vec<String>,
    pub footprint: Footprint,
}

impl Report {
    pub fn any(&self) -> bool {
        !self.rewrote.is_empty()
    }
}

pub fn stand_down_before_the_graph() {
    let mut stood: Vec<(&'static str, PathBuf, String)> = Vec::new();
    for spec in rules::registered() {
        let mut standing: Vec<&'static rules::SeamDependency> = spec
            .dependencies
            .iter()
            .filter(|dependency| dependency.stands_down)
            .collect();
        for seam in spec.seams {
            standing.extend(seam.dependencies.iter().filter(|dependency| dependency.stands_down));
        }
        let Some(card) = rules::card_of(spec) else {
            continue;
        };
        let Ok(manifest) = fs::read_to_string(&card) else {
            continue;
        };
        for dependency in standing {
            let Some(series) = dependency.version else {
                continue;
            };
            let marker = format!("version = \"{series}\"");
            for row in manifest.lines() {
                let row = row.trim();
                if row.starts_with('#') || row.starts_with('[') {
                    continue;
                }
                let Some((name, rest)) = row.split_once('=') else {
                    continue;
                };
                let name = name.trim();
                if name.is_empty() || name.contains(char::is_whitespace) {
                    continue;
                }
                if !rest.contains(&marker) {
                    continue;
                }
                if stood
                    .iter()
                    .any(|(_, at, taken): &(&'static str, PathBuf, String)| at == &card && taken == name)
                {
                    continue;
                }
                stood.push((dependency.package, card.clone(), name.to_string()));
            }
        }
    }
    for (package, at, key) in stood {
        let Ok(manifest) = fs::read_to_string(&at) else {
            continue;
        };
        let statement = taken_line(&manifest, &package, &key);
        let kept: Vec<&str> = manifest
            .lines()
            .filter(|row| {
                !crate::edges::edge_key_of(row).is_some_and(|held| {
                    crate::edges::same_crate(held, &key)
                        && crate::edges::edge_package_of(row, held, false) == package
                })
            })
            .collect();
        let mut body = kept.join("\n");
        body.push('\n');
        if let Some(line) = statement {
            body.push_str(&format!("{line}\n"));
        }
        fs::write(&at, body).unwrap_or_else(|error| {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} cannot be read down at `{key}`: {error}",
                at.display()
            );
            exit(93);
        });
    }
}
fn taken_line(manifest: &str, package: &str, key: &str) -> Option<String> {
    let landed: Vec<&'static str> = crate::rules::registered()
        .iter()
        .flat_map(|spec| spec.dependencies.iter())
        .filter(|dependency| dependency.package == package && !dependency.stands_down)
        .filter_map(|dependency| dependency.version)
        .collect();
    let own = crate::rules::registered()
        .iter()
        .flat_map(|spec| spec.dependencies.iter())
        .filter(|dependency| dependency.package == package && dependency.stands_down)
        .collect::<Vec<_>>();
    let mut features: Vec<String> = Vec::new();
    let mut carried: Vec<(String, String)> = Vec::new();
    let mut series = "";
    for row in manifest.lines() {
        if crate::edges::edge_key_of(row) != Some(key) || crate::edges::edge_package_of(row, key, false) != package {
            continue;
        }
        if landed.iter().any(|held| row.contains(&format!("version = \"{held}\""))) {
            return None;
        }
        for name in crate::edges::features_of(row) {
            if !features.contains(&name) {
                features.push(name);
            }
        }
        for (name, value) in crate::edges::rest_of(row) {
            if !carried.iter().any(|(held, _)| held == &name) {
                carried.push((name, value));
            }
        }
    }
    for dependency in &own {
        if let Some(held) = dependency.version {
            series = held;
        }
    }
    Some(crate::edges::single_line(key, series, &carried, &features))
}

pub fn apply(args: &mut Vec<String>) -> Report {
    let mut report = Report {
        rewrote: Vec::new(),
        footprint: Footprint::default(),
    };

    if writes_a_covered_crate() {
        for (declaration, detail) in rules::unresolved_declarations() {
            eprintln!(
                "[lvpa-wrapper] FATAL: the rule table's declaration `{declaration}` did not resolve, so \
                 {detail}. Nothing is rewritten against an unresolved table."
            );
            exit(97);
        }

        match rules::trees_state() {
            Ok(()) => {}
            Err(reason) => {
                eprintln!(
                    "[lvpa-wrapper] FATAL: the trees the rule table is written against do not stand as it \
                     declares: {reason}"
                );
                restore_then_exit(&report, 93);
            }
        }

        match rules::declaration_state() {
            Ok(()) => {}
            Err(detail) => {
                eprintln!("[lvpa-wrapper] FATAL: {detail}");
                restore_then_exit(&report, 95);
            }
        }
    }

    let mut roots = Vec::new();
    for arg in args.iter() {
        if !arg.ends_with(".rs") || arg.starts_with('-') {
            continue;
        }
        roots.push(PathBuf::from(arg));
    }
    let Some(root) = roots.pop() else {
        return report;
    };
    let root = match fs::canonicalize(&root) {
        Ok(abs) => strip_unc(abs),
        Err(_) => root,
    };
    let Some(crate_src) = root.parent().map(Path::to_path_buf) else {
        return report;
    };

    let subject = subject_of(&crate_src);
    match rules::cover(&subject) {
        rules::Coverage::Claimed(_) | rules::Coverage::Uncovered | rules::Coverage::Absorbed => {}
        rules::Coverage::Orphan(spec) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {subject} sits inside the tree declared as {}, yet no crate \
                 declaration claims it. A crate the declaration does not name would be built \
                 without the seam it owes, so the pass stops here.",
                spec.source_tree
            );
            exit(93);
        }
        rules::Coverage::Ruleless(spec) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {subject} is claimed by the spec for {}, and that spec \
                 carries no rule and no statement that lands in it. A spec with nothing to land \
                 covers nothing, so the pass stops here.",
                spec.package
            );
            exit(93);
        }
    }
    carry_every_statement(&mut report, crate_src.parent().map(Path::to_path_buf).unwrap_or_else(|| root.clone()).as_path(), &crate_src);
    let spec = match rules::cover(&subject) {
        rules::Coverage::Claimed(spec) => spec,
        rules::Coverage::Uncovered => return report,
        rules::Coverage::Absorbed => return report,
        rules::Coverage::Orphan(_) | rules::Coverage::Ruleless(_) => return report,
    };

    let Some(repository) = workspace_root_path() else {
        eprintln!(
            "[lvpa-wrapper] FATAL: the workspace root could not be resolved, so covered crate {} cannot carry any \
             seam it declares. Nothing is rewritten.",
            spec.crate_path
        );
        exit(97);
    };
    let mut missing_seams: Vec<(&str, String)> = Vec::new();
    for seam in spec.seams {
        let source = repository.join(seam.host.as_str_checked());
        if !source.is_dir() && !source.is_file() {
            let reason = format!("{} is not a readable file", source.display());
            missing_seams.push((seam.module, reason));
        }
    }
    if !missing_seams.is_empty() {
        for (module, reason) in &missing_seams {
            eprintln!(
                "[lvpa-wrapper] FATAL: covered crate {} cannot carry seam {module}: {reason}",
                spec.crate_path
            );
        }
        restore_then_exit(&report, 93);
    }

    let Ok(root) = std::fs::canonicalize(&root) else {
        eprintln!(
            "[lvpa-wrapper] FATAL: the covered crate root {subject} declares {package} but the \
             compiler was handed no file of it, so the seam has nowhere to land",
            package = spec.package
        );
        restore_then_exit(&report, 93);
    };
    let _ = strip_unc(root);

    crate::edges::settle_cards();

    carry_the_declared_statements(&mut report, spec, &crate_src);

    let injected = match inject(&crate_src, spec) {
        Ok(injected) => injected,
        Err(error) => {
            eprintln!(
                "[lvpa-wrapper] FATAL: could not inject the seam for {}: {error}",
                crate_src.display()
            );
            restore_then_exit(&report, 93);
        }
    };
    report
        .rewrote
        .extend(injected.rules.0.iter().map(|id| qualified_id(spec, id)));
    for entry in injected.footprint.files {
        if report
            .footprint
            .files
            .iter()
            .any(|saved| saved.path == entry.path)
        {
            continue;
        }
        report.footprint.files.push(entry);
    }
    report.footprint.dirs.extend(injected.footprint.dirs);
    LIVE_LOCKS.with(|cell| cell.borrow_mut().push(injected.lock));

    report
}

fn qualified_id(spec: &'static rules::CrateSpec, id: &str) -> String {
    match spec.rules.iter().find(|rule| rule.id == id) {
        Some(rule) => rule.reported_id(spec.source_tree),
        None => format!("{}.{}", spec.source_tree, id),
    }
}

fn describe_miss(spec: &'static rules::CrateSpec, id: &str) -> String {
    if let Some(module) = id.strip_prefix("module_decl.") {
        let file = spec
            .seams
            .iter()
            .find(|seam| seam.module == module)
            .map(|seam| seam.host.as_str_checked())
            .unwrap_or("<unregistered>");
        return format!(
            "{}.{id} in {} / {file}",
            spec.source_tree, spec.crate_path
        );
    }
    match spec.rules.iter().find(|rule| rule.id == id) {
        Some(rule) => format!(
            "{} in {} / {}",
            rule.reported_id(spec.source_tree),
            spec.crate_path,
            rule.file
        ),
        None => {
            let file = spec
                .carries
                .iter()
                .find(|carry| carry.id == id)
                .map(|carry| carry.file)
                .unwrap_or("<unregistered>");
            format!(
                "{}.{id} in {} / {file}",
                spec.source_tree, spec.crate_path
            )
        }
    }
}

fn workspace_root_path() -> Option<PathBuf> {
    crate::sources::workspace_root()
}

struct InjectResult {
    rules: (Vec<String>, Vec<String>),
    footprint: Footprint,
    lock: InjectionLock,
}

fn inject(
    crate_src: &Path,
    spec: &'static rules::CrateSpec,
) -> std::io::Result<InjectResult> {
    let injection_lock = take_injection_lock(crate_src)?;
    let seams = spec.seams;
    let mut applied = Vec::new();
    let mut missed = Vec::new();
    let mut footprint = Footprint::default();
    let host_manifest = match crate_src
        .ancestors()
        .find(|dir| dir.join("Cargo.toml").is_file())
        .map(|dir| dir.join("Cargo.toml"))
    {
        Some(manifest) => manifest,
        None => unreachable_landing(
            crate_src,
            None,
            "no manifest stands above the crate, so no edge of its host can be replaced",
        ),
    };

    let mut declared_modules: Vec<(&'static str, &'static [&'static str])> = Vec::new();
    let mut seam_dependencies: Vec<&'static [rules::SeamDependency]> = Vec::new();
    let mut wanted: Vec<&'static str> = spec.rules.iter().filter_map(rule_seam_module).collect();
    let mut cards: BTreeMap<PathBuf, Vec<&'static rules::SeamDependency>> = BTreeMap::new();
    for dependency in spec.dependencies.iter().filter(|dependency| dependency.stands_down) {
        cards.entry(host_manifest.clone()).or_default().push(dependency);
    }
    for dependency in spec
        .dependencies
        .iter()
        .filter(|dependency| matches!(dependency.landing, rules::Landing::SeamModule))
    {
        cards.entry(host_manifest.clone()).or_default().push(dependency);
    }
    let carried: Vec<&'static rules::Seam> = seams
        .iter()
        .filter(|seam| wanted.contains(&seam.module))
        .collect();
    for seam in carried {
        let Some(host) = workspace_root_path().map(|root| root.join(seam.host.as_str_checked()))
        else {
            missed.push(format!("module_decl.{}", seam.module));
            continue;
        };
        let seam_seed = seam.seeds.first().copied().unwrap_or("lib.rs");
        let flat = seam_seed.ends_with(".rs");
        let root_states_it = fs::read_to_string(&crate_src.of_the_crate())
            .map(|text| module_line_in(&normalize(&text), seam.module))
            .unwrap_or(false);
        if flat && root_states_it && crate_src.join(seam_seed).is_file() {
            wanted.retain(|one| *one != seam.module);
            declared_modules.push((seam.module, seam.seeds));
            continue;
        }
        if !flat && crate_src.join(seam.module).join("mod.rs").is_file() {
            let _ = declare_module(&crate_src.of_the_crate(), seam.module, &mut footprint);
            declared_modules.push((seam.module, seam.seeds));
            seam_dependencies.push(seam.dependencies);
            continue;
        }
        match write_seam_module(&host, crate_src, seam, &mut footprint, spec.rules) {
            Ok(Some(declaration)) => {
                declared_modules.push(declaration);
                seam_dependencies.push(seam.dependencies);
            }
            Ok(None) => {
            }
            Err(error) => missed.push(format!("module_decl.{}: {error}", seam.module)),
        }
    }
    for (module, _seeds) in &declared_modules {
        let statement_root = crate_src.of_the_crate();
        if !statement_root.is_file() {
            continue;
        }
        if let Err(error) = declare_module(&statement_root, module, &mut footprint) {
            missed.push(format!("module_decl.{module}: {error}"));
        }
    }

    for dependency in spec
        .dependencies
        .iter()
        .filter(|dependency| matches!(dependency.landing, rules::Landing::SeamModule))
    {
        if dependency.managed.adds_an_edge() {
            let body = host_manifest.clone();
            let seam_card = workspace_root_path()
                .map(|root| root.join(dependency.path).join("Cargo.toml"))
                .filter(|card| card.is_file());
            if Some(body.as_path()) == seam_card.as_deref() {
                continue;
            }
            cards.entry(body).or_default().push(dependency);
        }
    }
    let mut cards: Vec<(PathBuf, Vec<&'static rules::SeamDependency>)> = cards.into_iter().collect();
    for (_, dependencies) in &mut cards {
        dependencies.sort_by(|one, other| one.package.cmp(other.package));
        dependencies.dedup_by(|one, other| one.package == other.package);
    }
    for (card, dependencies) in cards {
        let mut text = normalize(&fs::read_to_string(&card)?);
        for dependency in dependencies {
            text = match state_the_edge(&text, dependency, &card, crate_src) {
                Ok(text) => text,
                Err(error) => unreachable_landing(
                    crate_src,
                    None,
                    &format!("dependency.{}.{}: {error}", dependency.package, card.display()),
                ),
            };
        }
        write_in_place(&card, text.into_bytes(), &mut footprint)?;
    }
    let mut extern_crates: Vec<String> = Vec::new();
    let mut named: Vec<String> = Vec::new();
    for dependency in seam_dependencies.iter().copied().flatten() {
        if let Some(name) = dependency.extern_crate() {
            let bound = dependency.declared_name().replace('-', "_");
            if !extern_crates.contains(&bound) {
                extern_crates.push(bound.clone());
            }
            if !named.contains(&name) {
                named.push(name);
            }
        }
    }
    let names = if named.is_empty() { String::new() } else { format!("use {};\n", named.join(", ")) };
    for path in seam_module_paths(crate_src, &declared_modules) {
        let mut module_text = normalize(&fs::read_to_string(&path)?);
        if !extern_crates.is_empty() {
            module_text = module_text
                .lines()
                .filter(|line| {
                    !extern_crates.iter().any(|name| line.trim() == format!("extern crate {name};"))
                })
                .map(|line| format!("{line}\n"))
                .collect();
        }
        for source in seam_dependencies.iter().copied().flatten() {
            let declared = source.declared_name();
            if source.name != declared {
                module_text = module_text.replace(
                    &format!("use {}::", source.name.replace('-', "_")),
                    &format!("use {declared}::"),
                );
            }
        }
        let mut landed = declare_extern_crates(&module_text, &extern_crates);
        landed = drop_legacy_bindings(&landed, &extern_crates);
        if !names.is_empty() {
            landed = place_names(&landed, &names);
        }
        write_in_place(&path, landed.into_bytes(), &mut footprint)?;
    }
    let mut rules_by_file: BTreeMap<PathBuf, Vec<&'static Rule>> = BTreeMap::new();
    for rule in spec.rules {
        let file = crate_src.join(rule.file);
        if !file.is_file() {
            missed.push(rule.id.to_string());
            continue;
        }
        rules_by_file.entry(file).or_default().push(rule);
    }
    for (file, rules) in rules_by_file {
        let mut current = normalize(&fs::read_to_string(&file)?);
        let mut answered: Vec<(&str, bool)> = Vec::new();
        for rule in rules {
            let place = rule.locate.anchor();
            if let Some((_, landed)) = answered.iter().find(|(anchor, _)| *anchor == place) {
                match landed {
                    true => applied.push(rule.id.to_string()),
                    false => missed.push(rule.id.to_string()),
                }
                continue;
            }
            let landed = apply_rule(&file, rule, Some(&current))?;
            answered.push((place, landed.applied));
            match landed.applied {
                true => {
                    current = landed.text;
                    applied.push(rule.id.to_string());
                }
                false => missed.push(rule.id.to_string()),
            }
        }
        write_in_place(&file, current.into_bytes(), &mut footprint)?;
    }
    Ok(InjectResult {
        rules: (applied, missed),
        footprint,
        lock: injection_lock,
    })
}

fn unreachable_landing(crate_src: &Path, rule: Option<&Rule>, why: &str) -> ! {
    match rule {
        Some(rule) => eprintln!(
            "[lvpa-wrapper] FATAL: rule {} found no landing in {}: {why}. A rule written for a crate \
             this pass covers must land, so the pass stops here.",
            rule.id,
            crate_src.display()
        ),
        None => eprintln!(
            "[lvpa-wrapper] FATAL: {why}. A seam written for a crate this pass covers either \
             replaces the edge it is declared against or stops the pass, and it stops here in {}.",
            crate_src.display()
        ),
    }
    exit(93);
}

pub fn replace_an_edge(
    manifest: &Path,
    dependency: &rules::SeamDependency,
    footprint: &mut Footprint,
) -> Result<(), String> {    let text = normalize(
        &fs::read_to_string(manifest)
            .map_err(|error| format!("{} is not readable: {error}", manifest.display()))?,
    );
    let target = normalized_package(dependency.package);
    let ours = dependency.path.trim_start_matches("crates/");
    let named = ours.rsplit('/').next().unwrap_or(ours);
    let reached = |line: &str| {
        let Some((_, value)) = line.split_once('=') else {
            return false;
        };
        if !value.contains("path") {
            return edge_package(line).is_some_and(|held| normalized_package(&held) == target);
        }
        value
            .split('"')
            .nth(1)
            .is_some_and(|held| held.trim_end_matches('/').rsplit('/').next() == Some(named))
    };
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let mut standing: Option<usize> = None;
    let mut replaced: Vec<String> = Vec::new();
    for (index, line) in lines.iter().enumerate() {
        if !reached(line) {
            replaced.push(line.to_string());
            continue;
        }
        if standing.is_some() {
            continue;
        }
        standing = Some(index);
        let Some(cut) = line.find('=') else {
            replaced.push(line.to_string());
            continue;
        };
        let alias = line[..cut].trim_end();
        let ending = if line.ends_with('\n') { "\n" } else { "" };
        let inline = inline_dependency(dependency, manifest);
        let spec = match inline.split_once(" = ") {
            Some((_, spec)) => spec.trim_end().to_string(),
            None => inline,
        };
        replaced.push(format!("{alias} = {spec}{ending}"));
    }
    if standing.is_none() {
        return Err(format!(
            "{} carries no `{}` edge, and a seam replaces that edge rather than standing beside it",
            manifest.display(),
            dependency.declared_name()
        ));
    }
    let landed = replaced.concat();
    write_in_place(manifest, landed.into_bytes(), footprint)
        .map_err(|error| format!("{}: {error}", manifest.display()))?;
    Ok(())
}

fn replace_an_edge_in(
    text: &str,
    dependency: &rules::SeamDependency,
    manifest: &Path,
) -> Result<String, String> {
    let target = normalized_package(dependency.package);
    let ours = dependency.path.trim_start_matches("crates/");
    let named = ours.rsplit('/').next().unwrap_or(ours);
    let reached = |line: &str| {
        let Some((_, value)) = line.split_once('=') else {
            return false;
        };
        if !value.contains("path") {
            return edge_package(line).is_some_and(|held| normalized_package(&held) == target);
        }
        value
            .split('"')
            .nth(1)
            .is_some_and(|held| held.trim_end_matches('/').rsplit('/').next() == Some(named))
    };
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let mut standing = false;
    let mut replaced: Vec<String> = Vec::new();
    for line in &lines {
        if !reached(line) {
            replaced.push(line.to_string());
            continue;
        }
        if standing {
            continue;
        }
        standing = true;
        let Some(cut) = line.find('=') else {
            replaced.push(line.to_string());
            continue;
        };
        let alias = line[..cut].trim_end();
        let ending = if line.ends_with('\n') { "\n" } else { "" };
        let inline = inline_dependency(dependency, manifest);
        let spec = match inline.split_once(" = ") {
            Some((_, spec)) => spec.trim_end().to_string(),
            None => inline,
        };
        replaced.push(format!("{alias} = {spec}{ending}"));
    }
    if !standing {
        return Err(format!(
            "{} carries no `{}` edge, and a seam replaces that edge rather than standing beside it",
            manifest.display(),
            dependency.declared_name()
        ));
    }
    Ok(replaced.concat())
}
fn manifest_spec_path(root: &Path, crate_dir: &Path) -> String {
    let spelled = if crate_dir.starts_with(root) {
        root.to_path_buf()
    } else {
        workspace_root_path().unwrap_or_else(|| root.to_path_buf())
    };
    let root = spelled.as_path();
    let relative = match crate_dir.strip_prefix(root) {
        Ok(relative) => relative.to_path_buf(),
        Err(_) => crate_dir.to_path_buf(),
    };
    let text = relative.display().to_string().replace('\\', "/");
    if text.is_empty() {
        ".".to_string()
    } else {
        text
    }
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

pub fn carry_a_statement(path: &Path, find: &str, replace: &str) -> Result<bool, String> {
    let text = fs::read_to_string(path).map_err(|error| format!("{} cannot be read: {error}", path.display()))?;
    let count = text.matches(find).count();
    if count == 0 {
        return Ok(false);
    }
    if count != 1 {
        return Err(format!(
            "{} holds {count} of the statement this repository states for it, and the pass rewrites one",
            path.display()
        ));
    }
    let mut footprint = Footprint::default();
    write_in_place(path, text.replace(find, replace).into_bytes(), &mut footprint)
        .map_err(|error| format!("{} cannot carry the statement: {error}", path.display()))?;
    footprint.restore();
    Ok(true)
}

fn write_seam_module(
    src: &Path,
    crate_src: &Path,
    seam: &rules::Seam,
    footprint: &mut Footprint,
    _read_by: &'static [Rule],
) -> std::io::Result<Option<(&'static str, &'static [&'static str])>> {
    let module_dir = crate_src.join(seam.module);
    let flat_seeds: &'static [&'static str] = &["lib.rs"];
    let seeds = if seam.seeds.iter().any(|seed| seed.ends_with(".rs")) {
        seam.seeds
    } else {
        flat_seeds
    };
    let source = if src.extension().is_some_and(|ext| ext == "rs") { src.to_path_buf() } else {
        src.join("lib.rs")
    };
    let held = fs::read_to_string(&source)?;
    let first_source = source.clone();
    let root_source = crate_src.of_the_crate();
    if matches!(seam.seed, rules::SeamSeed::Module) {
        if let Some(seed) = seeds.first().copied().filter(|seed| seed.ends_with(".rs")) {
            let root_before = fs::read_to_string(&root_source).unwrap_or_default();
            if declare_module(&root_source, seam.module, footprint).is_ok() {
                let stated = fs::read_to_string(&root_source).unwrap_or_default();
                let body = land_seam_source(&held, &source, seam.module)?;
                if stated != root_before {
                    write_in_place(&root_source, stated.into_bytes(), footprint)?;
                }
                let flat = crate_src.join(seed);
                write_in_place(&flat, body.into_bytes(), footprint)?;
                return Ok(Some((seam.module, seam.seeds)));
            }
        }
        let mut stated = match declare_module(&root_source, seam.module, footprint) {
            Ok(()) => fs::read_to_string(&root_source).unwrap_or_default(),
            Err(error) => {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    format!("{}: {error}", root_source.display()),
                ))
            }
        };
        let body = land_seam_source(&held, &source, seam.module)?;
        if !state_the_body(&mut stated, &body, seam.module) {
            return Err(landing_miss(
                &root_source,
                seam.module,
                "the crate root carries no item the module body continues from",
            ));
        }
        let paths = land_whole_paths(&stated, seam.module);
        write_in_place(&root_source, paths.into_bytes(), footprint)?;
        return Ok(Some((seam.module, seam.seeds)));
    }
    let root_text = fs::read_to_string(&root_source).unwrap_or_default();
    let mut landed_one = landing_lists_a_seed(&held, seam.module)
        || landing_lists_a_seed(&root_text, seam.module);
    let body = match land_seam_source(&held, &source, seam.module) {
        Ok(body) => body,
        Err(error) => {
            return Err(error);
        }
    };
    if matches!(seam.seed, rules::SeamSeed::Module) {
        let one = module_dir.join("mod.rs");
        write_in_place(&one, body.clone().into_bytes(), footprint)?;
    } else {
        let crate_dir = source.parent().map(Path::to_path_buf).unwrap_or_else(|| source.clone());
        for entry in fs::read_dir(&crate_dir)?.flatten() {
            let path = entry.path();
            if !path.is_file() || !path.extension().is_some_and(|ext| ext == "rs") {
                continue;
            }
            let Some(name) = path.file_name().and_then(|name| name.to_str()).map(str::to_string) else {
                continue;
            };
            let landed = module_dir.join(match name.as_str() {
                "lib.rs" => "mod.rs",
                other => other,
            });
            if path == first_source {
                write_in_place(&landed, body.clone().into_bytes(), footprint)?;
                continue;
            }
            let sibling = fs::read_to_string(&path)?;
            landed_one = landed_one || landing_lists_a_seed(&sibling, seam.module);
            let own = land_seam_source(&sibling, &path, seam.module)?;
            write_in_place(&landed, own.into_bytes(), footprint)?;
        }
    }
    if landed_one {
        Ok(Some((seam.module, seam.seeds)))
    } else if declare_module(&root_source, seam.module, footprint).is_ok()
        && crate_src.join(seam.module).join("mod.rs").is_file()
    {
        Ok(Some((seam.module, seam.seeds)))
    } else {
        Err(landing_miss(
            &source,
            seam.module,
            "no source of the covered crate names the seam module, so the module is written where nothing reaches it",
        ))
    }
}

fn seam_module_paths(
    crate_src: &Path,
    declared: &[(&'static str, &'static [&'static str])],
) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    for (module, seeds) in declared {
        for seed_at in *seeds {
            let anchor = crate_src.join(seed_at);
            if let Some(dir) = anchor.parent() {
                let landed = dir.join(module).join("mod.rs");
                if landed.is_file() && !roots.contains(&landed) {
                    roots.push(landed);
                }
            }
        }
    }
    roots
}

fn state_the_edge(
    text: &str,
    dependency: &rules::SeamDependency,
    manifest: &Path,
    crate_src: &Path,
) -> Result<String, String> {
    let _ = crate_src;
    if !declares_edge(text, dependency) {
        let line = manifest_edge_line(dependency, manifest);
        let at = section_end(text, "dependencies");
        let mut landed = String::with_capacity(text.len() + line.len() + 1);
        landed.push_str(&text[..at]);
        landed.push_str(&line);
        landed.push('\n');
        landed.push_str(&text[at..]);
        return Ok(landed);
    }
    if dependency.stands_down {
        return Ok(stand_the_edge_down_in(text, dependency));
    }
    if let Some(series) = dependency.version {
        let landed = replace_an_edge_at_series(text, dependency, series)?;
        if landed != text {
            return Ok(landed);
        }
    }
    replace_an_edge_in(text, dependency, manifest)
}

fn replace_an_edge_at_series(
    text: &str,
    dependency: &rules::SeamDependency,
    series: &str,
) -> Result<String, String> {
    let key = dependency.declared_name();
    let named: &str = &key;
    let mut out = String::with_capacity(text.len());
    let mut standing = false;
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim();
        let at_key = !trimmed.starts_with(['#', '['])
            && crate::edges::edge_key_of(line).is_some_and(|held| crate::edges::same_crate(held, named))
            && !trimmed.contains("path =");
        if !at_key {
            out.push_str(line);
            continue;
        }
        if standing {
            continue;
        }
        standing = true;
        let features = crate::edges::features_of(line);
        let carried = crate::edges::rest_of(line);
        let ending = if line.ends_with('\n') { "\n" } else { "" };
        out.push_str(&format!("{}{ending}", crate::edges::single_line(named, series, &carried, &features)));
    }
    if !standing {
        return Err(format!("the card states no `{key}` line to land"));
    }
    Ok(out)
}

fn stand_the_edge_down_in(text: &str, dependency: &rules::SeamDependency) -> String {
    let target = normalized_package(dependency.package);
    let mut taken = false;
    let mut kept = String::with_capacity(text.len());
    for line in text.split_inclusive('\n') {
        if !taken && edge_package(line).is_some_and(|held| normalized_package(&held) == target) {
            taken = true;
            continue;
        }
        kept.push_str(line);
    }
    kept
}

fn manifest_edge_line(dependency: &rules::SeamDependency, manifest: &Path) -> String {
    let key = dependency.declared_name().replace('-', "_");
    let origin = dependency.origin(&inline_origin(dependency, manifest));
    let mut spec = format!("{{ package = \"{}\", {origin}", dependency.package);
    if !dependency.features.is_empty() {
        let features: Vec<String> = dependency.features.iter().map(|feature| format!("\"{feature}\"")).collect();
        spec.push_str(&format!(", features = [{}]", features.join(", ")));
    }
    spec.push('}');
    format!("{key} = {spec}")
}
fn section_end(text: &str, section: &str) -> usize {
    let header = format!("[{section}]");
    let mut bodies: Vec<(usize, &str)> = Vec::new();
    let mut at = 0usize;
    for line in text.split_inclusive('\n') {
        bodies.push((at, line));
        at += line.len();
    }
    let mut found: Option<usize> = None;
    let mut depth = 0usize;
    let mut index = 0usize;
    while index < bodies.len() {
        let (start, line) = bodies[index];
        index += 1;
        let body = line.trim();
        if depth == 0 {
            if body.starts_with('[') {
                if found.is_some() {
                    return start;
                }
                if body == header {
                    found = Some(start);
                }
                continue;
            }
            if found.is_none() {
                continue;
            }
        }
        depth = depth.saturating_add(line.matches('{').count());
        depth = depth.saturating_sub(line.matches('}').count());
    }
    if found.is_some() {
        return text.len();
    }
    text.len()
}

fn declare_module(
    anchor: &Path,
    module: &str,
    footprint: &mut Footprint,
) -> std::io::Result<()> {
    let Ok(text) = fs::read_to_string(anchor) else {
        return Err(std::io::Error::new(
            std::io::ErrorKind::NotFound,
            format!(
                "{} is not a file the crate states its modules in, so `mod {module}` has no line to go on",
                anchor.display()
            ),
        ));
    };
    let text = normalize(&text);
    if module_line_in(&text, module) {
        return Ok(());
    }
    let at = declaration_after_inner_attributes(&text);
    let mut landed = String::with_capacity(text.len() + module.len() + 8);
    landed.push_str(&text[..at]);
    if at > 0 && !text[..at].ends_with('\n') {
        landed.push('\n');
    }
    landed.push_str(&format!("pub mod {module};\n"));
    landed.push_str(&text[at..]);
    write_in_place(anchor, landed.into_bytes(), footprint)?;
    Ok(())
}

fn module_line_in(text: &str, module: &str) -> bool {
    for line in text.lines() {
        let body = line.trim_start();
        let rest = body
            .strip_prefix("pub mod ")
            .or_else(|| body.strip_prefix("mod "))
            .unwrap_or("");
        let name: String = rest
            .chars()
            .take_while(|ch| ch.is_alphanumeric() || *ch == '_')
            .collect();
        let tail = rest[name.len()..].trim_start();
        if name == module && (tail.starts_with(';') || tail.starts_with('{')) {
            return true;
        }
    }
    false
}

fn declaration_after_inner_attributes(text: &str) -> usize {
    let mut at = 0usize;
    while at < text.len() {
        let end = match text[at..].find('\n') {
            Some(offset) => at + offset + 1,
            None => text.len(),
        };
        let body = text[at..end].trim_start_matches('\u{feff}').trim();
        if body.starts_with("//!") || body.starts_with("#![") {
            at = end;
            continue;
        }
        if body.is_empty() && at == 0 {
            at = end;
            continue;
        }
        break;
    }
    at
}

fn declare_extern_crates(text: &str, crates: &[String]) -> String {
    let held: Vec<&str> = text.split_inclusive('\n').collect();
    let opened = held
        .iter()
        .take_while(|line| {
            let body = line.trim_start().trim_start_matches('\u{feff}');
            body.starts_with("//!") || body.trim().is_empty()
        })
        .count();
    let mut head = 0usize;
    while head < opened {
        let body = held[head].trim_start_matches('\u{feff}').trim();
        if body.starts_with("//!") || body.starts_with("#![") {
            head += 1;
            continue;
        }
        break;
    }
    let reused: Vec<&str> = held[head..opened]
        .iter()
        .copied()
        .filter(|line| crates.iter().any(|name| line.trim() == format!("extern crate {name};")))
        .collect();
    let cut = head;
    let mut out_head = String::with_capacity(text.len() + crates.len() * 24);
    for line in &held[..head] {
        out_head.push_str(line);
    }
    for line in &reused {
        out_head.push_str(line);
    }
    for name in crates {
        if !reused.iter().any(|line| line.trim() == format!("extern crate {name};")) {
            out_head.push_str(&format!("extern crate {name};\n"));
        }
    }
    let mut out = out_head;
    for line in &held[cut..] {
        out.push_str(line);
    }
    out
}

fn drop_legacy_bindings(text: &str, crates: &[String]) -> String {
    let mut out = String::with_capacity(text.len());
    for line in text.split_inclusive('\n') {
        let body = line.trim();
        let names_a_module = body
            .strip_prefix("pub mod ")
            .or_else(|| body.strip_prefix("mod "))
            .and_then(|rest| rest.strip_suffix(';'))
            .is_some_and(|rest| !rest.trim().is_empty() && crates.iter().all(|name| rest.trim() != name));
        if names_a_module {
            continue;
        }
        out.push_str(line);
    }
    out
}
fn landing_miss(source: &Path, module: &str, detail: &str) -> std::io::Error {
    std::io::Error::new(
        std::io::ErrorKind::InvalidData,
        format!(
            "seam {module} cannot be landed from {}: {detail}",
            source.display()
        ),
    )
}

fn land_seam_source(text: &str, source: &Path, module: &str) -> std::io::Result<String> {
    let text = strip_seam_tests(text);
    let text = &text;
    let crlf = text.contains("\r\n");
    let lf = text.replace("\r\n", "\n");
    let probe = drop_own_module_declaration(&lf, module);
    if let Err(error) = syn::parse_file(&probe) {
        return Err(landing_miss(
            source,
            module,
            &format!("the seam source does not parse: {error}"),
        ));
    }
    let landed = reanchor_seam_crate_paths(&probe, module);
    Ok(if crlf {
        landed.replace('\n', "\r\n")
    } else {
        landed
    })
}
fn strip_seam_tests(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut at = 0usize;
    let mut search = 0usize;
    while let Some(found) = text[search..].find("#[cfg(test)]") {
        let start = search + found;
        if start > 0 && !text[..start].ends_with('\n') {
            search = start + 1;
            continue;
        }
        let Some(open) = text[start..].find('{').map(|offset| start + offset) else {
            break;
        };
        let mut depth = 0i64;
        let mut end = None;
        for (offset, ch) in text[open..].char_indices() {
            match ch {
                '{' => depth += 1,
                '}' => {
                    depth -= 1;
                    if depth == 0 {
                        end = Some(open + offset + 1);
                        break;
                    }
                }
                _ => {}
            }
        }
        let Some(end) = end else {
            break;
        };
        out.push_str(&text[at..start]);
        at = end;
        search = end;
    }
    out.push_str(&text[at..]);
    out
}

fn state_the_body(text: &mut String, body: &str, module: &str) -> bool {
    let stated = format!("pub mod {module};");
    let inline = format!("pub mod {module} {{\n");
    let mut without_line = text.clone();
    while let Some(closed) = closing_line(&without_line, module) {
        without_line = format!("{}{}", &without_line[..closed.open_start], &without_line[closed.after_end..]);
    }

    let without_line: String = without_line
        .lines()
        .filter(|line| line.trim() != stated)
        .map(|line| format!("{line}\n"))
        .collect();
    let mut landed = without_line;
    if !landed.ends_with('\n') && !landed.is_empty() {
        landed.push('\n');
    }
    landed.push_str(&inline);
    landed.push('\n');
    landed.push_str(body.trim_start_matches('\u{feff}'));
    if !landed.ends_with('\n') {
        landed.push('\n');
    }
    landed.push_str("}\n");
    *text = landed;
    true
}

fn land_whole_paths(text: &str, module: &str) -> String {
    let mut out = String::with_capacity(text.len() + 64);
    let mut at = 0usize;
    let needle = format!("{module}::");
    let mut depth = 0i64;
    let mut scanned = 0usize;
    while let Some(found) = text[at..].find(&needle) {
        let start = at + found;
        for ch in text[scanned..start].chars() {
            match ch {
                '{' => depth += 1,
                '}' => depth -= 1,
                _ => {}
            }
        }
        scanned = start;
        out.push_str(&text[at..start]);
        if depth > 0 {
            out.push_str("crate::");
        }
        out.push_str(&needle);
        at = start + needle.len();
    }
    out.push_str(&text[at..]);
    out
}

struct Closed {
    open_start: usize,
    after_end: usize,
}

fn closing_line(text: &str, module: &str) -> Option<Closed> {
    let opener = format!("pub mod {module} {{");
    let mut at = 0usize;
    let mut open_start: Option<usize> = None;
    for line in text.split_inclusive('\n') {
        let body = line.trim();
        if open_start.is_none() {
            if body.starts_with(&opener) {
                open_start = Some(at);
            }
        } else if body.starts_with('}') {
            return Some(Closed {
                open_start: open_start?,
                after_end: at + line.len(),
            });
        }
        at += line.len();
    }
    None
}

fn landing_lists_a_seed(text: &str, module: &str) -> bool {
    text.lines().any(|line| {
        let body = line.trim();
        body == format!("pub mod {module};") || body == format!("mod {module};")
    })
}

fn drop_own_module_declaration(text: &str, module: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for line in text.split_inclusive('\n') {
        let body = line.trim();
        if body == format!("pub mod {module};") || body == format!("mod {module};") {
            continue;
        }
        out.push_str(line);
    }
    out
}

fn reanchor_seam_crate_paths(text: &str, module: &str) -> String {
    let mut out = String::with_capacity(text.len() + 64);
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim_start();
        if trimmed.starts_with("//") {
            out.push_str(line);
            continue;
        }
        let mut swapped = line.replace("crate::", "super::");
        for (from, to) in reach_of_the_root() {
            swapped = swapped.replace(&format!("crate::{from}"), &to);
            if !to.starts_with("crate::") {
                swapped = swapped.replace(&from, &to);
            }
        }
        out.push_str(&swapped);
    }
    let _ = module;
    out
}

fn reach_of_the_root() -> Vec<(String, String)> {
    vec![
        ("sqlx_sqlite::".to_string(), "crate::sqlx_sqlite::".to_string()),
        ("libsqlite3_sys::".to_string(), "crate::libsqlite3_sys::".to_string()),
    ]
}

pub fn place_names(module_text: &str, names: &str) -> String {
    let stated = names.trim_end_matches('\n');
    let held: Vec<&str> = module_text.split_inclusive('\n').collect();
    let opened = held
        .iter()
        .take_while(|line| {
            let body = line.trim_start_matches('\u{feff}').trim();
            body.starts_with("//!") || body.starts_with("#![") || body.starts_with("extern crate ") || body.is_empty()
        })
        .count();
    if held.iter().any(|line| line.trim() == stated) {
        return module_text.to_string();
    }
    let mut out = String::with_capacity(module_text.len() + names.len());
    for line in &held[..opened] {
        out.push_str(line);
    }
    out.push_str(names);
    for line in &held[opened..] {
        out.push_str(line);
    }
    out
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

pub fn save_before_write(path: &Path, footprint: &mut Footprint) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
    if footprint.files.iter().any(|entry| entry.path == path) {
        return Ok(());
    }
        create_dir_recording(dir, footprint)?;
    }
    if footprint.files.iter().any(|saved| saved.path == path) {
        return Ok(());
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

fn carry_the_declared_statements(report: &mut Report, spec: &'static rules::CrateSpec, crate_src: &Path) {
    for carry in spec.carries {
        let name = carry.file.rsplit_once('/').map(|(_, file)| file).unwrap_or(carry.file);
        let module = carry.file.rsplit_once('/').map(|(dir, _)| dir).unwrap_or_default();
        let direct = crate_src.join(module).join(name);
        let targets: Vec<PathBuf> = if direct.is_file() {
            vec![direct]
        } else {
            crate_src
                .ancestors()
                .map(|base| base.join(carry.file))
                .find(|held| held.is_file())
                .into_iter()
                .collect()
        };
        let mut landed = 0usize;
        for target in targets {
            let Ok(text) = std::fs::read_to_string(&target) else {
                continue;
            };
            if !text.contains(carry.from) {
                continue;
            }
            let carried = text.replace(carry.from, carry.to);
            if let Err(error) = write_in_place(&target, carried.into_bytes(), &mut report.footprint) {
                eprintln!(
                    "[lvpa-wrapper] FATAL: the statement {} cannot be carried in {}: {error}",
                    carry.id,
                    target.display()
                );
                restore_then_exit(report, 93);
            }
            landed += 1;
        }
        if landed == 0 {
            eprintln!(
                "[lvpa-wrapper] the statement {} stands in no file of {}",
                describe_miss(spec, &carry.id.to_string()),
                crate_src.display()
            );
        } else {
            report.rewrote.push(carry.id.to_string());
        }
    }
}

pub fn subject_of(crate_src: &Path) -> String {
    let mut text = crate_src.to_string_lossy().replace('\\', "/");
    if let Some(rest) = text.strip_prefix("//?/") {
        text = rest.to_string();
    }
    text
}

fn strip_unc(path: PathBuf) -> PathBuf {
    let text = path.to_string_lossy();
    match text.strip_prefix(r"\\?\") {
        Some(rest) => PathBuf::from(rest),
        None => path,
    }
}

pub enum Resolution {
    Rewritten(String),
    NotApplicable,
    AnchorMissing,
}

pub struct Applied {
    pub text: String,
    pub applied: bool,
}

pub fn rewrite_text(
    path: &Path,
    rule: &Rule,
    previous: Option<&str>,
) -> std::io::Result<Resolution> {
    resolve(path, rule, previous)
}

fn carry_every_statement(report: &mut Report, crate_root: &Path, src: &Path) {
    let Some(spec) = rules::spec_of_crate_root(crate_root) else {
        return;
    };
    for carry in spec.carries {
        let path = src.join(carry.file);
        match carry_a_statement(&path, carry.from, carry.to) {
            Ok(true) => report.rewrote.push(format!("{}: {}", carry.file, carry.id)),
            Ok(false) => {}
            Err(error) => {
                eprintln!("[lvpa-wrapper] FATAL: {error}");
                restore_then_exit(report, 93);
            }
        }
    }
}

pub fn apply_rule(
    path: &Path,
    rule: &Rule,
    previous: Option<&str>,
) -> std::io::Result<Applied> {
    let resolved = resolve(path, rule, previous)?;
    Ok(match resolved {
        Resolution::Rewritten(text) => Applied {
            text,
            applied: true,
        },
        Resolution::NotApplicable | Resolution::AnchorMissing => Applied {
            text: read_source(path, previous)?,
            applied: false,
        },
    })
}

fn read_source(path: &Path, previous: Option<&str>) -> std::io::Result<String> {
    match previous {
        Some(text) => Ok(text.to_string()),
        None => fs::read_to_string(path),
    }
}

pub fn edge_key_of(line: &str) -> Option<&str> {
    let name = line.split('=').next()?.trim();
    let name = name.split('.').next()?.trim();
    if name.is_empty() || !name.chars().all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-') {
        return None;
    }
    Some(name)
}

fn resolve(
    path: &Path,
    rule: &Rule,
    previous: Option<&str>,
) -> std::io::Result<Resolution> {
    let source = read_source(path, previous)?;
    let crlf = source.contains("\r\n");
    let current = normalize(&source);

    let resolved = match &rule.locate {
        Locate::Composition(composition) => {
            let crate::rules::composition::Composition::Envelope {
                envelope,
                entry,
                ..
            } = composition;
            let seam = match rule_seam(rule) {
                Some(seam) => seam,
                None => unreachable_landing(
                    crate_src_of(path),
                    Some(rule),
                    "the seam it is written for is not in the rule table",
                ),
            };
            let carried = match workspace_root_path() {
                Some(root) => root.join(seam.host.as_str_checked()).to_string_lossy().into_owned(),
                None => unreachable_landing(
                    crate_src_of(path),
                    Some(rule),
                    "the workspace root did not resolve, so the seam body cannot be read",
                ),
            };
            match crate::rules::composition::wrap(&current, &carried, envelope, entry) {
                crate::semantic::Nesting::Landed(composed) => {
                    crate::rules::Landed::Rewritten(composed.text)
                }
                crate::semantic::Nesting::NoSuchSeam => crate::rules::Landed::NotApplicable,
                crate::semantic::Nesting::AnchorGone(_) => crate::rules::Landed::AnchorMissing,
            }
        }
        Locate::Completion(completion) => {
            let exports = workspace_root_path()
                .and_then(|root| fs::read_to_string(root.join(completion.exports)).ok());
            match exports {
                Some(exports) => crate::rules::completion::wrap(&current, completion, &exports),
                None => crate::rules::Landed::AnchorMissing,
            }
        }
        Locate::Rename(rename) => crate::rules::rename::rename(&current, rename),
        Locate::Surround(surround) => crate::rules::rename::surround(&current, surround),
        Locate::Verified(carried) => crate::rules::passage::narrowing(&current, carried),
    };

    Ok(match resolved {
        crate::rules::Landed::Rewritten(rewritten) => Resolution::Rewritten(if crlf {
            rewritten.replace('\n', "\r\n")
        } else {
            rewritten
        }),
        crate::rules::Landed::NotApplicable => Resolution::NotApplicable,
        crate::rules::Landed::AnchorMissing => Resolution::AnchorMissing,
    })
}

fn crate_src_of(path: &Path) -> &Path {
    path.parent().unwrap_or(path)
}

trait RootOfTheCrate {
    fn of_the_crate(&self) -> PathBuf;
}

impl RootOfTheCrate for Path {
    fn of_the_crate(&self) -> PathBuf {
        let at = match self.file_name().and_then(|name| name.to_str()) {
            Some("src") => self.to_path_buf(),
            _ => self.join("src"),
        };
        let flat = at.join("lib.rs");
        if flat.is_file() {
            flat
        } else {
            at.join("lib").join("mod.rs")
        }
    }
}

fn rule_seam(rule: &Rule) -> Option<&'static rules::Seam> {
    let module = rule_seam_module(rule)?;
    rules::registered()
        .into_iter()
        .flat_map(|spec| spec.seams.iter())
        .find(|seam| seam.module == module)
}

fn rule_seam_module(rule: &Rule) -> Option<&'static str> {
    match &rule.locate {
        Locate::Composition(crate::rules::composition::Composition::Envelope { seam, .. }) => {
            Some(seam)
        }
        Locate::Completion(completion) => Some(completion.seam),
        Locate::Rename(_) => None,
        Locate::Surround(surround) => Some(surround.seam),
        Locate::Verified(carried) => Some(carried.seam),
    }
}

pub fn modules_of(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in text.lines() {
        let body = line.trim_start();
        let rest = body
            .strip_prefix("pub mod ")
            .or_else(|| body.strip_prefix("mod "))
            .unwrap_or("");
        let name: String = rest
            .chars()
            .take_while(|ch| ch.is_alphanumeric() || *ch == '_')
            .collect();
        let tail = &rest[name.len()..];
        if !name.is_empty() && (tail.trim_start().starts_with(';') || tail.trim_start().starts_with('{')) {
            out.push(name);
        }
    }
    out
}

fn normalized_package(name: &str) -> String {
    name.replace('-', "_").to_ascii_lowercase()
}
fn edge_key(line: &str) -> Option<&str> {
    let cut = line.find('=')?;
    let alias = line[..cut].trim();
    if alias.is_empty()
        || alias.starts_with('[')
        || alias.starts_with('#')
        || alias.contains(char::is_whitespace)
    {
        return None;
    }
    Some(alias)
}
fn edge_package(line: &str) -> Option<String> {
    let key = edge_key(line)?;
    let rest = line[key.len()..].trim_start().strip_prefix('=')?;
    let Some((_, after)) = rest.split_once("package") else {
        return Some(key.to_string());
    };
    let quoted = after.trim_start().strip_prefix('=')?.trim_start();
    match quoted.chars().next() {
        Some(quote @ ('"' | '\'')) => quoted[1..].split(quote).next().map(str::to_string),
        _ => Some(key.to_string()),
    }
}
fn declares_edge(text: &str, dependency: &rules::SeamDependency) -> bool {
    let target = normalized_package(dependency.package);
    let ours = dependency.path.trim_start_matches("crates/");
    let named = ours.rsplit('/').next().unwrap_or(ours);
    text.lines().any(|line| {
        let Some((_, value)) = line.split_once('=') else {
            return false;
        };
        if !value.contains("path") {
            return edge_package(line).is_some_and(|held| normalized_package(&held) == target);
        }
        value
            .split('"')
            .nth(1)
            .is_some_and(|held| held.trim_end_matches('/').rsplit('/').next() == Some(named))
    })
}
fn inline_dependency(dependency: &rules::SeamDependency, manifest: &Path) -> String {
    dependency.line(&inline_origin(dependency, manifest))
}

fn inline_origin(dependency: &rules::SeamDependency, manifest: &Path) -> String {
    let derived = workspace_root_path().map(|root| root.join(dependency.path));
    let landed = derived
        .as_ref()
        .filter(|path| path.is_file() || path.join("Cargo.toml").is_file());
    let crate_dir = match landed {
        Some(landed) if landed.join("Cargo.toml").is_file() => landed.clone(),
        Some(file) => file.parent().map(Path::to_path_buf).unwrap_or_else(|| file.clone()),
        None => match derived {
            Some(path) => path,
            None => match manifest.parent() {
                Some(dir) => dir.join(dependency.path),
                None => PathBuf::from(dependency.path),
            },
        },
    };
    if dependency.path.starts_with('.') {
        dependency.path.to_string()
    } else if dependency.package.starts_with("lvpa-") {
        let root = workspace_root_path().unwrap_or_else(|| crate_dir.clone());
        let named = root.join(dependency.path);
        let named = if named.join("Cargo.toml").is_file() { named } else { crate_dir.clone() };
        relative_manifest_path(named.as_path(), manifest)
    } else {
        match workspace_root_path() {
            Some(root) => manifest_spec_path(root.as_path(), crate_dir.as_path()),
            None => relative_manifest_path(crate_dir.as_path(), manifest),
        }
    }
}
pub fn normalize(text: &str) -> String {
    text.replace("\r\n", "\n")
}

fn crate_root_above(host: &Path) -> Option<&Path> {
    host.ancestors()
        .skip(1)
        .find(|at| at.join("Cargo.toml").is_file())
}

fn seam_body_at(body: PathBuf) -> PathBuf {
    if body.extension().is_some_and(|ext| ext == "rs") {
        body
    } else {
        body.join("lib.rs")
    }
}

fn same_path(one: &Path, two: &Path) -> bool {
    let (one, two) = match (fs::canonicalize(one), fs::canonicalize(two)) {
        (Ok(one), Ok(two)) => (one, two),
        _ => (one.to_path_buf(), two.to_path_buf()),
    };
    let (one, two) = (crate::sources::normalize(&one), crate::sources::normalize(&two));
    let (one, two) = (one.strip_prefix("./").unwrap_or(&one), two.strip_prefix("./").unwrap_or(&two));
    one.trim_end_matches('/') == two.trim_end_matches('/')
}

pub fn lay_every_seam() {
    let Some(root) = crate::sources::workspace_root() else {
        return;
    };
    for spec in rules::registered() {
        let mut laid: Vec<&'static rules::Seam> = Vec::new();
        for seam in spec.seams {
            let host = root.join(seam.host.as_str_checked());
            if laid.iter().any(|held| held.module == seam.module && same_crate(held, seam, &root)) {
                continue;
            }
            if let Err(error) = lay_seam(&host, seam) {
                eprintln!("[lvpa-wrapper] FATAL: {error}");
                std::process::exit(92);
            }
            laid.push(seam);
        }
    }
}
fn same_crate(left: &rules::Seam, right: &rules::Seam, root: &Path) -> bool {
    match (crate_root_above(&root.join(left.host.as_str_checked())), crate_root_above(&root.join(right.host.as_str_checked()))) {
        (Some(one), Some(two)) => one == two,
        _ => false,
    }
}
pub fn lay_seam(host: &Path, seam: &'static rules::Seam) -> Result<(), String> {
    let Some(crate_root) = crate_root_above(host) else {
        return Err(format!("{} names no crate root to lay the seam in", host.display()));
    };
    let body = crate::sources::workspace_root()
        .ok_or_else(|| "the workspace root could not be resolved".to_string())?
        .join(seam.body.as_str_checked());
    let at = if host.is_dir() {
        host.join("src")
    } else if host.is_file() {
        host.parent().map(Path::to_path_buf).unwrap_or_else(|| host.to_path_buf())
    } else {
        crate_root.join("src")
    };
    if matches!(seam.seed, rules::SeamSeed::Module) {
        return land_seam_module(&at, &crate_root, seam);
    }
    let seed = seam
        .seeds
        .first()
        .map(|seed| if seed.ends_with(".rs") { seed.to_string() } else { format!("{seed}.rs") })
        .ok_or_else(|| format!("seam {} names no module of the crate it lands in", seam.module))?;
    let landing = at.join(&seed);
    let held = seam_body_at(body);
    if same_path(&landing, &held) {
        return Ok(());
    }
    let read = fs::read_to_string(&held).map_err(|error| error.to_string())?;
    let body = land_seam_source(&read, &held, seam.module)
        .map_err(|error| error.to_string())?;
    if !at.is_dir() {
        fs::create_dir_all(&at).map_err(|error| error.to_string())?;
    }
    let mut footprint = Footprint::default();
    write_in_place(&landing, body.into_bytes(), &mut footprint)
        .map_err(|error| format!("{} cannot carry seam {}: {error}", crate_root.display(), seam.module))?;
    footprint.restore();
    Ok(())
}

/// Land a seam whose seed is its own module: `crate_src/<module>/` holds the
/// body as it stands, and the crate root names the module once.
fn land_seam_module(crate_src: &Path, crate_root: &Path, seam: &'static rules::Seam) -> Result<(), String> {
    let held = crate::sources::workspace_root()
        .ok_or_else(|| "the workspace root could not be resolved".to_string())?
        .join(seam.body.as_str_checked());
    let read = fs::read_to_string(&held).map_err(|error| error.to_string())?;
    let text = land_seam_source(&read, &held, seam.module).map_err(|error| error.to_string())?;
    let body = crate::semantic::seam_layout(&text, seam.module)
        .map_err(|error| format!("{} carries seam {} unreadably: {error}", held.display(), seam.module))?;
    let mut footprint = Footprint::default();
    for (where_, text) in body {
        let path = crate_src.join(where_);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        write_in_place(&path, text.into_bytes(), &mut footprint)
            .map_err(|error| format!("{} cannot carry seam {}: {error}", path.display(), seam.module))?;
    }
    let statement = crate_src.of_the_crate();
    if let Err(error) = declare_module(&statement, seam.module, &mut footprint) {
        return Err(format!("{} is not named on the crate root: {error}", seam.module));
    }
    let _ = crate_root;
    footprint.restore();
    Ok(())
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

fn restore_then_exit(report: &Report, code: i32) -> ! {
    restore(report);
    exit(code);
}

pub fn align_the_calls(
    crate_root: &Path,
    entry: &crate::rules::relay_service::Written,
    footprint: &mut Footprint,
) -> bool {
    let path = crate_root.join(entry.file);
    let Ok(text) = std::fs::read_to_string(&path) else {
        eprintln!(
            "[lvpa-wrapper] FATAL: the call form `{}` is written in {}, and no such source stands under {}",
            entry.id,
            entry.file,
            crate_root.display()
        );
        return false;
    };
    let carried = crate::rules::passage::Narrowing {
        from: entry.anchors,
        to: entry.to,
        seam: "relay_service",
    };
    match crate::rules::passage::narrowing(&text, &carried) {
        crate::rules::Landed::AnchorMissing => {
            eprintln!(
                "[lvpa-wrapper] FATAL: {} states `{}` for {}, and {} carries no such call form: the library the two drivers \
                 share moved under it. Nothing is rewritten.",
                crate::edges::TABLE,
                entry.file,
                entry.id,
                path.display()
            );
            false
        }
        crate::rules::Landed::NotApplicable => false,
        crate::rules::Landed::Rewritten(landed) => {
            if landed == text {
                return true;
            }
            match write_in_place(&path, landed.into_bytes(), footprint) {
                Ok(()) => true,
                Err(error) => {
                    eprintln!("[lvpa-wrapper] FATAL: the call form `{}` cannot be written in {}: {error}", entry.id, path.display());
                    false
                }
            }
        }
    }
}

fn advance_past(text: &str, at: usize) -> Option<usize> {
    let mut depth = 0i64;
    for (index, one) in text[at..].char_indices() {
        match one {
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(at + index + one.len_utf8());
                }
            }
            _ => {}
        }
    }
    None
}

fn line_end_after(text: &str, line_number: usize) -> usize {
    text.match_indices('\n').nth(line_number).map_or(text.len(), |(at, _)| at + 1)
}

fn insert_once(text: &str, at: usize, line: &str) -> String {
    let mut out = String::with_capacity(text.len() + line.len() + 1);
    out.push_str(&text[..at]);
    if !out.ends_with('\n') && !out.is_empty() {
        out.push('\n');
    }
    out.push_str(line);
    if !line.ends_with('\n') {
        out.push('\n');
    }
    out.push_str(&text[at..]);
    out
}

fn laid_out(path: &Path, landed: &str, footprint: &mut Footprint) -> bool {
    if std::fs::read_to_string(path).is_ok_and(|text| text == landed) {
        return true;
    }
    match write_in_place(path, landed.as_bytes().to_vec(), footprint) {
        Ok(()) => true,
        Err(error) => {
            eprintln!("[lvpa-wrapper] FATAL: {} cannot carry the one library: {error}", path.display());
            false
        }
    }
}

pub fn form_the_one_library(crate_root: &Path, footprint: &mut Footprint) -> bool {
    let Some(claimed) = one_library_claims(crate_root) else {
        return false;
    };
    if claimed == 0 {
        return true;
    }
    let card = crate_root.join("Cargo.toml");
    let Ok(text) = std::fs::read_to_string(&card) else {
        eprintln!("[lvpa-wrapper] FATAL: {} states no card, so the one library cannot stand beside it", crate_root.display());
        return false;
    };
    let edge = format!(
        "{} = {{ path = \"{}\" }}",
        crate::rules::one_library::CARD_NAME,
        crate::sources::repository_root()
            .join(crate::rules::one_library::CARD_PATH)
            .to_string_lossy()
            .replace('\\', "/")
    );
    let landed = match text.find("[dependencies]") {
        Some(at) => {
            let head = at + "[dependencies]".len();
            let field = head + text[head..].len() - text[head..].trim_start().len();
            let open = field + text[field..].find('[').unwrap_or(0);
            match advance_past(&text, open) {
                Some(end) => insert_once(&text, end, &edge),
                None => return false,
            }
        }
        None => format!("{text}\n[dependencies]\n{edge}\n"),
    };
    if !laid_out(&card, &landed, footprint) {
        return false;
    }

    let root = crate_root.join("lib.rs");
    let Ok(text) = std::fs::read_to_string(&root) else {
        eprintln!("[lvpa-wrapper] FATAL: {} carries no crate root, so no call of the one library lands", root.display());
        return false;
    };
    let declared = format!("pub mod {};", crate::rules::one_library::MODULE);
    if !text.lines().any(|line| line.trim() == declared) {
        let at = text
            .lines()
            .position(|line| {
                let body = line.trim_start();
                body.starts_with("pub mod ") && !body.contains("page_data")
            })
            .map_or(text.len(), |line| line_end_after(&text, line));
        if !laid_out(&root, &insert_once(&text, at, &declared), footprint) {
            return false;
        }
    }

    let held = crate::rules::one_library::body();
    let side = crate::sources::repository_root()
        .join(crate::rules::one_library::CARD_PATH)
        .join("src")
        .join(format!("{}.rs", crate::rules::one_library::MODULE));
    if let Some(directory) = side.parent() {
        if let Err(error) = std::fs::create_dir_all(directory) {
            eprintln!("[lvpa-wrapper] FATAL: {} cannot stand under the one library: {error}", side.display());
            return false;
        }
    }
    if !laid_out(&side, held, footprint) {
        return false;
    }
    laid_out(
        &crate_root.join(format!("{}.rs", crate::rules::one_library::MODULE)),
        held,
        footprint,
    )
}

fn one_library_claims(crate_root: &Path) -> Option<usize> {
    let mut claimed = 0usize;
    for entry in crate::rules::relay_service::WRITTEN_OF_THE_ONE_LIBRARY {
        let Ok(text) = std::fs::read_to_string(crate_root.join(entry.file)) else {
            continue;
        };
        if text.contains(entry.anchors.split(crate::rules::passage::ANCHOR_SEPARATOR).next().unwrap_or(entry.anchors)) {
            claimed += 1;
        }
    }
    Some(claimed)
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

fn writes_a_covered_crate() -> bool {
    covered_crate_root().is_some()
}

fn covered_crate_root() -> Option<PathBuf> {
    let mut roots: Vec<String> = std::env::args().skip(1).collect();
    roots.reverse();
    let root = roots.into_iter().find(|arg| arg.ends_with(".rs") && !arg.starts_with('-'))?;
    let source = PathBuf::from(root);
    let source = match fs::canonicalize(&source) {
        Ok(abs) => strip_unc(abs),
        Err(_) => source,
    };
    let crate_src = source.parent()?.to_path_buf();
    let subject = subject_of(&crate_src);
    match rules::cover(&subject) {
        rules::Coverage::Claimed(_) => Some(crate_src),
        _ => None,
    }
}

thread_local! {
    static LIVE_LOCKS: std::cell::RefCell<Vec<InjectionLock>> = const { std::cell::RefCell::new(Vec::new()) };
}

const SEAM_RUN_LOCK_SUFFIX: &str = ".lock";

const SEAM_INJECTION_LOCK: &str = ".lvpa-seam-injection.lock";
