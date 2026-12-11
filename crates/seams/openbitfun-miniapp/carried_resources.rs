use std::path::{Path, PathBuf};

use crate::util::errors::*;

use super::MINIAPPS_DIR;

pub fn packaged_resource_root() -> PathBuf {
    let Ok(exe) = std::env::current_exe() else {
        return PathBuf::from(MINIAPPS_DIR);
    };
    let Some(exe_dir) = exe.parent() else {
        return PathBuf::from(MINIAPPS_DIR);
    };
    let beside = exe_dir.join(MINIAPPS_DIR);
    if beside.is_dir() {
        return beside;
    }
    if let Some(shared) = exe_dir.parent().map(|parent| parent.join(MINIAPPS_DIR)) {
        if shared.is_dir() {
            return shared;
        }
    }
    beside
}

/// The whole of what this package carries, laid where the installation reads it back: every directory the release
/// writes below the carried root keeps its name below the user root, so the interpreter a managed runtime resolves
/// and the app directories `PathManager` opens are one layout, written once.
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
