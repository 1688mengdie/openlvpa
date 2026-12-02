//! The wasm bytes the seam's runtime runs.
//!
//! The official Qoder CN CLI bundle embeds `qoder_auth_wasm_bg.wasm` and the seam signs requests by
//! running those same bytes. `include_bytes!` resolves relative to the file that names it, so the
//! one site that names the artifact decides which artifact is shipped.

/// The embedded module's bytes, shared with the interpreter that runs them.
pub(crate) const QODER_AUTH_WASM: &[u8] = include_bytes!("../resources/qoder_auth_wasm_bg.wasm");
