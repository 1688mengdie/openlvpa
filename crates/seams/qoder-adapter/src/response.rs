#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UnfoldedFrame {
    Data(String),
    Done,
    Skip,
}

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

pub fn unfold_frame(line: &str) -> Option<UnfoldedFrame> {
    if !is_qoder_envelope(line) {
        return None;
    }
    let payload = line.strip_prefix("data:")?.trim();
    let value: serde_json::Value = serde_json::from_str(payload).ok()?;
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
    Some(UnfoldedFrame::Data(body.to_string()))
}
