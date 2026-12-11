use std::path::{Path, PathBuf};

use crate::util::errors::*;

/// The tree this package carries, read at the one place the product's own identity puts it: `data_namespace()` is the
/// directory name under the resources the executable stands beside, so no copy of that value stands here.
pub fn carried_resource_root() -> PathBuf {
    resource_root(openbitfun_services_core::product_identity::data_namespace())
}

fn resource_root(carried: &str) -> PathBuf {
    let Ok(exe) = std::env::current_exe() else {
        return PathBuf::from(carried);
    };
    let Some(exe_dir) = exe.parent() else {
        return PathBuf::from(carried);
    };
    let beside = exe_dir.join(carried);
    if beside.is_dir() {
        return beside;
    }
    if let Some(shared) = exe_dir.parent().map(|parent| parent.join(carried)) {
        if shared.is_dir() {
            return shared;
        }
    }
    beside
}

/// The whole of what this package carries, laid where this installation opens an app and resolves a runtime: every
/// directory of the carried root keeps its relative path below the user root, so `miniapps/<id>` and
/// `runtimes/<component>/current` are read back at the names their readers already use.
pub fn release_carried(from: &Path, into: &Path) -> OpenBitFunResult<()> {
    copy_tree(from, into)
}

fn copy_tree(from: &Path, into: &Path) -> OpenBitFunResult<()> {
    std::fs::create_dir_all(into)
        .map_err(|error: std::io::Error| OpenBitFunError::io(format!("create {} failed: {error}", into.display())))?;
    let entries = std::fs::read_dir(from)
        .map_err(|error: std::io::Error| OpenBitFunError::io(format!("read {} failed: {error}", from.display())))?;
    for entry in entries {
        let entry = entry
            .map_err(|error: std::io::Error| OpenBitFunError::io(format!("read {} failed: {error}", from.display())))?;
        let source = entry.path();
        let target = into.join(entry.file_name());
        let held = entry.metadata().map_err(|error: std::io::Error| {
            OpenBitFunError::io(format!("stat {} failed: {error}", source.display()))
        })?;
        if held.is_dir() {
            copy_tree(&source, &target)?;
            continue;
        }
        let landed = std::fs::metadata(&target).ok().is_some_and(|known: std::fs::Metadata| {
            known.len() == held.len() && std::fs::read(&source).ok() == std::fs::read(&target).ok()
        });
        if landed {
            continue;
        }
        std::fs::copy(&source, &target).map_err(|error: std::io::Error| {
            OpenBitFunError::io(format!(
                "copy {} to {} failed: {error}",
                source.display(),
                target.display()
            ))
        })?;
    }
    Ok(())
}
