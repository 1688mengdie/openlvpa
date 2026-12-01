use lvpa_rustc_wrapper::rules;
use lvpa_rustc_wrapper::sources;

use std::process::exit;

/// The crate root one compiler argv names, read the way the pass that hands a crate its source reads it: the last
/// argument that is a source file is the root the crate stands at, and the directory above it is the subject the rule
/// table is asked about.
fn subject_of(argv: &[String]) -> Option<String> {
    let root = argv
        .iter()
        .filter(|arg| arg.ends_with(".rs") && !arg.starts_with('-'))
        .next_back()?;
    let at = std::path::PathBuf::from(root);
    let at = std::fs::canonicalize(&at).unwrap_or(at);
    let parent = at.parent()?;
    let text = parent.to_string_lossy().replace('\\', "/");
    Some(text.trim_start_matches("//?/").to_string())
}

/// The coverage one crate root reads as, named the way the rule table names it: the pass that hands a crate to the
/// compiler asks this of the subject it was handed, so a reading taken here is the reading that pass acts on.
fn coverage_of(crate_root: &str) -> String {
    match rules::cover(crate_root) {
        rules::Coverage::Claimed(spec) => format!("claimed\t{}\t{}", spec.package, spec.source_tree),
        rules::Coverage::Absorbed => "absorbed".to_string(),
        rules::Coverage::Uncovered => "uncovered".to_string(),
        rules::Coverage::Orphan(spec) => format!("orphan\t{}\t{}", spec.package, spec.source_tree),
        rules::Coverage::Ruleless(spec) => format!("ruleless\t{}\t{}", spec.package, spec.source_tree),
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut covered_crates = false;
    let mut covered_rules = false;
    let mut seams = false;
    let mut trees = false;
    let mut coverage: Vec<String> = Vec::new();
    let mut argv: Option<Vec<String>> = None;

    for (at, arg) in args.iter().enumerate() {
        if argv.is_some() {
            break;
        }
        match arg.as_str() {
            "--covered-crates" => covered_crates = true,
            "--covered-rules" => covered_rules = true,
            "--seams" => seams = true,
            "--source-trees" => trees = true,
            "--coverage" => {
                coverage.extend(args.iter().skip(at + 1).take_while(|one| !one.starts_with("--")).cloned());
            }
            "--compiler-argv" => {
                argv = Some(args.iter().skip(at + 1).cloned().collect());
            }
            _ if args[..at].contains(&"--coverage".to_string()) => {}
            other => {
                eprintln!(
                    "[lvpa-capability-panorama] FATAL: unknown selector `{other}`. Selectors: \
                     --covered-crates, --covered-rules, --seams, --source-trees, --coverage <crate root>, \
                     --compiler-argv <rustc argument>..."
                );
                exit(2);
            }
        }
    }

    if let Some(argv) = argv {
        let said = match subject_of(&argv) {
            Some(subject) => format!("{subject}\t{}", coverage_of(&subject)),
            None => "no source argument stands in this argv".to_string(),
        };
        println!("{said}");
        return;
    }

    if !coverage.is_empty() {
        for root in &coverage {
            println!("{root}\t{}", coverage_of(root));
        }
        return;
    }

    if !(covered_crates || covered_rules || seams || trees) {
        covered_crates = true;
        covered_rules = true;
        seams = true;
    }

    if covered_crates {
        for package in rules::covered_crate_packages() {
            println!("{package}");
        }
    }
    if covered_rules {
        for (package, rule, unit) in rules::covered_crate_rules() {
            println!("{package}\t{rule}\t{unit}");
        }
    }
    if seams {
        let root = sources::workspace_root();
        for (module, host) in rules::seam_sources() {
            let landed = match &root {
                Some(root) => {
                    let path = root.join(host);
                    if path.is_file() || path.is_dir() {
                        "present"
                    } else {
                        "absent"
                    }
                }
                None => "unresolved",
            };
            println!("{module}\t{host}\t{landed}");
        }
    }
    if trees {
        match sources::trees() {
            Ok((repository, declared)) => {
                for tree in declared {
                    let root = sources::reading_root(&tree, &repository);
                    let state = if root.is_dir() { "present" } else { "absent" };
                    println!("{}\t{}\t{state}", tree.id, sources::normalize(&root));
                }
            }
            Err(error) => {
                eprintln!("[lvpa-capability-panorama] FATAL: {error}");
                exit(3);
            }
        }
    }
}
