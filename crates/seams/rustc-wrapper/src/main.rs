mod guard;

use lvpa_rustc_wrapper::{edges, rewrite};

use std::env;
use std::process::{exit, Command, Stdio};

fn main() {
    let mut args: Vec<String> = env::args().skip(1).collect();

    if let Some(root) = lvpa_rustc_wrapper::sources::workspace_root() {
        let declaration = root.join(lvpa_rustc_wrapper::sources::DECLARATION_RELATIVE);
        if declaration.is_file() {
            env::set_var(lvpa_rustc_wrapper::sources::DECLARATION_ENV, &declaration);
        }
        env::set_var(lvpa_rustc_wrapper::sources::REPOSITORY_ENV, &root);
        lvpa_rustc_wrapper::sources::state_the_root_beside_the_binary(&root);
    }

    if args.len() == 1 && args[0] == SETTLE {
        edges::keep();
        return;
    }

    let answered = args.first().is_some_and(|first| first == METADATA || first == MIRROR);
    if answered {
        rewrite::stand_down_before_the_graph();
        rewrite::lay_every_seam();
        return;
    }

    if args.len() == 1 && args[0] == LAND {
        edges::keep();
        return;
    }

    if args.len() == 1 && args[0] == PUT_BACK {
        edges::put_back();
        return;
    }

    if !guard::compiler_invocation(&args) {
        let root = root_now();
        let child = std::thread::spawn(move || {
            let args = std::env::args().skip(1).collect::<Vec<String>>();
            if args.is_empty() {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidInput,
                    "no command to forward",
                ));
            }
            let mut launched = Command::new(&args[0]);
            launched
                .args(args.iter().skip(1))
                .env_remove(guard::SENTINEL)
                .stdin(Stdio::inherit())
                .stdout(Stdio::inherit())
                .stderr(Stdio::inherit());
            if let Some(root) = &root {
                let declaration = root.join(lvpa_rustc_wrapper::sources::DECLARATION_RELATIVE);
                if declaration.is_file() {
                    launched.env(lvpa_rustc_wrapper::sources::DECLARATION_ENV, declaration);
                }
                launched.env(lvpa_rustc_wrapper::sources::REPOSITORY_ENV, root);
                launched.env(lvpa_rustc_wrapper::sources::RESOLVED_ENV, "");
            }
            let status = launched.status();
            status
        })
        .join();
        let code = match child {
            Ok(Ok(status)) => status.code().unwrap_or(1),
            Ok(Err(error)) => {
                eprintln!("[lvpa-wrapper] FATAL: could not start the command {:?}: {error}", args[0]);
                96
            }
            Err(_) => {
                eprintln!("[lvpa-wrapper] FATAL: the forwarded command could not be joined");
                96
            }
        };
        exit(code);
    }

    if guard::wrapper_disabled() {
        let real = guard::take_real_compiler(&mut args);
        exit(run(&real, &mut args, true));
    }

    guard::reject_reentry();
    let real_compiler = guard::take_real_compiler(&mut args);

    exit(run(&real_compiler, &mut args, false));
}

fn run(real_compiler: &str, args: &mut Vec<String>, passthrough: bool) -> i32 {
    if passthrough {
        return spawn(real_compiler, args);
    }

    let report = rewrite::apply(args);

    for id in &report.rewrote {
        eprintln!("[lvpa-wrapper] seam applied: {id}");
    }
    for miss in &report.misses {
        eprintln!(
            "[lvpa-wrapper] FATAL: the rule {} in {} / {} did not resolve against the tree it is written for, so \
             the covered crate would compile as upstream with its seam absent.",
            miss.rule_id, miss.crate_path, miss.file
        );
    }
    for id in &report.abandoned {
        eprintln!("[lvpa-wrapper] FATAL: the seam {id} was abandoned because a precondition was unmet.");
    }
    for gate in &report.gates {
        eprintln!(
            "[lvpa-wrapper] FATAL: seam gate {}: the rule table's declarations did not resolve on this \
             pass ({}), so the covered crate would compile as upstream with its seam absent.",
            gate.declaration, gate.detail
        );
    }

    if report.broke_its_seam() {
        eprintln!(
            "[lvpa-wrapper] FATAL: the seams this pass covers did not land as declared, so the assembly \
             would compile as upstream with them absent. Nothing reached the compiler and no build output \
             was written for this crate."
        );
        rewrite::restore(&report);
        return SEAM_BROKEN;
    }
    let status = spawn(real_compiler, args);

    rewrite::restore(&report);

    status
}
fn root_now() -> Option<std::path::PathBuf> {
    lvpa_rustc_wrapper::sources::workspace_root()
}

fn spawn(real_compiler: &str, args: &[String]) -> i32 {
    let mut command = Command::new(real_compiler);
    command.args(args.iter()).env(guard::SENTINEL, "1");
    if let Some(root) = root_now() {
        let declaration = root.join(lvpa_rustc_wrapper::sources::DECLARATION_RELATIVE);
        if declaration.is_file() {
            command.env(lvpa_rustc_wrapper::sources::DECLARATION_ENV, declaration);
        }
        command.env(lvpa_rustc_wrapper::sources::REPOSITORY_ENV, root);
        command.env(lvpa_rustc_wrapper::sources::RESOLVED_ENV, "");
    }
    match command.status() {
        Ok(status) => status.code().unwrap_or(1),
        Err(error) => {
            eprintln!("[lvpa-wrapper] FATAL: could not execute {real_compiler}: {error}");
            96
        }
    }
}

const SEAM_BROKEN: i32 = 92;

const SETTLE: &str = "--settle-member-edges";
const METADATA: &str = "--entry-table";
const MIRROR: &str = "--held-seams";

const LAND: &str = "--land-card-edges";
const PUT_BACK: &str = "--put-back-the-cards";
