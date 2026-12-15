mod catalog;
pub mod glue_spec;
mod login;
mod machine;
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
    QoderCredential, QoderRequestProfile, QoderSignature, derive_login_materials,
    materials_for_pat, pat_login, refresh_credential, request_profile, suggested,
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
    host == "gateway.qoder.com.cn"
}

pub fn qoder_header_pairs(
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

#[cfg(test)]
mod tests {
    use super::*;

    fn config_with_custom_headers(
        headers: Option<std::collections::HashMap<String, String>>,
    ) -> AIConfig {
        AIConfig {
            api_key: String::new(),
            model: "auto".to_string(),
            custom_headers: headers,
        }
    }

    fn config_with_signature_materials() -> AIConfig {
        let mut headers = std::collections::HashMap::new();
        headers.insert(X_TAIJI_QODER_UID.to_string(), "test-uid-0001".to_string());
        headers.insert(X_TAIJI_QODER_USER_INFO.to_string(), "enc-test".to_string());
        headers.insert(X_TAIJI_QODER_KEY.to_string(), "key-test".to_string());
        config_with_custom_headers(Some(headers))
    }

    #[test]
    fn is_qoder_url_matches_gateway_authority_only() {
        assert!(is_qoder_url(
            "https://gateway.qoder.com.cn/model/v1/chat/completions"
        ));
        assert!(is_qoder_url("https://gateway.qoder.com.cn"));
        assert!(is_qoder_url("https://gateway.qoder.com.cn:443/x"));
        assert!(!is_qoder_url("https://api.openai.com/v1/chat/completions"));
        assert!(!is_qoder_url("https://gateway.qoder.com"));
        
        assert!(!is_qoder_url(
            "https://evil.example/?u=gateway.qoder.com.cn"
        ));
        assert!(!is_qoder_url("https://gateway.qoder.com.cn.evil.example/x"));
    }

    #[test]
    fn signed_request_is_none_without_signature_materials() {
        let config = config_with_custom_headers(None);
        let url = "https://gateway.qoder.com.cn/model/v1/chat/completions";
        
        assert!(request::signed_request(&config, url, "{}", "auto").is_none());
        
        let config = config_with_signature_materials();
        assert!(request::signed_request(&config, "https://example.com/x", "{}", "auto").is_none());
    }

    #[test]
    fn signed_request_returns_some_for_golden_input() {
        let config = config_with_signature_materials();
        let url = "https://gateway.qoder.com.cn/model/v1/chat/completions";
        let signed = request::signed_request(&config, url, r#"{"model":"auto"}"#, "auto")
            .expect("golden input signs");
        assert!(signed.url.starts_with(QODER_GATEWAY_HOST));
        assert!(
            signed
                .headers
                .iter()
                .any(|(name, _)| name.starts_with("Cosy-")),
            "signed request carries COSY headers: {:?}",
            signed.headers
        );
        assert!(
            !signed.body.is_empty(),
            "encrypted body replaces the plaintext"
        );
    }

    #[test]
    fn model_catalog_parses_plaintext_chat_scene() {
        
        let body = r#"{"chat":[{"key":"auto","display_name":"Auto"},{"key":"qmodel_38max","display_name":"Qwen3.7-Plus"},{"key":"kmodel","display_name":"Kimi-K2.7-Code"}]}"#;
        let models = qoder_model_catalog(body).expect("catalog parses");
        
        assert_eq!(
            models,
            vec![
                "auto".to_string(),
                "Qwen3.7-Plus".to_string(),
                "Kimi-K2.7-Code".to_string()
            ]
        );
        
        assert!(qoder_model_catalog(r#"{"unexpected":[]}"#).is_none());
    }

    #[test]
    fn machine_id_path_uses_cli_auth_location() {
        let path = machine::machine_id_path().expect("home dir resolvable");
        let rendered = path.to_string_lossy().replace('\\', "/");
        assert!(
            rendered.ends_with(".qoder-cn/.auth/machine_id"),
            "machine id path uses the CLI auth location: {rendered}"
        );
    }

    #[test]
    fn machine_id_is_stable_and_non_empty() {
        let first = qoder_machine_id();
        assert!(!first.is_empty());
        let second = qoder_machine_id();
        assert_eq!(first, second, "machine id persists across reads");
    }
}
