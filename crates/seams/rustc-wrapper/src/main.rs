use lvpa_rustc_wrapper::{edges, rewrite, sources};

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

    if args.first().is_some_and(|first| first == METADATA || first == MIRROR) {
        rewrite::stand_down_before_the_graph();
        rewrite::lay_every_seam();
        return;
    }

    if args.len() == 1 && (args[0] == LAND || args[0] == PUT_BACK) {
        edges::keep();
        return;
    }

    let real = args.first().cloned();
    let rest: Vec<String> = args.iter().skip(1).cloned().collect();
    let report = rewrite::apply(&mut args);
    for id in &report.rewrote {
        eprintln!("[lvpa-wrapper] seam applied: {id}");
    }
    let status = forward(real.as_deref(), rest.into_iter());
    rewrite::restore(&report);
    if let Some(code) = status {
        exit(code);
    }
}

fn forward(program: Option<&str>, rest: impl Iterator<Item = String>) -> Option<i32> {
    let mut command = Command::new(program?);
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
const METADATA: &str = "--entry-table";
const MIRROR: &str = "--held-seams";

const LAND: &str = "--land-card-edges";
const PUT_BACK: &str = "--put-back-the-cards";
