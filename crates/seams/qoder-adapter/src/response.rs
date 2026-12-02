//! Qoder SSE envelope unfolding (the seam's response-side face).
//!
//! The Qoder CN gateway does not emit plain OpenAI frames. Each SSE frame is a
//! second envelope:
//!
//! ```text
//! data:{"headers":{...},"body":"{\"choices\":[...]}","statusCodeValue":200,"statusCode":"OK"}
//! ```
//!
//! where `body` is the OpenAI chunk the host's stream handler already knows how
//! to parse. The stream also ends with a `[DONE]` sentinel inside its own envelope
//! plus a trailing `event:finish` frame, both of which the host's OpenAI handler
//! would otherwise see as malformed data.
//!
//! Unfolding happens here rather than upstream so no host-side stream handler
//! needs a Qoder branch: the seam hands back ordinary OpenAI frames and every
//! other provider stays untouched.

use super::wasm::QoderWasm;

/// One unfolded frame: the payload the host's OpenAI handler expects, or a
/// control signal it already understands.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UnfoldedFrame {
    /// A plain OpenAI payload (`{"choices":[...]}`), ready to forward.
    Data(String),
    /// The terminal sentinel; the caller forwards it and then closes the stream.
    Done,
    /// A frame the host's handler has no use for (gateway bookkeeping such as
    /// `event:finish`); the caller drops it.
    Skip,
}

/// True when `line` looks like a Qoder envelope rather than a plain frame.
///
/// A Qoder envelope always carries `"statusCode"` alongside a string `body`;
/// plain OpenAI frames carry `"choices"` at the top level.
fn is_qoder_envelope(line: &str) -> bool {
    let Some(payload) = line.strip_prefix("data:") else {
        return false;
    };
    let payload = payload.trim();
    if !payload.starts_with('{') {
        return false;
    }
    payload.contains("\"statusCode\"") && payload.contains("\"body\"")
}

/// Unfolds one Qoder SSE frame into the payload the host's OpenAI handler wants.
///
/// Returns `None` when the input is not a Qoder envelope at all, letting a
/// caller pass the original line through unchanged.
pub fn unfold_frame(line: &str) -> Option<UnfoldedFrame> {
    let payload = line.strip_prefix("data:")?.trim();
    if !is_qoder_envelope(line) {
        return None;
    }
    let mut value: serde_json::Value = serde_json::from_str(payload).ok()?;
    // A non-2xx status means the gateway rejected the request; surface it as a
    // plain frame so the existing error path sees the gateway's own message.
    if let Some(status) = value.get("statusCodeValue").and_then(|v| v.as_u64()) {
        if !(200..300).contains(&status) {
            return Some(UnfoldedFrame::Data(payload.to_string()));
        }
    }
    let body = value.get_mut("body")?.take();
    if let Some(buffer) = body.as_array() {
        let mut sealed = Vec::with_capacity(buffer.len());
        for byte in buffer {
            sealed.push(byte.as_u64()? as u8);
        }
        // A signed inference answers its frames sealed, and the same wasm that sealed them is the
        // only thing that opens them. A frame the wasm cannot open is answered as it stands, so a
        // gateway change surfaces at the handler that already reports unreadable frames.
        let opened = String::from_utf8(sealed).ok()?;
        let decrypted = QoderWasm::instantiate()
            .and_then(|mut runtime| runtime.decrypt_server_response(&opened))
            .unwrap_or(opened);
        return unfold_plain(&decrypted);
    }
    let body = body.as_str()?;
    unfold_plain(body)
}

/// The frame a plaintext Qoder `body` states.
fn unfold_plain(body: &str) -> Option<UnfoldedFrame> {
    let body = body.trim();
    if body == "[DONE]" {
        return Some(UnfoldedFrame::Done);
    }
    if body.is_empty() {
        return Some(UnfoldedFrame::Skip);
    }
    Some(UnfoldedFrame::Data(format!("data:{body}")))
}
