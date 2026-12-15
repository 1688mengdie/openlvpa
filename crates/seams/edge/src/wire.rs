use std::collections::HashMap;

use futures::StreamExt;
use lvpa_qoder_adapter::QoderSigningInput;
use obf_agent_providers::client::StreamResponse;
use reqwest::RequestBuilder;

pub fn envelope(
    custom_headers: &Option<HashMap<String, String>>,
    api_key: &str,
    model: &str,
    url: &str,
    body: &str,
    request: RequestBuilder,
) -> RequestBuilder {
    let request = if lvpa_codebuddy_adapter::is_codebuddy_url(url) {
        let turn_request_id = lvpa_codebuddy_adapter::codebuddy_turn_request_id(body);
        lvpa_codebuddy_adapter::codebuddy_request_headers_from(
            custom_headers.as_ref(),
            api_key,
            url,
            Some(turn_request_id.as_str()),
            body,
        )
        .into_iter()
        .fold(request, |held, (name, value)| held.header(name, value))
    } else {
        request
    };
    let (request, body) = if lvpa_qoder_adapter::is_qoder_url(url) {
        let input = QoderSigningInput {
            model: model.to_string(),
            api_key: api_key.to_string(),
            custom_headers: custom_headers.clone(),
        };
        match lvpa_qoder_adapter::qoder_body_override_input(&input, url, body) {
            Some((signed_url, encrypted)) => {
                let request = lvpa_qoder_adapter::qoder_header_pairs(
                    &input,
                    url,
                    body,
                    Some(encrypted.as_str()),
                )
                .into_iter()
                .fold(request.url(signed_url), |held, (name, value)| {
                    held.header(name, value)
                });
                (request, encrypted)
            }
            None => (request, body.to_string()),
        }
    } else {
        (request, body.to_string())
    };
    request
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(reqwest::header::CONTENT_LENGTH, body.len().to_string())
        .body(body)
}

pub use lvpa_qoder_adapter::UnfoldedFrame as Frame;

pub fn unfold(line: &str) -> Option<Frame> {
    let payload = line.strip_prefix("data:")?.trim();
    if !payload.starts_with('{') {
        return None;
    }
    let envelope: serde_json::Value = serde_json::from_str(payload).ok()?;
    let status = envelope
        .get("statusCodeValue")
        .and_then(|value| value.as_u64());
    if status.is_some_and(|code| !(200..300).contains(&code)) {
        return Some(Frame::Data(payload.to_string()));
    }
    let body = envelope.get("body").and_then(|value| value.as_str())?;
    match body.trim() {
        "[DONE]" => Some(Frame::Done),
        "" => Some(Frame::Skip),
        data => Some(Frame::Data(data.to_string())),
    }
}

pub fn drops_degenerate_finish_reason(finish_reason: Option<&str>) -> bool {
    finish_reason.is_some_and(|reason| reason.trim().is_empty())
}

pub fn after_frames(response: StreamResponse) -> StreamResponse {
    let StreamResponse {
        stream,
        raw_sse_rx,
        trace_handle,
    } = response;
    StreamResponse {
        stream: Box::pin(stream.map(|item| {
            item.map(|mut chunk| {
                if drops_degenerate_finish_reason(chunk.finish_reason.as_deref()) {
                    chunk.finish_reason = None;
                    chunk.tool_call_completion = None;
                }
                chunk
            })
        })),
        raw_sse_rx,
        trace_handle,
    }
}

pub fn worker_policy(mut policy: serde_json::Value, app_dir: &std::path::Path) -> serde_json::Value {
    let root = serde_json::Value::String(app_dir.to_string_lossy().into_owned());
    if let Some(fs) = policy.get_mut("fs").and_then(serde_json::Value::as_object_mut) {
        for key in ["read", "write"] {
            if let Some(scopes) = fs.get_mut(key).and_then(serde_json::Value::as_array_mut) {
                let mut held = vec![root.clone()];
                held.append(scopes);
                *scopes = held;
            }
        }
    }
    policy
}
