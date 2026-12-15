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
    let payload = line.strip_prefix("data:")?.trim();
    if !is_qoder_envelope(line) {
        return None;
    }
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
    Some(UnfoldedFrame::Data(format!("data:{body}")))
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

#[cfg(test)]
mod tests {
    use super::*;

    const FRAME_P: &str = r#"data:{"headers":{"Content-Type":["application/json"]},"body":"{\"choices\":[{\"delta\":{\"content\":\"P\",\"role\":\"assistant\"},\"index\":0}],\"model\":\"auto\",\"object\":\"chat.completion.chunk\"}","statusCodeValue":200,"statusCode":"OK"}"#;

    #[test]
    fn unfolds_a_content_frame_into_a_plain_openai_frame() {
        let unfolded = unfold_frame(FRAME_P).expect("frame is a qoder envelope");
        match unfolded {
            UnfoldedFrame::Data(payload) => {
                assert!(payload.starts_with("data:{"));
                assert!(payload.contains("\"choices\""));
                assert!(payload.contains("\"content\":\"P\""));
                
                assert!(!payload.contains("statusCode"));
            }
            other => panic!("expected Data, got {other:?}"),
        }
    }

    #[test]
    fn folds_the_terminal_sentinel_into_done() {
        let frame = r#"data:{"headers":{"Content-Type":["application/json"]},"body":"[DONE]","statusCodeValue":200,"statusCode":"OK"}"#;
        assert_eq!(unfold_frame(frame), Some(UnfoldedFrame::Done));
    }

    #[test]
    fn skips_empty_bookkeeping_frames() {
        let frame = r#"data:{"headers":{},"body":"","statusCodeValue":200,"statusCode":"OK"}"#;
        assert_eq!(unfold_frame(frame), Some(UnfoldedFrame::Skip));
    }

    #[test]
    fn leaves_plain_openai_frames_alone() {
        let plain = r#"data:{"choices":[{"delta":{"content":"hi"}}]}"#;
        assert_eq!(unfold_frame(plain), None);
        assert!(!is_qoder_envelope(plain));
        
        assert_eq!(unfold_frame("event:finish"), None);
        assert_eq!(unfold_frame(""), None);
    }

    #[test]
    fn surfaces_a_non_2xx_envelope_for_the_error_path() {
        let frame = r#"data:{"body":"quota exceeded","statusCodeValue":429,"statusCode":"Too Many Requests"}"#;
        match unfold_frame(frame) {
            Some(UnfoldedFrame::Data(payload)) => assert!(payload.contains("quota exceeded")),
            other => panic!("expected Data, got {other:?}"),
        }
    }

    #[test]
    fn flags_an_envelope_shape_change() {
        
        let shifted = r#"data:{"statusCode":"OK","statusCodeValue":200,"payload":"{}"}"#;
        assert!(envelope_is_unfamiliar(shifted));
        assert!(!envelope_is_unfamiliar(FRAME_P));
    }

    const QUEUE_REJECTION: &str = r#"data:{"body":"{\"code\":\"403\",\"message\":\"{\\\"code\\\":\\\"10605\\\",\\\"message\\\":\\\"{\\\\\\\"isQueued\\\\\\\":false,\\\\\\\"modelKey\\\\\\\":\\\\\\\"degrade\\\\\\\",\\\\\\\"queueCount\\\\\\\":0,\\\\\\\"queueType\\\\\\\":\\\\\\\"p3\\\\\\\",\\\\\\\"retryAfterSeconds\\\\\\\":5,\\\\\\\"serviceAvailable\\\\\\\":true,\\\\\\\"waitTime\\\\\\\":0}\\\"}\"}","statusCodeValue":403,"statusCode":"FORBIDDEN"}"#;

    #[test]
    fn extracts_the_queue_retry_hint_from_a_throttling_envelope() {
        let hint = queue_retry_hint(QUEUE_REJECTION).expect("queue rejection yields a hint");
        assert_eq!(hint.retry_after_seconds, 5);
        assert_eq!(hint.model_key.as_deref(), Some("degrade"));
    }

    #[test]
    fn a_successful_frame_carries_no_queue_hint() {
        assert_eq!(queue_retry_hint(FRAME_P), None);
        let done = r#"data:{"headers":{},"body":"[DONE]","statusCodeValue":200,"statusCode":"OK"}"#;
        assert_eq!(queue_retry_hint(done), None);
    }

    #[test]
    fn a_non_queue_error_carries_no_queue_hint() {
        
        let quota =
            r#"data:{"body":"quota exceeded","statusCodeValue":403,"statusCode":"FORBIDDEN"}"#;
        assert_eq!(queue_retry_hint(quota), None);
        
        assert_eq!(queue_retry_hint(r#"data:{"choices":[]}"#), None);
        assert_eq!(queue_retry_hint(""), None);
    }
}
