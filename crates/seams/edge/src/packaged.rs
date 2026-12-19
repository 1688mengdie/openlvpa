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

pub fn openalgo_interpreter(root: &Path) -> PathBuf {
    let runtime = root.join("python").join("current");
    if cfg!(target_os = "windows") {
        runtime.join("Scripts").join("python.exe")
    } else {
        runtime.join("bin").join("python3")
    }
}

fn openalgo_runtime_stands(root: &Path) -> bool {
    root.join("backend").join("app.py").is_file() && openalgo_interpreter(root).is_file()
}

pub fn openalgo_runtime_root(app_dir: &Path) -> Option<PathBuf> {
    std::iter::once(app_dir.to_path_buf())
        .chain(miniapp_bundle_dir(OPENALGO_ID))
        .find(|root| openalgo_runtime_stands(root))
}

pub fn land_openalgo_runtime(app_dir: &Path) -> std::io::Result<()> {
    if openalgo_runtime_stands(app_dir) {
        return Ok(());
    }
    let bundle = miniapp_bundle_dir(OPENALGO_ID).ok_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::NotFound,
            format!("OpenAlgo bundle stands at no resources/miniapps/{OPENALGO_ID}"),
        )
    })?;
    if !openalgo_runtime_stands(&bundle) {
        return Err(std::io::Error::new(
            std::io::ErrorKind::NotFound,
            format!(
                "OpenAlgo bundle at {} holds no backend/app.py with its python runtime",
                bundle.display()
            ),
        ));
    }
    for part in ["backend", "python"] {
        copy_tree(&bundle.join(part), &app_dir.join(part))?;
    }
    Ok(())
}

fn copy_tree(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let source = entry.path();
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_tree(&source, &target)?;
        } else {
            std::fs::copy(&source, &target)?;
        }
    }
    Ok(())
}

pub fn openalgo_env_script(port: u16) -> String {
    format!(
        "import utils.env_check as openalgo_env\nopenalgo_env.load_and_check_env_variables()\nopenalgo_env.update_env_values('.env', {{'FLASK_PORT': '{port}', 'FLASK_HOST_IP': '127.0.0.1', 'HOST_SERVER': 'http://127.0.0.1:{port}', 'CSP_FRAME_ANCESTORS': 'about:srcdoc https://miniapp-*.invalid', 'X_FRAME_OPTIONS': 'SAMEORIGIN'}})\n"
    )
}
