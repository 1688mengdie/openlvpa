#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UnfoldedFrame {
    Data(String),
    Done,
    Skip,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QueueRetryHint {
    pub retry_after_seconds: u64,
    pub model_key: Option<String>,
}

pub fn queue_retry_hint(line: &str) -> Option<QueueRetryHint> {
    let payload = line.strip_prefix("data:")?.trim();
    if !payload.starts_with('{') {
        return None;
    }
    let outer: serde_json::Value = serde_json::from_str(payload).ok()?;
    let status = outer.get("statusCodeValue").and_then(|v| v.as_u64())?;
    if (200..300).contains(&status) {
        return None;
    }
    let mut candidate = outer
        .get("body")
        .or_else(|| outer.get("message"))
        .cloned()
        .unwrap_or(serde_json::Value::Null);
    for _ in 0..6 {
        if let Some(retry) = candidate.get("retryAfterSeconds").and_then(|v| v.as_u64()) {
            return Some(QueueRetryHint {
                retry_after_seconds: retry,
                model_key: candidate
                    .get("modelKey")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
            });
        }
        let text = candidate.as_str()?;
        let parsed = serde_json::from_str::<serde_json::Value>(text).ok()?;
        candidate = parsed
            .get("message")
            .cloned()
            .unwrap_or_else(|| parsed.clone());
    }
    None
}

pub fn envelope_is_unfamiliar(line: &str) -> bool {
    line.strip_prefix("data:")
        .map(str::trim)
        .filter(|payload| payload.starts_with('{'))
        .is_some_and(|payload| payload.contains("\"statusCode\"") && !payload.contains("\"body\""))
}
