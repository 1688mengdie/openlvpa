use std::env;
use std::fs;
use std::path::Path;

fn main() {
    let said = env::var("LVPA_SEAMS").unwrap_or_default();
    let out = Path::new(&env::var("OUT_DIR").expect("cargo states OUT_DIR")).join("seams.rs");
    let said = if said.is_empty() { missing() } else { said };
    fs::write(&out, said).expect("the sites a build carries are stated beside the crate it carries them in");
    println!("cargo:rerun-if-env-changed=LVPA_SEAMS");
}

/// The card a build that carries no site reads: an empty table, and a stop before any crate of the product is handed over.
fn missing() -> String {
    "compile_error!(\"this build of the wrapper carries no site: the product's chain states them in LVPA_SEAMS, and a wrapper built outside it takes nothing over\");\n\npub static CARD: [(&str, &[Seam]); 0] = [];\n".to_string()
}
