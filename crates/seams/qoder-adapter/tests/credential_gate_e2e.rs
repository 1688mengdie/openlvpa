//! The gate on the gate: a credential-less run must not read as a clean one.
//!
//! `src/wasm.rs` prints `UNDECIDED(credential)` when a gated assertion cannot
//! run, and its `credential_gate_roll_call` counts them. Neither proves the
//! mechanism itself works -- a marker constant that nothing emits and a roll-call
//! that always prints `satisfiable=8/8` would both look exactly like a correct
//! implementation from the source alone. This test drives the seam's own binary
//! twice with the credential deliberately removed and deliberately supplied, and
//! reads what the report actually says.
//!
//!   cargo test -p lvpa-qoder-adapter --test credential_gate_e2e -- --nocapture
//!
//! It needs no credential of its own and no network: the PAT it supplies is a
//! shape-only placeholder, and the PoC it drives never reaches the gateway (the
//! network transport lives in the host).
//!
//! Two ways this test can lie about itself, both hit while it was being written:
//!
//!   * the deps directory keeps one lib harness per build configuration, and
//!     picking the wrong one answers against a *stale* binary -- which reported a
//!     retired variable name that no longer exists in the tree, i.e. a green that
//!     described code nobody had;
//!   * `cargo test --test <this> --no-run` does not rebuild the lib harness, so
//!     an edit to `src/` is not in the binary this test then runs. Build both
//!     targets (`--lib --test credential_gate_e2e`) before reading a verdict --
//!     and touch the source first if the clock did not move.

use std::process::Command;

/// The seam's own test binary -- the same one the lib tests run in.
fn seam_test_binary() -> std::path::PathBuf {
    // `cargo test` builds every target of the crate into the same deps
    // directory, so the lib harness sits beside this integration test's own
    // executable.
    let current = std::env::current_exe().expect("the test harness knows its own path");
    let dir = current.parent().expect("the harness lives in a directory");
    let candidates: Vec<std::path::PathBuf> = std::fs::read_dir(dir)
        .expect("the deps directory is readable")
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
            let stem = name.strip_suffix(".exe").unwrap_or(name);
            // The lib harness carries the crate's own target name; this
            // integration test carries its own, so the prefix match cannot pick
            // this test's executable up instead. An `.rlib` shares the same
            // prefix, which is why the executable extension is required.
            stem.starts_with("lvpa_qoder_adapter-") && is_executable(path)
        })
        .collect();
    // The deps directory accumulates one harness per build configuration, and
    // the selection must be the one this run just built: a stale binary from an
    // earlier build answered an assertion against the *current* source and
    // reported a retired variable name that no longer exists anywhere in the
    // tree. Modification time is the only thing distinguishing them here, so it
    // is read explicitly rather than left to directory order.
    candidates
        .into_iter()
        .max_by_key(|path| {
            std::fs::metadata(path)
                .and_then(|meta| meta.modified())
                .ok()
        })
        .expect("the lib test harness is built beside this test")
}

/// Windows gives a test binary `.exe` and gives the `.rlib` beside it no
/// executable form at all; Unix marks the bit. Either way the question is
/// "could this be spawned", never "does the name look right" -- a name-shaped
/// test reported `%1 is not a valid Win32 application` on a `.rlib` that
/// happened to sort first.
fn is_executable(path: &std::path::Path) -> bool {
    if cfg!(windows) {
        return path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("exe"));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        return std::fs::metadata(path)
            .map(|m| m.permissions().mode() & 0o111 != 0)
            .unwrap_or(false);
    }
    #[cfg(not(unix))]
    true
}

/// Runs one test by name in the seam's binary with exactly the given credential
/// environment (everything else inherited), and returns the combined output.
///
/// `ignored` selects how the harness treats an `#[ignore`d] test. The roll-call
/// is `#[ignore`d] by design -- it is a report, not an assertion -- so reaching
/// it needs `--include-ignored`: plain `--ignored` *narrows* the selection to
/// ignored tests and is then applied to the name filter as well, which runs
/// nothing here and reports `running 0 tests`. The PoC is not ignored and is
/// reached without either flag.
fn run_gated(test_name: &str, credential: &[(&str, &str)], ignored: bool) -> String {
    let mut command = Command::new(seam_test_binary());
    if ignored {
        command.args([
            test_name,
            "--exact",
            "--include-ignored",
            "--nocapture",
            "--test-threads=1",
        ]);
    } else {
        command.args([test_name, "--exact", "--nocapture", "--test-threads=1"]);
    }
    // Start from a baseline with every variable this crate gates on removed, so
    // the caller's own shell cannot make the "absent" case pass by accident.
    for name in [
        "TAIJI_QODER_PAT",
        "TAIJI_QODER_MACHINE_ID",
        "TAIJI_QODER_MACHINE_TOKEN",
    ] {
        command.env_remove(name);
    }
    for (name, value) in credential {
        command.env(name, value);
    }
    // Capture into a file rather than a pipe. A test binary under `cargo test`
    // is a *console* program on Windows, and a console program handed a pipe may
    // write its stderr to either handle -- the same split this repo already hit
    // when a suite that was green under `--nocapture` printed its panic at the
    // end of the log, out of order. A file records what was written, in order.
    let log = std::env::temp_dir().join(format!(
        "lh170-credential-gate-{}-{}.log",
        std::process::id(),
        test_name.replace("::", "-")
    ));
    let file = std::fs::File::create(&log).expect("the capture file is creatable");
    command.stdin(std::process::Stdio::null());
    command.stdout(std::process::Stdio::from(
        file.try_clone().expect("the capture file is clonable"),
    ));
    command.stderr(std::process::Stdio::from(file));
    command.output().expect("the seam test binary runs");
    let report = std::fs::read_to_string(&log).expect("the capture file is readable");
    let _ = std::fs::remove_file(&log);
    report
}

const MARKER: &str = "UNDECIDED(credential)";

#[test]
fn absent_credential_reports_undecided_and_never_a_pass() {
    let report = run_gated(
        "wasm::tests::poc_real_gateway_model_list_with_wasm_signature",
        &[],
        false,
    );
    assert!(
        report.contains(MARKER),
        "a credential-less run must say the assertion was not made, got:\n{report}"
    );
    assert!(
        report.contains("TAIJI_QODER_PAT=absent")
            && report.contains("TAIJI_QODER_MACHINE_ID=absent"),
        "the report must name which credential is missing, got:\n{report}"
    );
    // Rust's own word for a test that returned without failing is "ok"; that is
    // exactly the reading this gate exists to keep apart from "asserted and
    // held". The assertion above is the real one; this pins the distinction in
    // the report rather than in the harness's vocabulary.
    assert!(
        !report.contains("asserted and held"),
        "the absent case must not claim the assertion held:\n{report}"
    );
}

#[test]
fn present_credential_reaches_the_wasm_signing_path() {
    // A shape-only PAT: the PoC signs a local request and never calls the
    // gateway, so no live credential and no network are needed here.
    let report = run_gated(
        "wasm::tests::poc_real_gateway_model_list_with_wasm_signature",
        &[
            ("TAIJI_QODER_PAT", "pt-shape-only-placeholder"),
            ("TAIJI_QODER_MACHINE_ID", "machine-id-test"),
        ],
        false,
    );
    // The gate's job ends where the assertion begins: with both variables
    // supplied the report must carry no absence marker, because the assertion
    // itself was made. Whether that assertion then holds is a different
    // question, with its own reading -- and today it does not (the wasm signing
    // chain traps on fuel exhaustion before it signs anything, see the crates'
    // handoff for LH-170). Pinning this test to "and it passed" would make the
    // credential gate go red for a defect that has nothing to do with
    // credentials, which is the same conflation this module exists to remove.
    assert!(
        !report.contains(MARKER),
        "with both variables supplied the assertion must actually be attempted, got:\n{report}"
    );
    assert!(
        report.contains("poc_real_gateway_model_list_with_wasm_signature"),
        "the run must name the assertion it attempted, got:\n{report}"
    );
}

#[test]
fn roll_call_counts_the_gated_set() {
    let report = run_gated("wasm::tests::credential_gate_roll_call", &[], true);
    assert!(
        report.contains("satisfiable=0/8"),
        "the roll-call must report every gated assertion as not satisfiable when no credential is set, got:\n{report}"
    );
    let report = run_gated(
        "wasm::tests::credential_gate_roll_call",
        &[
            ("TAIJI_QODER_PAT", "pt-shape-only-placeholder"),
            ("TAIJI_QODER_MACHINE_ID", "machine-id-test"),
        ],
        true,
    );
    assert!(
        report.contains("satisfiable=8/8"),
        "with the credential set every gated assertion must count as satisfiable, got:\n{report}"
    );
}
