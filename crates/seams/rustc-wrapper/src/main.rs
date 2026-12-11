use std::env;
use std::ffi::OsString;
use std::path::Path;
use std::process::{exit, Command};

use lvpa_rustc_wrapper::{apply, declaration, restore, LOCATED_ENV, MIRROR_ENV, REPOSITORY_ENV};

fn main() {
    let mut args: Vec<OsString> = env::args_os().skip(1).collect();
    let program = args.first().cloned();
    let rest: Vec<OsString> = args.iter().skip(1).cloned().collect();
    let mirror = env::var_os(MIRROR_ENV);
    let report = apply(&mut args);
    let status = forward(program, rest, mirror);
    restore(&report);
    if let Some(code) = status {
        exit(code);
    }
}

/// The compiler this pass forwards to, handed the tree facts the pass resolved: both runs read the one resolution this
/// process took rather than each searching for it again.
fn forward(program: Option<OsString>, rest: Vec<OsString>, mirror: Option<OsString>) -> Option<i32> {
    let program = program?;
    let mut command = Command::new(program);
    command.args(rest);
    let at = declaration();
    if at.is_file() {
        command.env(LOCATED_ENV, &at);
        command.env(REPOSITORY_ENV, at.parent().and_then(Path::parent).unwrap_or(Path::new("")));
    }
    if let Some(mirror) = mirror {
        command.env(MIRROR_ENV, mirror);
    }
    command.status().ok().and_then(|status| status.code())
}
