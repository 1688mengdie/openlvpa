use std::collections::HashMap;

mod login;
mod machine;
mod request;
mod response;
mod wasm;

#[derive(Debug, Clone, Default)]
pub struct QoderSigningInput {
    pub model: String,
    pub api_key: String,
    pub custom_headers: Option<HashMap<String, String>>,
}

impl QoderSigningInput {
    fn as_config(&self) -> AIConfig {
        AIConfig {
            api_key: self.api_key.clone(),
            custom_headers: self.custom_headers.clone(),
        }
    }
}

pub struct AIConfig {
    api_key: String,
    custom_headers: Option<HashMap<String, String>>,
}

pub use response::{UnfoldedFrame, unfold_frame};

pub(crate) const QODER_GATEWAY_HOST: &str = "https://gateway.qoder.com.cn";
pub(crate) const X_TAIJI_QODER_UID: &str = "x-taiji-qoder-uid";
pub(crate) const X_TAIJI_QODER_USER_INFO: &str = "x-taiji-qoder-user-info";
pub(crate) const X_TAIJI_QODER_KEY: &str = "x-taiji-qoder-key";

pub fn is_qoder_url(url: &str) -> bool {
    let Some(rest) = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
    else {
        return false;
    };
    let authority = rest
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .rsplit('@')
        .next()
        .unwrap_or("");
    let host = authority.split(':').next().unwrap_or("");
    host == QODER_GATEWAY_HOST.trim_start_matches("https://")
}

pub fn qoder_signed_request(
    input: &QoderSigningInput,
    url: &str,
    body: &str,
) -> Option<(String, Vec<(String, String)>, String)> {
    let signed = request::signed_request(&input.as_config(), url, body, &input.model)?;
    let mut headers = reqwest::header::HeaderMap::new();
    if let Ok(value) = reqwest::header::HeaderValue::from_str("application/octet-stream") {
        headers.insert(reqwest::header::CONTENT_TYPE, value);
    }
    let mut has_accept = false;
    for (name, value) in &signed.headers {
        let Ok(name) = reqwest::header::HeaderName::from_bytes(name.as_bytes()) else {
            continue;
        };
        if name == reqwest::header::ACCEPT {
            has_accept = true;
        }
        let Ok(value) = reqwest::header::HeaderValue::from_str(value) else {
            continue;
        };
        headers.insert(name, value);
    }
    if !has_accept
        && let Ok(value) = reqwest::header::HeaderValue::from_str("text/event-stream")
    {
        headers.insert(reqwest::header::ACCEPT, value);
    }
    let pairs = headers
        .into_iter()
        .filter_map(|(name, value)| {
            let name = name?;
            let value = value.to_str().ok()?;
            Some((name.as_str().to_string(), value.to_string()))
        })
        .collect();
    let encrypted = String::from_utf8(signed.body).ok()?;
    Some((signed.url, pairs, encrypted))
}

pub(crate) struct QoderSignedRequest {
    pub(crate) url: String,
    pub(crate) headers: Vec<(&'static str, String)>,
    pub(crate) body: Vec<u8>,
}
