mod login;
mod machine;
mod request;
mod response;
mod wasm;

#[derive(Debug, Clone, Default)]
pub struct QoderSigningInput {
    pub model: String,
    pub api_key: String,
    pub custom_headers: Option<std::collections::HashMap<String, String>>,
    pub request: QoderUnsignedRequest,
}

#[derive(Debug, Clone, Default)]
pub struct QoderUnsignedRequest {
    pub url: String,
    pub body: String,
}

#[derive(Debug, Clone)]
pub struct QoderOutgoing {
    pub url: String,
    pub body: String,
    pub headers: Vec<(String, String)>,
}

impl QoderSigningInput {
    fn as_config(&self) -> AIConfig {
        AIConfig {
            api_key: self.api_key.clone(),
            model: self.model.clone(),
            custom_headers: self.custom_headers.clone(),
        }
    }
}

struct AIConfig {
    api_key: String,
    model: String,
    custom_headers: Option<std::collections::HashMap<String, String>>,
}

pub use response::{UnfoldedFrame, UnfoldedPayload, is_qoder_envelope, unfold_frame, unfolded_frame};

pub fn qoder_signed_outgoing(input: &QoderSigningInput, signed_body: Option<&str>) -> QoderOutgoing {
    let QoderUnsignedRequest { url, body } = &input.request;
    let config = input.as_config();
    let Some((signed_url, encrypted_body)) = qoder_body_override(&config, url, body) else {
        return QoderOutgoing {
            url: url.clone(),
            body: body.clone(),
            headers: Vec::new(),
        };
    };
    let headers = qoder_header_pairs(input, url, body, signed_body.or(Some(&encrypted_body)))
        .into_iter()
        .collect();
    QoderOutgoing {
        url: signed_url,
        body: encrypted_body,
        headers,
    }
}

const QODER_GATEWAY_HOST: &str = "https://gateway.qoder.com.cn";

const X_TAIJI_QODER_UID: &str = "x-taiji-qoder-uid";
const X_TAIJI_QODER_USER_INFO: &str = "x-taiji-qoder-user-info";
const X_TAIJI_QODER_KEY: &str = "x-taiji-qoder-key";

fn is_qoder_url(url: &str) -> bool {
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
    input: &QoderSigningInput,
    url: &str,
    body: &str,
    signed_body: Option<&str>,
) -> Vec<(String, String)> {
    qoder_header_map(&input.as_config(), url, body, signed_body)
        .into_iter()
        .filter_map(|(name, value)| {
            let name = name?;
            let value = value.to_str().ok()?;
            Some((name.as_str().to_string(), value.to_string()))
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