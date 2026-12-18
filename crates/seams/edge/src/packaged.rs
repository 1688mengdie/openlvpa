use std::path::{Path, PathBuf};

use openbitfun_product_domains::miniapp::builtin::BuiltinMiniAppBundle;

pub const OPENALGO_ID: &str = "openalgo";

pub static OPENALGO_BUNDLE: BuiltinMiniAppBundle = BuiltinMiniAppBundle {
    id: OPENALGO_ID,
    version: 1,
    meta_json: include_str!("../assets/openalgo/meta.json"),
    html: include_str!("../assets/openalgo/index.html"),
    css: include_str!("../assets/openalgo/style.css"),
    ui_js: include_str!("../assets/openalgo/ui.js"),
    worker_js: include_str!("../assets/openalgo/worker.js"),
    esm_dependencies_json: "[]",
};

pub fn miniapp_bundle_dir(app_id: &str) -> Option<PathBuf> {
    let relative = Path::new("resources").join("miniapps").join(app_id);
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            candidates.push(exe_dir.join(&relative));
            if let Some(parent) = exe_dir.parent() {
                candidates.push(parent.join("Resources").join(&relative));
                if let Some(name) = exe.file_name().and_then(|name| name.to_str()) {
                    candidates.push(parent.join("lib").join(name).join(&relative));
                    candidates.push(parent.join("share").join(name).join(&relative));
                }
            }
        }
    }
    candidates.extend(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .ancestors()
            .map(|root| root.join(&relative)),
    );
    candidates.into_iter().find(|path| path.is_dir())
}
