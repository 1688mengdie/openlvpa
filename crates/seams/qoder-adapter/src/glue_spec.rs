//! The host-glue specification, derived from the module's own import section.
//!
//! # What this module is for
//!
//! The embedded module imports its host functions from a JavaScript glue file
//! that is not present in this repository. The seam reproduces that glue in
//! Rust, and until now "reproduces it" meant "reproduces what the author
//! believed the glue does" -- there was no artifact to be wrong against. An
//! `OutOfFuel` trap that survived every inspection of the Rust side was the
//! bill for that gap.
//!
//! The reference does exist, and it is inside the artifact already: the module's
//! **import section** names every host function the glue must supply, together
//! with that function's exact wasm type. That is the same statement the upstream
//! `qoder_auth_wasm_bg.js` makes, in the one form that cannot disagree with what
//! the interpreter will actually demand at instantiation.
//!
//! So the specification is *derived*, never written by hand:
//!
//!   * [`derive_from_wasm`] parses the import section and returns a
//!     [`GlueSpec`];
//!   * [`to_json`] renders it as the committed artifact
//!     `resources/qoder_auth_wasm_glue.json`;
//!   * `examples/glue_spec.rs --emit` is the generation entry point, and the
//!     same example without `--emit` diffs the committed artifact against a
//!     fresh derivation.
//!
//! # Why the derivation and the comparison are separate
//!
//! If one test derived the specification and then compared it to itself, it
//! would pass on any module whatsoever and prove nothing. The artifact is a
//! committed file precisely so that the derivation (which reads the module) and
//! the comparison (which reads the artifact) can happen in different processes,
//! at different times, and be diffed.

use wasmi::core::ValueType;
use wasmi::{Config, Engine, ExternType, Module};

/// The bytes every derivation in this crate reads.
///
/// Named here rather than in `wasm.rs` for the reason this module exists: the
/// specification and the running instance must be functions of the same bytes,
/// and a single `include_bytes!` site is the only way to guarantee that. A
/// second read of the file could be left pointing at a different artifact by a
/// later edit and nothing would notice.
const EMBEDDED_WASM: &[u8] = include_bytes!("../resources/qoder_auth_wasm_bg.wasm");

/// The embedded module's bytes, shared with the interpreter that runs them.
pub const QODER_AUTH_WASM: &[u8] = EMBEDDED_WASM;

/// Every host function the seam's own registry installs, with the type `wasmi`
/// resolved for it.
///
/// The reading comes from `wasm::registered_hosts`, which installs the same
/// registry the instance installs and reads each type back from it. Re-exported
/// here so a comparison can name both sides from one module and neither side can
/// be substituted for the other.
pub fn registered_hosts() -> Option<Vec<crate::wasm::RegisteredHost>> {
    crate::wasm::registered_hosts()
}

/// How many host functions the name list holds.
///
/// One of the two halves of the coverage comparison; the other is
/// [`installed_host_count`]. Both are reads of the registrar, so a disagreement
/// means the registrar and its name list have drifted apart, not that a constant
/// was mistyped.
pub fn registry_field_count() -> usize {
    crate::wasm::registry_field_count()
}

/// How many host functions actually get installed on a `Linker`.
///
/// Counted from the linker's own rendering of the definitions it holds -- the
/// same rendering the type reads come from -- so it is the registrar's output
/// rather than a restatement of it.
pub fn installed_host_count() -> usize {
    crate::wasm::installed_host_count()
}

/// One host function the module requires the glue to supply.
///
/// `module` and `field` are the import's two names as the module spells them;
/// `params` and `results` are its wasm param/result types in declaration order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GlueImport {
    pub module: String,
    pub field: String,
    pub params: Vec<String>,
    pub results: Vec<String>,
}

impl GlueImport {
    /// The arity the import section declares for this function.
    ///
    /// This is deliberately a *read* of `params`, never a stored number: a
    /// checker that wanted to assert a fixed arity would be hardcoding the very
    /// reading it is supposed to obtain.
    pub fn arity(&self) -> usize {
        self.params.len()
    }
}

/// Why a module's import section could not be turned into a specification.
#[derive(Debug)]
pub enum SpecError {
    /// The bytes are not a well-formed wasm module.
    Parse(String),
    /// The section contains an imported item that is not a function.
    ///
    /// The glue specification is a statement about functions; an imported
    /// memory/table/global would mean the host contract has grown a second kind
    /// of obligation, and silently dropping it would make the artifact describe
    /// less than the module demands.
    NotAFunction { module: String, field: String },
}

impl std::fmt::Display for SpecError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Parse(message) => write!(formatter, "module does not parse: {message}"),
            Self::NotAFunction { module, field } => {
                write!(formatter, "{module}::{field} is an imported non-function")
            }
        }
    }
}

impl std::error::Error for SpecError {}

/// Every host function the module declares, in import-section order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GlueSpec {
    /// The module-name/field-name pairs, sorted, deduplicated.
    imports: Vec<GlueImport>,
}

impl GlueSpec {
    pub fn imports(&self) -> &[GlueImport] {
        &self.imports
    }

    /// The lookup key the artifact and the host registry are both indexed by.
    pub fn get(&self, module: &str, field: &str) -> Option<&GlueImport> {
        self.imports
            .iter()
            .find(|import| import.module == module && import.field == field)
    }

    /// The distinct module names the imports come from.
    pub fn module_names(&self) -> Vec<&str> {
        let mut names: Vec<&str> = self.imports.iter().map(|i| i.module.as_str()).collect();
        names.sort_unstable();
        names.dedup();
        names
    }
}

/// Parses `wasm` and returns the host-glue specification its import section
/// declares.
pub fn derive_from_wasm(wasm: &[u8]) -> Result<GlueSpec, SpecError> {
    // A default configuration: the specification is a property of the bytes, and
    // an engine setting that changed what the parser accepts would make the
    // artifact depend on the host's tuning rather than on the module.
    let engine = Engine::new(&Config::default());
    let module = Module::new(&engine, wasm).map_err(|error| SpecError::Parse(error.to_string()))?;

    let mut imports = Vec::new();
    for import in module.imports() {
        let module_name = import.module().to_string();
        let field_name = import.name().to_string();
        let ExternType::Func(func_type) = import.ty() else {
            return Err(SpecError::NotAFunction {
                module: module_name,
                field: field_name,
            });
        };
        imports.push(GlueImport {
            module: module_name,
            field: field_name,
            params: func_type
                .params()
                .iter()
                .copied()
                .map(render_val_type)
                .collect(),
            results: func_type
                .results()
                .iter()
                .copied()
                .map(render_val_type)
                .collect(),
        });
    }
    // Import-section order is already deterministic, but sorting makes the
    // artifact diff-friendly: an upstream reorder must not look like a change.
    imports.sort_by(|left, right| (&left.module, &left.field).cmp(&(&right.module, &right.field)));
    Ok(GlueSpec { imports })
}

/// The wasm type spelling used in the artifact.
///
/// The WebAssembly text-format spelling is used (`i32`/`i64`/`f32`/`f64`/
/// `funcref`/`externref`) rather than `wasmi`'s Rust variant names, because the
/// artifact is a statement about the module and has to stay readable to anyone
/// who knows wasm but not this crate's chosen interpreter. `wasmi`'s
/// `ValueType` has no `Display`, so the mapping is written out here -- and it is
/// exhaustive, so a new variant upstream is a compile error here rather than a
/// silent fallthrough to a wrong name.
fn render_val_type(value_type: ValueType) -> String {
    match value_type {
        ValueType::I32 => "i32",
        ValueType::I64 => "i64",
        ValueType::F32 => "f32",
        ValueType::F64 => "f64",
        ValueType::FuncRef => "funcref",
        ValueType::ExternRef => "externref",
    }
    .to_string()
}

/// Renders a specification as the committed artifact's JSON text.
///
/// The shape is chosen to be read by a person when it disagrees with something:
/// one import per block, one type list per line. It is written by hand rather
/// than through `serde` because the library deliberately carries no serializer
/// dependency for this -- the artifact is the only JSON the seam itself emits,
/// and `serde_json` already arrives through callers that need it for the wasm's
/// own payloads, which is a different job.
pub fn to_json(spec: &GlueSpec) -> String {
    let mut json = String::from("{\n  \"imports\": [\n");
    for (index, import) in spec.imports.iter().enumerate() {
        json.push_str("    {\n");
        json.push_str(&format!(
            "      \"module\": {},\n",
            json_string(&import.module)
        ));
        json.push_str(&format!(
            "      \"field\": {},\n",
            json_string(&import.field)
        ));
        json.push_str(&format!(
            "      \"params\": {},\n",
            json_string_array(&import.params)
        ));
        json.push_str(&format!(
            "      \"results\": {}\n",
            json_string_array(&import.results)
        ));
        json.push_str("    }");
        if index + 1 < spec.imports.len() {
            json.push(',');
        }
        json.push('\n');
    }
    json.push_str("  ]\n}\n");
    json
}

fn json_string_array(items: &[String]) -> String {
    let rendered: Vec<String> = items.iter().map(|item| json_string(item)).collect();
    format!("[{}]", rendered.join(", "))
}

/// A JSON string literal, quoted and escaped.
///
/// Import names are `[A-Za-z0-9_.$]` in every wasm-bindgen build to date, so the
/// escaping below covers the general case rather than only what is observed
/// today: an artifact that broke on a future name would be a silent gap.
fn json_string(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for character in text.chars() {
        match character {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The module under version control yields a non-empty specification whose
    /// imports all come from one glue module.
    ///
    /// This asserts a property of the *derivation*, not of a count: a hand-set
    /// number here would be a reading copied from the current build.
    #[test]
    fn derivation_reads_a_non_empty_specification_from_the_embedded_module() {
        let spec = derive_from_wasm(QODER_AUTH_WASM).expect("embedded module parses");
        assert!(
            !spec.imports().is_empty(),
            "the module declares host imports, so the derived specification is not empty"
        );
        let modules = spec.module_names();
        assert_eq!(
            modules.len(),
            1,
            "every host import comes from one glue module, got {modules:?}"
        );
    }

    /// A byte string that is not a wasm module is reported as such rather than
    /// silently yielding an empty specification -- an empty spec would compare
    /// equal to an empty host registry and read as agreement.
    #[test]
    fn unparseable_input_is_an_error_not_an_empty_specification() {
        let outcome = derive_from_wasm(b"not a wasm module");
        assert!(
            matches!(outcome, Err(SpecError::Parse(_))),
            "garbage input must be a parse error, got {outcome:?}"
        );
    }

    /// Rendering is a function of the specification: two derivations of the same
    /// bytes render byte-identically, which is what makes the committed artifact
    /// diffable rather than merely present.
    #[test]
    fn rendering_is_deterministic() {
        let first = derive_from_wasm(QODER_AUTH_WASM).expect("embedded module parses");
        let second = derive_from_wasm(QODER_AUTH_WASM).expect("embedded module parses");
        assert_eq!(to_json(&first), to_json(&second));
    }
}
