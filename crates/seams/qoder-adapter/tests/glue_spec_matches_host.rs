//! Compares the glue specification committed under `resources/` against the host
//! functions this seam actually registers.
//!
//! # What the two sides are, and why neither can witness itself
//!
//! * The **specification** (`resources/qoder_auth_wasm_glue.json`) is generated
//!   from the embedded module's own import section by
//!   `examples/glue_spec.rs --emit`, and it is committed. It says what the
//!   module requires of a host glue: every field name, its param types and its
//!   result types.
//! * The **register side** is `wasm::registered_hosts()`, which installs the same
//!   registry the instance installs and reads each type back out of `wasmi`.
//!
//! A test that derived the specification and then checked the derivation against
//! itself would pass on any module whatsoever. Here the two sides come from
//! different files and different code paths, and each is compared to the other.
//!
//! # What these tests are for
//!
//! The seam previously carried a count check (`host_import_count_matches_module_imports`)
//! whose "registered" figure was literally `Module::new(...).imports().count()`,
//! so it compared a number with itself and could not fail. A host function whose
//! arity disagreed with the module's declaration therefore reached the
//! interpreter, where the mismatch surfaces as a trap -- `OutOfFuel` included --
//! rather than as a report. These tests put the comparison where it can fail:
//! against names, arities and types, all three.

use std::collections::BTreeSet;

use lvpa_qoder_adapter::glue_spec::{
    QODER_AUTH_WASM, derive_from_wasm, registered_hosts, to_json,
};

/// The specification the module declares, re-derived from the embedded bytes.
///
/// Every assertion below starts from the module rather than from the committed
/// artifact, so a stale artifact is caught by
/// `committed_artifact_matches_the_module_import_section` rather than silently
/// becoming the baseline for everything else.
fn declared() -> lvpa_qoder_adapter::glue_spec::GlueSpec {
    derive_from_wasm(QODER_AUTH_WASM).expect("the embedded module parses and declares host imports")
}

fn registered() -> Vec<lvpa_qoder_adapter::wasm::RegisteredHost> {
    registered_hosts().expect("the seam's host registry installs and can be read back")
}

/// Every declared import has a registered host function of the same name.
///
/// This is the first of the three readings. It fails on a missing registration,
/// and it also fails on a registration the module never asked for (below), which
/// is the shape a renamed registration takes.
#[test]
fn every_declared_import_is_registered_under_that_name() {
    let declared = declared();
    let registered = registered();
    let registered_names: BTreeSet<&str> =
        registered.iter().map(|host| host.field.as_str()).collect();

    let missing: Vec<&str> = declared
        .imports()
        .iter()
        .map(|import| import.field.as_str())
        .filter(|field| !registered_names.contains(field))
        .collect();
    assert!(
        missing.is_empty(),
        "the module declares imports this host does not register: {missing:?}"
    );

    let declared_names: BTreeSet<&str> = declared
        .imports()
        .iter()
        .map(|import| import.field.as_str())
        .collect();
    // The other direction: names this host registers that the module never asks
    // for as imports. An entry here is not automatically wrong -- the module also
    // *exports* functions the glue is expected to call back into, and those are
    // registered on the same linker -- so the reading is compared against the
    // module's export section rather than assumed to be a mistake.
    let surplus: Vec<&str> = registered_names
        .difference(&declared_names)
        .copied()
        .collect();
    let exported = exported_function_names();
    let unaccounted: Vec<&&str> = surplus
        .iter()
        .filter(|field| !exported.contains(**field))
        .collect();
    assert!(
        unaccounted.is_empty(),
        "this host registers functions the module neither imports nor exports: {unaccounted:?}; \
         a registration with no counterpart in the module is dead weight that no signature \
         check can catch"
    );
}

/// The names of the functions the module exports.
///
/// Used to explain a registration the module does not *import*: wasm-bindgen
/// emits glue entries for functions the module calls back into, and those appear
/// in the export section instead.
fn exported_function_names() -> BTreeSet<String> {
    let engine = wasmi::Engine::default();
    let module = wasmi::Module::new(&engine, QODER_AUTH_WASM).expect("the embedded module parses");
    module
        .exports()
        .filter(|export| matches!(export.ty(), wasmi::ExternType::Func(_)))
        .map(|export| export.name().to_string())
        .collect()
}

/// Arity: for every import, the number of parameters the module declares equals
/// the number the registered host function takes.
///
/// The expected arity is read from the specification, never written as a number
/// here: a literal would be a reading copied out of the current build, and would
/// keep passing after the build changed.
#[test]
fn every_registered_host_takes_the_declared_number_of_parameters() {
    let declared = declared();
    let registered = registered();

    let mut mismatches = Vec::new();
    for import in declared.imports() {
        let Some(host) = registered.iter().find(|host| host.field == import.field) else {
            // Reported by `every_declared_import_is_registered_under_that_name`;
            // skipped here so one defect does not read as two.
            continue;
        };
        if host.params.len() != import.params.len() {
            mismatches.push(format!(
                "{}: module declares {} param(s) {:?}, host registers {} param(s) {:?}",
                import.field,
                import.params.len(),
                import.params,
                host.params.len(),
                host.params
            ));
        }
    }
    assert!(
        mismatches.is_empty(),
        "host functions whose arity disagrees with the module's declaration:\n{}",
        mismatches.join("\n")
    );
}

/// Types: params and results must match position by position, not merely in
/// number.
///
/// An `i32` registered where the module declares `f64` takes the same number of
/// arguments and is just as wrong; under `wasmi` it surfaces as a trap inside the
/// interpreter, which is where the failure being investigated came from.
#[test]
fn every_registered_host_matches_the_declared_parameter_and_result_types() {
    let declared = declared();
    let registered = registered();

    let mut mismatches = Vec::new();
    for import in declared.imports() {
        let Some(host) = registered.iter().find(|host| host.field == import.field) else {
            continue;
        };
        if host.params != import.params {
            mismatches.push(format!(
                "{}: params module {:?} != host {:?}",
                import.field, import.params, host.params
            ));
        }
        if host.results != import.results {
            mismatches.push(format!(
                "{}: results module {:?} != host {:?}",
                import.field, import.results, host.results
            ));
        }
    }
    assert!(
        mismatches.is_empty(),
        "host functions whose signature disagrees with the module's declaration:\n{}",
        mismatches.join("\n")
    );
}

/// The committed artifact must still be the rendering of the embedded module.
///
/// This is the reading that catches a stale artifact: the generator was run once
/// and committed, and a later change to the module (an upstream CLI bump, a
/// re-extraction) would leave the artifact describing a module that is no longer
/// there. Comparing through the same renderer the generator uses means a
/// whitespace change is a difference too -- and it should be, because the
/// artifact is regenerated and committed rather than hand-edited.
#[test]
fn committed_artifact_matches_the_module_import_section() {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/resources/qoder_auth_wasm_glue.json"
    );
    let committed = std::fs::read_to_string(path)
        .unwrap_or_else(|error| panic!("cannot read the committed glue artifact {path}: {error}"));
    let recomputed = to_json(&declared());
    assert_eq!(
        committed, recomputed,
        "the committed glue artifact has drifted from the embedded module; regenerate it with \
         `cargo run -p lvpa-qoder-adapter --example glue_spec -- --emit`"
    );
}

/// The name list `registered_hosts` walks covers exactly what the registrar
/// installs.
///
/// `registered_hosts` reads types back by walking `REGISTERED_HOST_FIELDS`. If
/// that list held fewer names than the registrar installs, every comparison above
/// would silently pass over the functions it omits -- which is the shape of the
/// defect being fixed, one level down. Both numbers come from the registrar: the
/// first by installing it, the second from the count it reports.
#[test]
fn name_list_covers_every_registered_host() {
    let listed = lvpa_qoder_adapter::glue_spec::registry_field_count();
    let installed = lvpa_qoder_adapter::glue_spec::installed_host_count();
    assert_eq!(
        listed, installed,
        "the registry names {listed} host function(s) but installing it yields {installed}; \
         a host function missing from the name list is invisible to every signature comparison"
    );
}
