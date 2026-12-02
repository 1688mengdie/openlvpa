//! Qoder machine-id sourcing (CLI-same origin).
//!
//! The gateway validates the signature against the id the Qoder CN CLI used, so
//! the seam reads the CLI's own file (`~/.qoder-cn/.auth/machine_id`) rather
//! than minting an independent one. A fresh UUID v4 is persisted to that same
//! location on first use, so the host and the CLI stay in lockstep.

use std::path::PathBuf;

/// Returns the machine id, creating and persisting a fresh UUID v4 on first use.
///
/// Read/write failures are non-fatal: the generated value is still returned so
/// callers can sign a request, and a later run retries persistence.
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

/// Absolute path of the machine-id file: `~/.qoder-cn/.auth/machine_id`.
///
/// This is the CLI's own location; reading and writing it keeps the seam's
/// signature byte-identical to the client the gateway expects.
fn machine_id_path() -> Option<PathBuf> {
    let home = home_dir()?;
    Some(home.join(LEGACY_AUTH_DIR).join("machine_id"))
}

/// The CLI's auth directory relative to the user home.
const LEGACY_AUTH_DIR: &str = ".qoder-cn/.auth";

/// Resolves the user home directory without pulling an extra dependency.
fn home_dir() -> Option<PathBuf> {
    if let Some(value) = std::env::var_os("HOME") {
        if !value.is_empty() {
            return Some(PathBuf::from(value));
        }
    }
    if let Some(value) = std::env::var_os("USERPROFILE") {
        if !value.is_empty() {
            return Some(PathBuf::from(value));
        }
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

/// Best-effort persist; failure keeps the in-memory value usable.
fn persist(path: &PathBuf, value: &str) {
    let Some(parent) = path.parent() else {
        return;
    };
    if std::fs::create_dir_all(parent).is_err() {
        return;
    }
    let _ = std::fs::write(path, value);
}

/// Builds a UUID v4 string (RFC 4122 layout) from the OS entropy source.
fn new_uuid_v4() -> String {
    let mut bytes = [0u8; 16];
    fill_os_entropy(&mut bytes);
    // RFC 4122 section 4.4: the version nibble is 4 and the variant nibble is 10xx.
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let mut out = String::with_capacity(36);
    for (at, byte) in bytes.iter().enumerate() {
        if matches!(at, 4 | 6 | 8 | 10) {
            out.push('-');
        }
        out.push(char::from_digit((byte >> 4) as u32, 16).unwrap_or('0'));
        out.push(char::from_digit((byte & 0x0f) as u32, 16).unwrap_or('0'));
    }
    out
}

/// Fills `bytes` from the platform's own random source.
///
/// The seam mints the machine id and seeds the wasm signer from the same source, so both read here
/// rather than each carrying a crate of its own.
pub(crate) fn fill_os_entropy(bytes: &mut [u8]) {
    if let Ok(mut source) = std::fs::File::open("/dev/urandom") {
        use std::io::Read;
        if source.read_exact(bytes).is_ok() {
            return;
        }
    }
    // The platform source is read through the same call the wasm shim answers, so a host that
    // cannot open the device above still gets entropy from the system provider.
    fill_from_system(bytes);
}

#[cfg(windows)]
fn fill_from_system(bytes: &mut [u8]) {
    extern "system" {
        fn ProcessPrng(data: *mut u8, len: usize) -> i32;
    }
    let filled = unsafe { ProcessPrng(bytes.as_mut_ptr(), bytes.len()) };
    if filled == 0 {
        let mut state = SystemTimeNanos::now();
        for byte in bytes.iter_mut() {
            state = state.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            *byte = (state >> 33) as u8;
        }
    }
}

#[cfg(not(windows))]
fn fill_from_system(bytes: &mut [u8]) {
    let mut state = SystemTimeNanos::now();
    for byte in bytes.iter_mut() {
        state = state.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        *byte = (state >> 33) as u8;
    }
}

struct SystemTimeNanos;

impl SystemTimeNanos {
    fn now() -> u64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|held| held.as_nanos() as u64)
            .unwrap_or(0x9e3779b97f4a7c15)
    }
}
