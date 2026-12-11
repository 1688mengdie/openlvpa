mod login;
mod machine;
mod request;
mod response;
mod wasm;

use crate::wasm::intern_header_name;

/// The client facts the gateway route reads, and the request it is handed before any header or body the transport fixed.
#[derive(Debug, Clone, Default)]
pub struct Signing<'a> {
    pub model: &'a str,
    pub api_key: &'a str,
    pub custom_headers: Option<&'a std::collections::HashMap<String, String>>,
    pub request: UnsignedRequest<'a>,
}

#[derive(Debug, Clone, Default)]
pub struct UnsignedRequest<'a> {
    pub url: &'a str,
    pub body: &'a str,
}

/// The request as it goes on the wire, under the body and the headers the transport states of its own.
#[derive(Debug, Clone)]
pub struct Signed {
    pub url: String,
    pub body: String,
    pub headers: Vec<(&'static str, String)>,
}

impl Signing<'_> {
    fn as_config(&self) -> AIConfig {
        AIConfig {
            api_key: self.api_key.to_string(),
            model: self.model.to_string(),
            custom_headers: self.custom_headers.cloned(),
        }
    }
}

struct AIConfig {
    api_key: String,
    model: String,
    custom_headers: Option<std::collections::HashMap<String, String>>,
}

pub use response::{UnfoldedFrame, UnfoldedPayload, is_qoder_envelope, unfold_frame, unfolded_frame};

pub fn signed_outgoing(input: &Signing<'_>, signed_body: Option<&str>) -> Signed {
    let UnsignedRequest { url, body } = &input.request;
    let config = input.as_config();
    let Some((signed_url, encrypted_body)) = qoder_body_override(&config, url, body) else {
        return Signed {
            url: url.to_string(),
            body: body.to_string(),
            headers: Vec::new(),
        };
    };
    let headers = qoder_header_pairs(input, url, body, signed_body.or(Some(&encrypted_body)));
    Signed {
        url: signed_url,
        body: encrypted_body,
        headers,
    }
}

const QODER_GATEWAY_HOST: &str = "https://gateway.qoder.com.cn";

pub(crate) const X_TAIJI_QODER_UID: &str = "x-taiji-qoder-uid";
pub(crate) const X_TAIJI_QODER_USER_INFO: &str = "x-taiji-qoder-user-info";
pub(crate) const X_TAIJI_QODER_KEY: &str = "x-taiji-qoder-key";

/// Whether a request is addressed to the gateway this crate signs for: the one host whose requests carry a signed body.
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
    host == "gateway.qoder.com.cn"
}

fn qoder_header_pairs(
    input: &Signing<'_>,
    url: &str,
    body: &str,
    signed_body: Option<&str>,
) -> Vec<(&'static str, String)> {
    qoder_header_map(&input.as_config(), url, body, signed_body)
        .into_iter()
        .filter_map(|(name, value)| {
            let name = name?;
            let value = value.to_str().ok()?;
            Some((intern_header_name(name.as_str()), value.to_string()))
        })
        .collect()
}

fn qoder_header_map(
    config: &AIConfig,
    url: &str,
    body: &str,
    signed_body: Option<&str>,
) -> reqwest::header::HeaderMap {
    if signed_body.is_none() {
        return reqwest::header::HeaderMap::new();
    }
    let Some(signed) = request::signed_request(config, url, body, &config.model) else {
        return reqwest::header::HeaderMap::new();
    };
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
    if !has_accept && let Ok(value) = reqwest::header::HeaderValue::from_str("text/event-stream") {
        headers.insert(reqwest::header::ACCEPT, value);
    }
    headers
}

fn qoder_body_override(
    config: &AIConfig,
    url: &str,
    body: &str,
) -> Option<(String, String)> {
    let signed = request::signed_request(config, url, body, &config.model)?;
    let encrypted = String::from_utf8(signed.body).ok()?;
    Some((signed.url, encrypted))
}

pub(crate) struct QoderSignedRequest {
    pub(crate) url: String,
    pub(crate) headers: Vec<(&'static str, String)>,
    pub(crate) body: Vec<u8>,
}

pub fn qoder_stream_envelope(data: &str) -> Option<UnfoldedFrame> {
    is_qoder_envelope(data).then(|| unfold_frame(data))?
}
