use std::collections::HashMap;

use lvpa_qoder_adapter::QoderSigningInput;
use reqwest::RequestBuilder;

/// Whether `url` is one of the two providers this build answers for.
pub fn answers_for(url: &str) -> bool {
    lvpa_codebuddy_adapter::is_codebuddy_url(url) || lvpa_qoder_adapter::is_qoder_url(url)
}

/// The builder a request to one of the two providers is sent as: the CLI's own header set for CodeBuddy, and for Qoder the
/// signed address, the signature's headers and the sealed body the wasm produced. Every other provider's builder is handed
/// back exactly as the host built it.
pub fn envelope(
    custom_headers: &Option<HashMap<String, String>>,
    api_key: &str,
    model: &str,
    url: &str,
    body: &str,
    request: RequestBuilder,
) -> RequestBuilder {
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

/// One Qoder envelope frame unfolded as the host's reader holds it: the payload a plain frame carries, the terminal sentinel, or a
/// frame the host drops.
pub use lvpa_qoder_adapter::UnfoldedFrame as Frame;

/// One frame of a sealed answer unfolded into the payload an ordinary OpenAI frame carries; `None` for a line the sealing format
/// does not claim, which the host reads as it arrived.
pub fn unfold(line: &str) -> Option<Frame> {
    lvpa_qoder_adapter::unfold_frame(line)
}

pub fn drops_degenerate_finish_reason(finish_reason: Option<&str>) -> bool {
    lvpa_codebuddy_adapter::drops_degenerate_finish_reason(finish_reason)
}

pub fn settle_stream(
    mut response: obf_agent_providers::StreamResponse,
) -> obf_agent_providers::StreamResponse {
    response.stream = Box::pin(response.stream.map(|item| {
        item.map(|mut chunk| {
            if drops_degenerate_finish_reason(chunk.finish_reason.as_deref()) {
                chunk.finish_reason = None;
                chunk.tool_call_completion = None;
            }
            chunk
        })
    }));
    response
}
