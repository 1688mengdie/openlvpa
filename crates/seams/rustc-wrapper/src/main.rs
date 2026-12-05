use lvpa_rustc_wrapper::{edges, rewrite, sources};
use lvpa_shape::entrances;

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

    if args.len() == 1 && args[0] == SETTLE {
        edges::keep();
        return;
    }

    if args.len() == 1 && args[0] == ORDER {
        let stated = serde_json::to_string(&entrances()).expect("the entrance of every step is a name");
        print!("{stated}");
        return;
    }

    let real = args.first().cloned();
    let rest: Vec<String> = args.iter().skip(1).cloned().collect();
    let report = rewrite::apply(&mut args);
    let status = forward(real.as_deref(), rest.into_iter());
    rewrite::restore(&report);
    if let Some(code) = status {
        exit(code);
    }
}

fn forward(program: Option<&str>, rest: impl Iterator<Item = String>) -> Option<i32> {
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
        command.env(sources::RESOLVED_ENV, "");
    }
    command.status().ok().and_then(|status| status.code())
}

const SETTLE: &str = "--settle-member-edges";

const ORDER: &str = "--order";
