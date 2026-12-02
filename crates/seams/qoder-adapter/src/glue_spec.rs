//! The host-glue specification, derived from the module's own import section.
//!
//! The embedded module imports its host functions from a JavaScript glue file
//! that is not present in this repository. The reference that file would give
//! exists inside the artifact already: the module's **import section** names
//! every host function the glue must supply, together with that function's exact
//! wasm type.
//!
//! So the specification is *derived*, never written by hand:
//!
//!   * [`derive_from_wasm`] parses the import section and returns a
//!     [`GlueSpec`];
//!   * [`to_json`] renders it as `resources/qoder_auth_wasm_glue.json`.

use wasmi::core::ValueType;
use wasmi::{Config, Engine, ExternType, Module};

/// The bytes every derivation in this crate reads.
///
/// Named here rather than in `wasm.rs` so the specification and the running
/// instance are functions of one `include_bytes!` site: a second read of the
/// file could be left pointing at a different artifact by a later edit.
const EMBEDDED_WASM: &[u8] = include_bytes!("../resources/qoder_auth_wasm_bg.wasm");

/// The embedded module's bytes, shared with the interpreter that runs them.
pub const QODER_AUTH_WASM: &[u8] = EMBEDDED_WASM;

/// Every host function the seam's own registry installs, with the type `wasmi`
/// resolved for it.
///
/// The reading comes from `wasm::registered_hosts`, which installs the same
/// registry the instance installs and reads each type back from it.
pub fn registered_hosts() -> Option<Vec<crate::wasm::RegisteredHost>> {
    crate::wasm::registered_hosts()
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
    /// This is deliberately a *read* of `params`, never a stored number.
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
/// `ValueType` has no `Display`, so the mapping is written out here.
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

/// Renders a specification as the artifact's JSON text.
///
/// The shape is chosen to be read by a person: one import per block, one type
/// list per line. It is written by hand rather than through `serde` because the
/// library deliberately carries no serializer dependency for this.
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
/// Import names are `[A-Za-z0-9_.$]` in every wasm-bindgen build to date; the
/// escaping below covers the general case rather than only what is observed
/// today.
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
