use std::collections::HashMap;

use crate::AIConfig;
use crate::QoderSignedRequest;
use crate::machine::qoder_machine_id;
use crate::wasm::QoderWasm;

pub(crate) const MODEL_BASE_URL: &str = "https://gateway.qoder.com.cn";

#[allow(dead_code)]
pub(crate) const MODEL_REQUEST_URL: &str = "https://gateway.qoder.com.cn/model/v1/chat/completions";

#[allow(dead_code)]
pub(crate) const CLIENT_ID: &str = "e883ade2-e6e3-4d6d-adf7-f92ceff5fdcb";

pub(crate) const X_TAIJI_QODER_UID: &str = "x-taiji-qoder-uid";

pub(crate) const X_TAIJI_QODER_USER_INFO: &str = "x-taiji-qoder-user-info";

pub(crate) const X_TAIJI_QODER_KEY: &str = "x-taiji-qoder-key";

pub const QODER_COSY_VERSION: &str = "1.1.23";

pub fn gateway_model_key(display_name: &str) -> &str {
    display_name.trim()
}

fn signature_materials(config: &AIConfig) -> Option<(&str, &str, &str)> {
    let headers = config.custom_headers.as_ref()?;
    let uid = headers.get(X_TAIJI_QODER_UID)?.as_str();
    let user_info = headers.get(X_TAIJI_QODER_USER_INFO)?.as_str();
    let key = headers.get(X_TAIJI_QODER_KEY)?.as_str();
    if uid.is_empty() || user_info.is_empty() || key.is_empty() {
        return None;
    }
    Some((uid, user_info, key))
}

fn resolve_materials(config: &AIConfig) -> Option<HashMap<String, String>> {
    if let Some((uid, user_info, key)) = signature_materials(config) {
        return Some(HashMap::from([
            (X_TAIJI_QODER_UID.to_string(), uid.to_string()),
            (X_TAIJI_QODER_USER_INFO.to_string(), user_info.to_string()),
            (X_TAIJI_QODER_KEY.to_string(), key.to_string()),
        ]));
    }
    let token = config.api_key.trim();
    if token.is_empty() || !token.starts_with("pt-") {
        return None;
    }
    crate::login::materials_for_pat(token)
}

pub(crate) fn signed_request(
    config: &AIConfig,
    url: &str,
    body: &str,
    model_key: &str,
) -> Option<QoderSignedRequest> {
    if !crate::is_qoder_url(url) {
        return None;
    }
    let materials = resolve_materials(config)?;
    let uid = materials.get(X_TAIJI_QODER_UID)?;
    let encrypt_user_info = materials.get(X_TAIJI_QODER_USER_INFO)?;
    let key = materials.get(X_TAIJI_QODER_KEY)?;
    let user_info = serde_json::json!({
        "uid": uid,
        "encrypt_user_info": encrypt_user_info,
        "key": key,
    })
    .to_string();

    let mut runtime = QoderWasm::instantiate()?;
    let machine_id = qoder_machine_id();
    let ctx = runtime.context_new(
        &machine_id,
        QODER_COSY_VERSION,
        &user_info,
        r#"{"client_type":5}"#,
    )?;
    
    let gateway_key = gateway_model_key(model_key);
    let prepared = runtime.prepare_infer_request(
        ctx,
        MODEL_BASE_URL,
        body,
        Some(gateway_key),
        Some("system"),
    )?;
    let headers = prepared.headers()?;
    let body = prepared.body.unwrap_or_else(|| body.as_bytes().to_vec());
    Some(QoderSignedRequest {
        url: prepared.url,
        headers,
        body,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_names_are_signed_verbatim() {
        assert_eq!(gateway_model_key("Qwen3.8-Flash"), "Qwen3.8-Flash");
        assert_eq!(gateway_model_key("Qwen3.8-Max"), "Qwen3.8-Max");
        
        assert_eq!(gateway_model_key(" Qwen3.8-Flash "), "Qwen3.8-Flash");
    }

    #[test]
    fn catalog_aliases_and_free_form_values_pass_through_unchanged() {
        assert_eq!(gateway_model_key("auto"), "auto");
        assert_eq!(gateway_model_key("some-future-model"), "some-future-model");
        assert_eq!(gateway_model_key(""), "");
    }
}
