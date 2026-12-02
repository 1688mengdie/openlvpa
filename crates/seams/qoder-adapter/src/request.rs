//! COSY request signing: the signature family a gateway request is answered with.
//!
//! The signing materials (`uid`, `encrypt_user_info`, `key`) normally arrive
//! through `AIConfig::custom_headers` under three reserved keys owned by this
//! module. When the config instead carries the user's personal access token in
//! the ordinary API-key field, the materials are derived once through
//! `login::materials_for_pat` and cached, so the user supplies a single key
//! exactly as they would for any other provider.

use std::collections::HashMap;

use super::login;
use super::machine::qoder_machine_id;
use super::wasm::QoderWasm;
use super::{is_qoder_url, AIConfig, QoderSignedRequest};

/// Gateway host used as the wasm signing endpoint (Qoder CN production).
pub(crate) const MODEL_BASE_URL: &str = "https://gateway.qoder.com.cn";

/// Reserved `custom_headers` key carrying the Qoder `uid`.
pub(crate) const X_TAIJI_QODER_UID: &str = "x-taiji-qoder-uid";
/// Reserved `custom_headers` key carrying the wasm `encrypt_user_info`.
pub(crate) const X_TAIJI_QODER_USER_INFO: &str = "x-taiji-qoder-user-info";
/// Reserved `custom_headers` key carrying the wasm signing `key`.
pub(crate) const X_TAIJI_QODER_KEY: &str = "x-taiji-qoder-key";

/// The wasm context version string the CLI pins.
pub(crate) const QODER_COSY_VERSION: &str = "1.1.23";

/// Returns the value to sign for `model`, which is the host's own model id.
///
/// The gateway's inference endpoint routes on the display name the model picker carries. Its
/// catalog also publishes an internal alias for the same entry, and the two are not interchangeable
/// at this endpoint: the alias is answered with a failure and the display name returns a normal
/// `choices` stream. The value is trimmed, and an empty result is returned unchanged.
fn gateway_model_key(display_name: &str) -> &str {
    display_name.trim()
}

/// Reads the three signing materials from the config. This is the single place the material channel
/// is touched: swapping the channel changes only this function.
pub(crate) fn signature_materials(config: &AIConfig) -> Option<(&str, &str, &str)> {
    let headers = config.custom_headers.as_ref()?;
    let uid = headers.get(X_TAIJI_QODER_UID)?.as_str();
    let user_info = headers.get(X_TAIJI_QODER_USER_INFO)?.as_str();
    let key = headers.get(X_TAIJI_QODER_KEY)?.as_str();
    if uid.is_empty() || user_info.is_empty() || key.is_empty() {
        return None;
    }
    Some((uid, user_info, key))
}

/// Resolves the signing materials for `config`, deriving them from the user's personal access token
/// when the config does not already carry them.
///
/// A non-PAT key is left alone, so a caller that pre-populated `custom_headers` — or pasted an
/// already-exchanged token — keeps its previous behaviour.
pub(crate) fn resolve_materials(config: &AIConfig) -> Option<HashMap<String, String>> {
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
    login::materials_for_pat(token)
}

/// Signs an inference request body, mirroring the CLI's
/// `prepareInferRequest(endpoint, body, model_key, source)` chain.
///
/// Returns `None` when the URL is not a Qoder gateway URL, the signing materials cannot be resolved,
/// or the wasm fails — the caller then proceeds with the unsigned path.
pub(crate) fn signed_request(
    config: &AIConfig,
    url: &str,
    body: &str,
    model_key: &str,
) -> Option<QoderSignedRequest> {    if !is_qoder_url(url) {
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
    // The wasm `prepareInferRequest(endpoint, path_or_body, body, headers)` maps the model id to
    // the third argument: it travels verbatim, because the endpoint routes on the name the picker
    // carries and not on the catalog alias.
    let gateway_key = gateway_model_key(model_key);
    let prepared = runtime.prepare_infer_request(
        ctx,
        MODEL_BASE_URL,
        body,
        Some(gateway_key),
        Some("system"),
    )?;
    let headers = prepared.headers()?;
    Some(QoderSignedRequest {
        url: prepared.url,
        headers,
    })
}
