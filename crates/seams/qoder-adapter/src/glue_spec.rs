use wasmi::core::ValueType;
use wasmi::{Config, Engine, ExternType, Module};

const EMBEDDED_WASM: &[u8] = include_bytes!("../resources/qoder_auth_wasm_bg.wasm");

pub const QODER_AUTH_WASM: &[u8] = EMBEDDED_WASM;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GlueImport {
    pub module: String,
    pub field: String,
    pub params: Vec<String>,
    pub results: Vec<String>,
}

impl GlueImport {
    
    pub fn arity(&self) -> usize {
        self.params.len()
    }
}

#[derive(Debug)]
pub enum SpecError {
    
    Parse(String),
    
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GlueSpec {
    
    imports: Vec<GlueImport>,
}

impl GlueSpec {
    pub fn imports(&self) -> &[GlueImport] {
        &self.imports
    }

    pub fn get(&self, module: &str, field: &str) -> Option<&GlueImport> {
        self.imports
            .iter()
            .find(|import| import.module == module && import.field == field)
    }

    pub fn module_names(&self) -> Vec<&str> {
        let mut names: Vec<&str> = self.imports.iter().map(|i| i.module.as_str()).collect();
        names.sort_unstable();
        names.dedup();
        names
    }
}

pub fn derive_from_wasm(wasm: &[u8]) -> Result<GlueSpec, SpecError> {
    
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
    
    imports.sort_by(|left, right| (&left.module, &left.field).cmp(&(&right.module, &right.field)));
    Ok(GlueSpec { imports })
}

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
