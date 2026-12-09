use lvpa_rustc_wrapper::{rewrite, sources};

use std::env;
use std::process::{exit, Command};

fn main() {
    let mut args: Vec<String> = env::args().skip(1).collect();

    if let Some(root) = sources::workspace_root() {
        let declaration = root.join(sources::DECLARATION_RELATIVE);
        if declaration.is_file() {
            env::set_var(sources::DECLARATION_ENV, &declaration);
        }
        env::set_var(sources::REPOSITORY_ENV, &root);
        sources::state_the_root_beside_the_binary(&root);
    }

    let real = args.first().cloned();
    let rest: Vec<String> = args.iter().skip(1).cloned().collect();
    let mirror = env::var_os(sources::MIRROR_ENV);
    let report = rewrite::apply(&mut args);
    let status = forward(real.as_deref(), rest.into_iter(), mirror);
    rewrite::restore(&report);
    if let Some(code) = status {
        exit(code);
    }
}

fn forward(program: Option<&str>, rest: impl Iterator<Item = String>, mirror: Option<std::ffi::OsString>) -> Option<i32> {
    let Some(program) = program else {
        return None;
    };
    let mut command = Command::new(program);
    command.args(rest);
    if let Some(root) = sources::workspace_root() {
        let declaration = root.join(sources::DECLARATION_RELATIVE);
        if declaration.is_file() {
            command.env(sources::DECLARATION_ENV, declaration);
        }
        command.env(sources::REPOSITORY_ENV, root);
    }
    if let Some(mirror) = mirror {
        command.env(sources::MIRROR_ENV, mirror);
    }
    command.status().ok().and_then(|status| status.code())
}
