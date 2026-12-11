use std::path::{Path, PathBuf};

use crate::rewrite::Seam;

/// The directory every crate of the host stands under, from the root of the tree: the one place a crate of the product is
/// read at, and the place the crates this product adds stand beside.
pub const CRATES: [&str; 2] = ["src", "crates"];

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

/// The sites the crate standing at `crate_root` carries, when it is one this build takes over.
pub fn seams_of(crate_root: &Path) -> Option<&'static [Seam]> {
    let held = segments(crate_root);
    let at = held.windows(CRATES.len()).position(|one| one == CRATES)?;
    let crate_id = held.get(at + CRATES.len() + 1..)?.join("/");
    CARD
        .iter()
        .find(|(id, _)| id == &crate_id)
        .map(|(_, sites)| *sites)
}

/// The card the pass that builds this crate hands it: one row per crate of the product, its sites, and the body each site
/// is answered by. A build that carries no card takes nothing over, and stops rather than handing a crate of the product
/// over unread.
include!(concat!(env!("OUT_DIR"), "/seams.rs"));
