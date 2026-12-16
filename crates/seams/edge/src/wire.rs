use std::collections::HashMap;

use lvpa_qoder_adapter::QoderSigningInput;
use reqwest::RequestBuilder;

pub fn envelope(
    custom_headers: &Option<HashMap<String, String>>,
    api_key: &str,
    model: &str,
    url: &str,
    body: &str,
    request: RequestBuilder,
) -> RequestBuilder {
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
    request.body(body)
}
