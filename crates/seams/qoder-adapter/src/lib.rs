mod catalog;
pub mod glue_spec;
mod login;
pub mod machine;
mod request;
mod response;
pub mod wasm;

#[derive(Debug, Clone, Default)]
pub struct QoderSigningInput {
    pub model: String,
    pub api_key: String,
    pub custom_headers: Option<std::collections::HashMap<String, String>>,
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

pub struct AIConfig {
    api_key: String,
    model: String,
    custom_headers: Option<std::collections::HashMap<String, String>>,
}

pub use login::{
    QoderCredential, QoderRequestProfile, QoderSignature, MODEL_BASE_URL,
    derive_login_materials, materials_for_pat, pat_login, refresh_credential, request_profile,
    suggested,
};
pub use request::{QODER_COSY_VERSION, gateway_model_key};
pub use response::{
    QueueRetryHint, UnfoldedFrame, envelope_is_unfamiliar, is_qoder_envelope, queue_retry_hint,
    unfold_frame,
};

pub fn qoder_machine_id() -> String {
    machine::qoder_machine_id()
}

pub const QODER_GATEWAY_HOST: &str = "https://gateway.qoder.com.cn";

pub const X_TAIJI_QODER_UID: &str = "x-taiji-qoder-uid";

pub const X_TAIJI_QODER_USER_INFO: &str = "x-taiji-qoder-user-info";

pub const X_TAIJI_QODER_KEY: &str = "x-taiji-qoder-key";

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
    host == QODER_GATEWAY_HOST
        .strip_prefix("https://")
        .unwrap_or(QODER_GATEWAY_HOST)
}

pub fn qoder_header_pairs(
    input: &QoderSigningInput,
    url: &str,
    body: &str,
    signed_body: Option<&str>,
) -> Vec<(String, String)> {
    let Some(signed_body) = signed_body else {
        return Vec::new();
    };
    let config = input.as_config();
    let Some(signed) = request::signed_request(&config, url, body, &config.model) else {
        return Vec::new();
    };
    let accept = signed
        .headers
        .iter()
        .any(|(name, _)| name.eq_ignore_ascii_case("accept"));
    let content_type = signed
        .headers
        .iter()
        .any(|(name, _)| name.eq_ignore_ascii_case("content-type"));
    let mut pairs = Vec::with_capacity(signed.headers.len() + 2);
    if !content_type {
        pairs.push((
            "content-type".to_string(),
            "application/octet-stream".to_string(),
        ));
    }
    pairs.extend(
        signed
            .headers
            .into_iter()
            .map(|(name, value)| (name.to_string(), value)),
    );
    if !accept {
        pairs.push(("accept".to_string(), "text/event-stream".to_string()));
    }
    pairs
}

pub(crate) fn qoder_body_override(
    config: &AIConfig,
    url: &str,
    body: &str,
) -> Option<(String, String)> {
    let signed = request::signed_request(config, url, body, &config.model)?;
    let encrypted = String::from_utf8(signed.body).ok()?;
    Some((signed.url, encrypted))
}

pub fn qoder_body_override_input(
    input: &QoderSigningInput,
    url: &str,
    body: &str,
) -> Option<(String, String)> {
    qoder_body_override(&input.as_config(), url, body)
}

pub fn signed_request(
    input: &QoderSigningInput,
    url: &str,
    body: &str,
) -> Option<QoderSignedRequest> {
    request::signed_request(&input.as_config(), url, body, &input.model)
}

pub fn qoder_model_catalog(raw_body: &str) -> Option<Vec<String>> {
    catalog::model_catalog(raw_body)
}

pub struct QoderSignedRequest {
    pub(crate) url: String,
    pub(crate) headers: Vec<(&'static str, String)>,
    pub(crate) body: Vec<u8>,
}
