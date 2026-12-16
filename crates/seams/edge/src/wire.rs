use std::collections::HashMap;

use lvpa_qoder_adapter::QoderSigningInput;
use reqwest::RequestBuilder;
use reqwest::header::CONTENT_TYPE;

const JSON_CONTENT_TYPE: &str = "application/json";

pub fn envelope(
    custom_headers: &Option<HashMap<String, String>>,
    api_key: &str,
    model: &str,
    url: &str,
    body: &str,
    request: RequestBuilder,
) -> RequestBuilder {
    if lvpa_codebuddy_adapter::is_codebuddy_url(url) {
        let pairs = lvpa_codebuddy_adapter::codebuddy_request_headers_from(
            custom_headers.as_ref(),
            api_key,
            url,
            None,
            body,
        );
        return pairs
            .into_iter()
            .fold(request.header(CONTENT_TYPE, JSON_CONTENT_TYPE), |held, (name, value)| {
                held.header(name, value)
            })
            .body(body.to_owned());
    }
    if lvpa_qoder_adapter::is_qoder_url(url) {
        let input = QoderSigningInput {
            model: model.to_string(),
            api_key: api_key.to_string(),
            custom_headers: custom_headers.clone(),
        };
        if let Some((signed_url, encrypted)) =
            lvpa_qoder_adapter::qoder_body_override_input(&input, url, body)
        {
            let mut held = request.url(signed_url).header(CONTENT_TYPE, JSON_CONTENT_TYPE);
            for (name, value) in
                lvpa_qoder_adapter::qoder_header_pairs(&input, url, body, Some(encrypted.as_str()))
            {
                if name.eq_ignore_ascii_case(CONTENT_TYPE) {
                    continue;
                }
                held = held.header(name, value);
            }
            return held.body(encrypted);
        }
    }
    request.body(body.to_owned())
}
