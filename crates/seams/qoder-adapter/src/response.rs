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
//! to parse. The stream also ends with a `[DONE]` sentinel inside its own
//! envelope plus a trailing `event:finish` frame, both of which the host's
//! OpenAI handler would otherwise see as malformed data.
//!
//! Unfolding happens here rather than upstream so no host-side stream handler
//! needs a Qoder branch: the seam hands back ordinary OpenAI frames and every
//! other provider stays untouched.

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
pub fn is_qoder_envelope(line: &str) -> bool {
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
    let value: serde_json::Value = serde_json::from_str(payload).ok()?;
    // A non-2xx status means the gateway rejected the request; surface it as a
    // plain frame so the existing error path sees the gateway's own message.
    if let Some(status) = value.get("statusCodeValue").and_then(|v| v.as_u64())
        && !(200..300).contains(&status)
    {
        return Some(UnfoldedFrame::Data(payload.to_string()));
    }
    let body = value.get("body").and_then(|v| v.as_str())?;
    let body = body.trim();
    if body == "[DONE]" {
        return Some(UnfoldedFrame::Done);
    }
    if body.is_empty() {
        return Some(UnfoldedFrame::Skip);
    }
    Some(UnfoldedFrame::Data(format!("data:{body}")))
}

/// One frame the host hands its stream handler on in place of the envelope it received: the OpenAI payload as the frame's
/// `data`, under a name this crate states.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnfoldedPayload {
    pub data: String,
}

/// The frame carrying `data`, which is the gateway's own `event` name with the OpenAI payload under it.
pub fn unfolded_frame(data: String) -> UnfoldedPayload {
    UnfoldedPayload { data }
}
