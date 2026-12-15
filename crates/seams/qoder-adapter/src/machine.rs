use std::path::PathBuf;

pub fn qoder_machine_id() -> String {
    let Some(path) = machine_id_path() else {
        return new_uuid_v4();
    };
    if let Ok(existing) = std::fs::read_to_string(&path) {
        let trimmed = existing.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    let generated = new_uuid_v4();
    persist(&path, &generated);
    generated
}

pub(crate) fn machine_id_path() -> Option<PathBuf> {
    let home = home_dir()?;
    Some(home.join(LEGACY_AUTH_DIR).join("machine_id"))
}

const LEGACY_AUTH_DIR: &str = ".qoder-cn/.auth";

fn home_dir() -> Option<PathBuf> {
    if let Some(value) = std::env::var_os("HOME")
        && !value.is_empty()
    {
        return Some(PathBuf::from(value));
    }
    if let Some(value) = std::env::var_os("USERPROFILE")
        && !value.is_empty()
    {
        return Some(PathBuf::from(value));
    }
    let drive = std::env::var_os("HOMEDRIVE")?;
    let path = std::env::var_os("HOMEPATH")?;
    if drive.is_empty() || path.is_empty() {
        return None;
    }
    let mut home = PathBuf::from(drive);
    home.push(path);
    Some(home)
}

fn persist(path: &PathBuf, value: &str) {
    let Some(parent) = path.parent() else {
        return;
    };
    if std::fs::create_dir_all(parent).is_err() {
        return;
    }
    let _ = std::fs::write(path, value);
}

fn new_uuid_v4() -> String {
    let mut bytes = [0u8; 16];
    fill_random(&mut bytes);
    
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    format!(
        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        bytes[0],
        bytes[1],
        bytes[2],
        bytes[3],
        bytes[4],
        bytes[5],
        bytes[6],
        bytes[7],
        bytes[8],
        bytes[9],
        bytes[10],
        bytes[11],
        bytes[12],
        bytes[13],
        bytes[14],
        bytes[15]
    )
}

fn fill_random(bytes: &mut [u8]) {
    if getrandom::getrandom(bytes).is_err() {
        fill_random_fallback(bytes);
    }
}

fn fill_random_fallback(bytes: &mut [u8]) {
    use std::hash::{Hash, Hasher};
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
        .hash(&mut hasher);
    std::process::id().hash(&mut hasher);
    let mut seed = hasher.finish();
    for slot in bytes.iter_mut() {
        seed = seed
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        *slot = (seed >> 33) as u8;
    }
}
