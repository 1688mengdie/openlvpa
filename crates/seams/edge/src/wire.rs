use std::collections::HashMap;

use lvpa_qoder_adapter::QoderSigningInput;
use reqwest::RequestBuilder;
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap};

const JSON_CONTENT_TYPE: &str = "application/json";
const CODEBUDDY_API_KEY: &str = "x-api-key";

fn credential(headers: &HeaderMap) -> String {
    let raw = headers
        .get(AUTHORIZATION)
        .or_else(|| headers.get(CODEBUDDY_API_KEY))
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .trim();
    raw.strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))
        .unwrap_or(raw)
        .to_string()
}

fn carried(headers: &HeaderMap) -> Option<HashMap<String, String>> {
    let held = headers
        .iter()
        .filter(|(name, _)| {
            let name = name.as_str();
            !name.eq_ignore_ascii_case(AUTHORIZATION.as_str()) && !name.eq_ignore_ascii_case(CODEBUDDY_API_KEY)
        })
        .filter_map(|(name, value)| {
            value
                .to_str()
                .ok()
                .map(|value| (name.as_str().to_string(), value.to_string()))
        })
        .collect::<HashMap<String, String>>();
    (!held.is_empty()).then_some(held)
}

fn model_of(body: &str) -> String {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|held| held.get("model").and_then(serde_json::Value::as_str).map(str::to_string))
        .unwrap_or_default()
}

struct Asked {
    base: RequestBuilder,
    url: String,
    headers: HeaderMap,
}

fn asked(request: &RequestBuilder) -> Option<Asked> {
    let held = request.try_clone()?.build().ok()?;
    let url = held.url().to_string();
    let headers = held.headers().clone();
    Some(Asked {
        base: RequestBuilder::new(held),
        url,
        headers,
    })
}

pub fn envelope(body: &str, request: RequestBuilder) -> RequestBuilder {
    let Some(held) = asked(&request) else {
        return request.body(body.to_owned());
    };
    if lvpa_codebuddy_adapter::is_codebuddy_url(&held.url) {
        let pairs = lvpa_codebuddy_adapter::codebuddy_request_headers_from(
            carried(&held.headers).as_ref(),
            &credential(&held.headers),
            &held.url,
            None,
            body,
        );
        return pairs
            .into_iter()
            .fold(
                held.base.header(CONTENT_TYPE, JSON_CONTENT_TYPE),
                |builder, (name, value)| builder.header(name, value),
            )
            .body(body.to_owned());
    }
    if lvpa_qoder_adapter::is_qoder_url(&held.url) {
        let input = QoderSigningInput {
            model: model_of(body),
            api_key: credential(&held.headers),
            custom_headers: carried(&held.headers),
        };
        if let Some((signed_url, encrypted)) =
            lvpa_qoder_adapter::qoder_body_override_input(&input, &held.url, body)
        {
            let mut builder = held
                .base
                .url(signed_url)
                .header(CONTENT_TYPE, JSON_CONTENT_TYPE);
            for (name, value) in lvpa_qoder_adapter::qoder_header_pairs(
                &input,
                &held.url,
                body,
                Some(encrypted.as_str()),
            ) {
                if name.eq_ignore_ascii_case(CONTENT_TYPE.as_str()) {
                    continue;
                }
                builder = builder.header(name, value);
            }
            return builder.body(encrypted);
        }
    }
    held.base
        .header(CONTENT_TYPE, JSON_CONTENT_TYPE)
        .body(body.to_owned())
}
