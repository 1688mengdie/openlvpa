use std::env;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::exit;

use lvpa_rustc_wrapper::{forward, in_product, product_root, seams_applied, seams_of};

fn main() {
    let args: Vec<OsString> = env::args_os().skip(1).collect();
    let Some(program) = args.first().cloned() else {
        exit(1);
    };
    let rest: Vec<OsString> = args.iter().skip(1).cloned().collect();
    let held = crate_root(&rest)
        .filter(|at| in_product(at))
        .and_then(|at| product_root(&at).map(|root| (at, root)));
    let Some((root, product)) = held else {
        exit(forward(&program, &rest).unwrap_or(1));
    };
    let seams = seams_of(&root).unwrap_or(&[]);
    if seams.is_empty() {
        exit(forward(&program, &rest).unwrap_or(1));
    }
    if let Err(error) = seams_applied(&root, seams) {
        eprintln!("[lvpa-wrapper] {} stands handed over with no statement of it written: {error}", product.display());
        exit(93);
    }
    exit(forward(&program, &rest).unwrap_or(1));
}

/// The directory the source a compiler invocation was handed stands in: the last source it names, and its parent.
fn crate_root(rest: &[OsString]) -> Option<PathBuf> {
    let source = rest
        .iter()
        .rev()
        .filter_map(|arg| arg.to_str())
        .find(|arg| !arg.starts_with('-') && Path::new(arg).extension().is_some_and(|kind| kind == "rs"))?;
    let at = PathBuf::from(source);
    canonical(&at).parent().map(Path::to_path_buf)
}

fn canonical(at: &Path) -> PathBuf {
    std::fs::canonicalize(at).unwrap_or_else(|_| at.to_path_buf())
}
