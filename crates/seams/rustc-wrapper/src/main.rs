use std::env;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, exit};

use lvpa_rustc_wrapper::{EDGE, edge_module, in_product, package_dir, product_root};

fn main() {
    let args: Vec<OsString> = env::args_os().skip(1).collect();
    let Some(program) = args.first().cloned() else {
        exit(1);
    };
    let rest: Vec<OsString> = args.iter().skip(1).cloned().collect();
    let edge = crate_root(&rest)
        .filter(|at| in_product(at))
        .and_then(|at| product_root(&at));
    let Some(root) = edge else {
        forward(&program, &rest, None);
        return;
    };
    let package = package_dir(&current_dir(), &root);
    let Some(module) = edge_module(out_dir(&rest).as_deref(), package.as_deref()) else {
        eprintln!("[lvpa-wrapper] {} stands built with no {}, and the crates of it read the faces of two providers through that one module", root.display(), EDGE);
        exit(93);
    };
    forward(&program, &rest, Some((&module, &root)));
}

fn forward(program: &OsString, rest: &[OsString], edge: Option<(&Path, &Path)>) {
    let mut command = Command::new(program);
    command.args(rest);
    if let Some((module, root)) = edge {
        command.args(["--extern", &format!("{EDGE}={}", module.display())]);
        command.args(["--cfg", &format!("lvpa_product=\"{}\"", root.to_string_lossy().replace('\\', "/"))]);
    }
    if let Some(code) = command.status().ok().and_then(|status| status.code()) {
        exit(code);
    }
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

/// The directory a build runs in: the source it names stands relative to it, and the card of that build states the crate.
fn current_dir() -> PathBuf {
    env::current_dir().map_or_else(|_| PathBuf::from("."), |at| canonical(&at))
}

fn canonical(at: &Path) -> PathBuf {
    std::fs::canonicalize(at).unwrap_or_else(|_| at.to_path_buf())
}

/// The directory the invocation writes its artefacts into, as the compiler of it was told.
fn out_dir(rest: &[OsString]) -> Option<PathBuf> {
    let mut held = rest.iter().filter_map(|arg| arg.to_str());
    while let Some(arg) = held.next() {
        if let Some(at) = arg.strip_prefix("--out-dir=") {
            return Some(PathBuf::from(at));
        }
        if arg == "--out-dir" {
            return held.next().map(PathBuf::from);
        }
    }
    None
}
