use lvpa_rustc_wrapper::rules;
use lvpa_rustc_wrapper::sources;

use std::path::Path;
use std::process::exit;

fn named_at(crate_root: &str) -> bool {
    let crate_root = sources::normalize(Path::new(crate_root));
    rules::registered()
        .into_iter()
        .any(|spec| rules::declared_root(spec).as_deref() == Some(&crate_root))
}

fn notes_of(spec: &'static rules::CrateSpec) -> Vec<String> {
    spec.rules
        .iter()
        .map(|rule| format!("{}\t{}\t{}", spec.package, rule.reported_id(spec.source_tree), rule.file))
        .collect()
}

fn coverage_of(crate_root: &str) -> String {
    match rules::cover(crate_root) {
        rules::Coverage::Claimed(spec) => notes_of(spec).join("\n"),
        rules::Coverage::ForSeams(spec) => notes_of(spec).join("\n"),
        rules::Coverage::Orphan => format!("{crate_root}\torphan\t"),
        rules::Coverage::Ruleless => format!("{crate_root}\truleless\t"),
        rules::Coverage::Absorbed => format!("{crate_root}\tabsorbed\t"),
        rules::Coverage::Uncovered => format!("{crate_root}\tuncovered\t"),
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.as_slice() {
        [one] if one == "--root" => match sources::workspace_root() {
            Some(root) => println!("{}", sources::normalize(&root)),
            None => {
                eprintln!("[lvpa-capability-panorama] FATAL: the workspace root could not be resolved");
                exit(3);
            }
        },
        [one] if !one.starts_with('-') => {
            let one = one.clone();
            match named_at(&one) {
                true => println!("{}", coverage_of(&one)),
                false => println!("{one}\tabsorbed\t"),
            }
        }
        _ => {
            eprintln!(
                "[lvpa-capability-panorama] FATAL: name `--root`, or the crate root whose coverage this reads"
            );
            exit(2);
        }
    }
}
