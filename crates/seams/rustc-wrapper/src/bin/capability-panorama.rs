use lvpa_rustc_wrapper::rules;
use lvpa_rustc_wrapper::sources;

use std::process::exit;

fn coverage_of(crate_root: &str) -> String {
    match rules::cover(crate_root) {
        rules::Coverage::Claimed(spec) => spec
            .rules
            .iter()
            .map(|rule| {
                format!(
                    "{}\t{}\t{}",
                    spec.package,
                    rule.reported_id(spec.source_tree),
                    rule.file
                )
            })
            .collect::<Vec<String>>()
            .join("\n"),
        rules::Coverage::Orphan(spec) => format!("{}\torphan\t{}", spec.package, spec.source_tree),
        rules::Coverage::Ruleless(spec) => format!("{}\truleless\t{}", spec.package, spec.source_tree),
        rules::Coverage::ForSeams(spec) => format!("{}\tseams\t{}", spec.package, spec.source_tree),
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
        [one] if !one.starts_with('-') => println!("{}", coverage_of(one)),
        _ => {
            eprintln!(
                "[lvpa-capability-panorama] FATAL: name `--root`, or the crate root whose coverage this reads"
            );
            exit(2);
        }
    }
}
