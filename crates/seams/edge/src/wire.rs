use std::collections::HashMap;

use futures::StreamExt;
use lvpa_qoder_adapter::QoderSigningInput;
use obf_agent_providers::client::StreamResponse;
use reqwest::RequestBuilder;

pub fn answers_for(url: &str) -> bool {
    lvpa_codebuddy_adapter::is_codebuddy_url(url) || lvpa_qoder_adapter::is_qoder_url(url)
}

pub fn envelope(
    custom_headers: &Option<HashMap<String, String>>,
    api_key: &str,
    model: &str,
    url: &str,
    body: &str,
    request: RequestBuilder,
) -> RequestBuilder {
    let request = if answers_for(url) {
        request.header(reqwest::header::CONTENT_LENGTH, body.len().to_string())
    } else {
        request
    };
    if lvpa_codebuddy_adapter::is_codebuddy_url(url) {
        let turn_request_id = lvpa_codebuddy_adapter::codebuddy_turn_request_id(body);
        return lvpa_codebuddy_adapter::codebuddy_request_headers_from(
            custom_headers.as_ref(),
            api_key,
            url,
            Some(turn_request_id.as_str()),
            body,
        )
        .into_iter()
        .fold(request, |held, (name, value)| held.header(name, value));
    }
    if !lvpa_qoder_adapter::is_qoder_url(url) {
        return request;
    }
    let input = QoderSigningInput {
        model: model.to_string(),
        api_key: api_key.to_string(),
        custom_headers: custom_headers.clone(),
    };
    let Some((signed_url, encrypted)) =
        lvpa_qoder_adapter::qoder_body_override_input(&input, url, body)
    else {
        return request;
    };
    lvpa_qoder_adapter::qoder_header_pairs(&input, url, body, Some(encrypted.as_str()))
        .into_iter()
        .fold(request.url(signed_url).body(encrypted), |held, (name, value)| {
            held.header(name, value)
        })
}

pub use lvpa_qoder_adapter::UnfoldedFrame as Frame;

pub fn unfold(line: &str) -> Option<Frame> {
    lvpa_qoder_adapter::unfold_frame(line)
}

pub fn drops_degenerate_finish_reason(finish_reason: Option<&str>) -> bool {
    lvpa_codebuddy_adapter::drops_degenerate_finish_reason(finish_reason)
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
