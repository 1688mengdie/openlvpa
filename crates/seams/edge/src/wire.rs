use std::collections::HashMap;

use lvpa_qoder_adapter::QoderSigningInput;
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap, HeaderValue};
use reqwest::{Client, Request, RequestBuilder, Url};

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
        .filter_map(|(name, value)| {
            value.to_str().ok().map(|value| (name.as_str().to_string(), value.to_string()))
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
    client: Client,
    held: Request,
    url: String,
    headers: HeaderMap,
}

fn asked(request: &RequestBuilder) -> Option<Asked> {
    let (client, built) = request.try_clone()?.build_split();
    let held = built.ok()?;
    let url = held.url().to_string();
    let headers = held.headers().clone();
    Some(Asked {
        client,
        held,
        url,
        headers,
    })
}

pub fn envelope(body: &str, request: RequestBuilder) -> RequestBuilder {
    let Some(parsed) = asked(&request) else {
        return request.body(body.to_owned());
    };
    let Asked {
        client,
        held,
        url,
        headers,
    } = parsed;
    if lvpa_codebuddy_adapter::is_codebuddy_url(&url) {
        let turn_request_id = lvpa_codebuddy_adapter::codebuddy_turn_request_id(body);
        let pairs = lvpa_codebuddy_adapter::codebuddy_request_headers_from(
            carried(&headers).as_ref(),
            &credential(&headers),
            &url,
            Some(&turn_request_id),
            body,
        );
        return pairs
            .into_iter()
            .fold(
                RequestBuilder::from_parts(client, held).header(CONTENT_TYPE, JSON_CONTENT_TYPE),
                |builder, (name, value)| {
                    if headers.contains_key(name) {
                        builder
                    } else {
                        builder.header(name, value)
                    }
                },
            )
            .body(body.to_owned());
    }
    if lvpa_qoder_adapter::is_qoder_url(&url) {
        let input = QoderSigningInput {
            model: model_of(body),
            api_key: credential(&headers),
            custom_headers: carried(&headers),
        };
        if let Some((signed_url, encrypted)) =
            lvpa_qoder_adapter::qoder_body_override_input(&input, &url, body)
        {
            let pairs =
                lvpa_qoder_adapter::qoder_header_pairs(&input, &url, body, Some(encrypted.as_str()));
            let mut held = held;
            for (name, _) in &pairs {
                held.headers_mut().remove(name.as_str());
            }
            if let Ok(signed) = Url::parse(&signed_url) {
                *held.url_mut() = signed;
            }
            let has_content_type = pairs.iter().any(|(name, _)| name.eq_ignore_ascii_case(CONTENT_TYPE.as_str()));
            let mut builder = RequestBuilder::from_parts(client, held);
            if !has_content_type {
                builder = builder.header(CONTENT_TYPE, HeaderValue::from_static(JSON_CONTENT_TYPE));
            }
            return pairs
                .into_iter()
                .fold(builder, |builder, (name, value)| builder.header(name, value))
                .body(encrypted);
        }
    }
    let mut held = held;
    if !headers.contains_key(CONTENT_TYPE) {
        held.headers_mut().insert(CONTENT_TYPE, HeaderValue::from_static(JSON_CONTENT_TYPE));
    }
    RequestBuilder::from_parts(client, held).body(body.to_owned())
}
