use std::path::{Path, PathBuf};

/// The directory every crate of the host stands under, from the root of the tree: the one place a crate of the product is
/// read at, and the place the crates this product adds stand beside.
pub const CRATES: [&str; 2] = ["src", "crates"];

/// The crate every crate of the product is built with, which carries the module of this product.
pub const EDGE: &str = "lvpa_edge";

pub fn normalize(path: &Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    let text = text.strip_prefix("//?/").unwrap_or(&text);
    let trimmed = text.trim_end_matches('/').to_string();
    if cfg!(windows) {
        trimmed.to_lowercase()
    } else {
        trimmed
    }
}

fn segments(at: &Path) -> Vec<String> {
    normalize(at).split('/').filter(|one| !one.is_empty()).map(str::to_string).collect()
}

/// Whether a crate a compiler invocation was handed stands in the product: a crate of it lies at `src/crates/<kind>/<name>`
/// below the root the host builds, which is where the host keeps every crate and where the crates this product adds stand.
pub fn in_product(crate_root: &Path) -> bool {
    let held = segments(crate_root);
    let at = held.windows(CRATES.len()).position(|one| one == CRATES);
    matches!(at, Some(index) if held.len() > index + CRATES.len() + 1)
}

/// The root of the product a crate stands in: the directory above the `src` the crates of it stand under.
pub fn product_root(crate_root: &Path) -> Option<PathBuf> {
    let held = segments(crate_root);
    let at = held.windows(CRATES.len()).position(|one| one == CRATES)?;
    if held.len() <= at + CRATES.len() + 1 {
        return None;
    }
    let mut root = String::new();
    for one in &held[..at] {
        root.push('/');
        root.push_str(one);
    }
    Some(PathBuf::from(if root.is_empty() { "/".to_string() } else { root }))
}

/// The one module a built edge is read through: the library the product carries for it, named as rustc names one.
pub fn edge_module(root: &Path, out_dir: Option<&Path>) -> Option<PathBuf> {
    let stated: Vec<PathBuf> = out_dir.map(Path::to_path_buf).into_iter().collect();
    let target = stated.iter().map(Path::to_path_buf).chain(["debug", "release"].into_iter().map(|profile| root.join("target").join(profile)));
    target.map(|at| at.join(format!("lib{EDGE}.rlib"))).find(|at| at.is_file())
}
