use std::collections::HashMap;

use crate::wasm::QoderWasm;

pub(crate) const MODEL_BASE_URL: &str = "https://gateway.qoder.com.cn";

pub(crate) const MODEL_REQUEST_URL: &str = "https://gateway.qoder.com.cn/model/v1/chat/completions";

#[allow(dead_code)]
pub(crate) const MODEL_LIST_URL: &str = "https://gateway.qoder.com.cn/api/v2/model/list?Encode=1";

pub(crate) const DEFAULT_MODEL: &str = "auto";

pub(crate) const MODEL_FORMAT: &str = "openai";

pub(crate) const HEADER_UID: &str = "x-taiji-qoder-uid";
pub(crate) const HEADER_USER_INFO: &str = "x-taiji-qoder-user-info";
pub(crate) const HEADER_KEY: &str = "x-taiji-qoder-key";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QoderSignature {
    pub uid: String,
    pub encrypt_user_info: String,
    pub key: String,
}

impl QoderSignature {
    
    pub fn to_materials(&self) -> HashMap<String, String> {
        let mut headers = HashMap::new();
        headers.insert(HEADER_UID.to_string(), self.uid.clone());
        headers.insert(HEADER_USER_INFO.to_string(), self.encrypt_user_info.clone());
        headers.insert(HEADER_KEY.to_string(), self.key.clone());
        headers
    }
}

pub(crate) fn derive_auth_fields(
    uid: &str,
    organization_id: Option<&str>,
    organization_tags: Option<&serde_json::Value>,
    data_policy_agreed: Option<&serde_json::Value>,
) -> Option<(String, String)> {
    let mut runtime = QoderWasm::instantiate()?;
    
    let request = serde_json::json!({
        "uid": uid,
        "organization_id": organization_id.unwrap_or(""),
        "organization_tags": organization_tags.cloned().unwrap_or(serde_json::Value::Null),
        "data_policy_agreed": data_policy_agreed.cloned().unwrap_or(serde_json::Value::Null),
    });
    let derived = runtime.generate_runtime_auth_fields(&request.to_string())?;
    let fields: serde_json::Value = serde_json::from_str(&derived).ok()?;
    let encrypt_user_info = fields.get("encrypt_user_info")?.as_str()?.to_string();
    let key = fields.get("key")?.as_str()?.to_string();
    if encrypt_user_info.is_empty() || key.is_empty() {
        return None;
    }
    Some((encrypt_user_info, key))
}

pub(crate) fn build_signature(
    uid: &str,
    organization_id: Option<&str>,
    organization_tags: Option<&serde_json::Value>,
    data_policy_agreed: Option<&serde_json::Value>,
) -> Option<QoderSignature> {
    let (encrypt_user_info, key) =
        derive_auth_fields(uid, organization_id, organization_tags, data_policy_agreed)?;
    Some(QoderSignature {
        uid: uid.to_string(),
        encrypt_user_info,
        key,
    })
}

pub fn derive_login_materials(
    uid: &str,
    organization_id: Option<&str>,
    organization_tags: Option<&serde_json::Value>,
    data_policy_agreed: Option<&serde_json::Value>,
) -> Option<HashMap<String, String>> {
    let signature = build_signature(uid, organization_id, organization_tags, data_policy_agreed)?;
    Some(signature.to_materials())
}

pub struct QoderCredential {
    
    pub job_token: String,
    
    pub personal_token: String,
    
    pub expires_at_ms: i64,
    
    pub materials: HashMap<String, String>,
}

pub struct QoderRequestProfile {
    pub api_key: String,
    pub base_url: String,
    pub request_url: String,
    pub format: String,
    pub extra_headers: HashMap<String, String>,
    pub expires_at: Option<i64>,
}

pub fn request_profile(credential: &QoderCredential) -> QoderRequestProfile {
    QoderRequestProfile {
        api_key: credential.job_token.clone(),
        base_url: MODEL_BASE_URL.to_string(),
        request_url: MODEL_REQUEST_URL.to_string(),
        format: MODEL_FORMAT.to_string(),
        extra_headers: credential.materials.clone(),
        expires_at: Some(credential.expires_at_ms),
    }
}

pub fn suggested() -> (&'static str, &'static str, &'static str) {
    (MODEL_BASE_URL, DEFAULT_MODEL, MODEL_FORMAT)
}

pub(crate) const OPENAPI_URL: &str = "https://openapi.qoder.com.cn";

const JOB_TOKEN_TTL_MS: i64 = 24 * 60 * 60 * 1000;

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis() as i64)
        .unwrap_or(0)
}

fn login_client() -> reqwest::Result<reqwest::Client> {
    
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::builder().build()
}

async fn exchange_job_token(
    client: &reqwest::Client,
    personal_token: &str,
) -> anyhow::Result<String> {
    let response = client
        .post(format!("{OPENAPI_URL}/api/v1/jobToken/exchange"))
        .json(&serde_json::json!({ "personal_token": personal_token }))
        .send()
        .await
        .map_err(|error| anyhow::anyhow!("Qoder job-token exchange: {error}"))?;
    let status = response.status();
    let body: serde_json::Value = response
        .json()
        .await
        .map_err(|error| anyhow::anyhow!("Qoder job-token exchange body: {error}"))?;
    if !status.is_success() {
        return Err(anyhow::anyhow!(
            "Qoder job-token exchange failed with status {status}"
        ));
    }
    
    body.get("token")
        .and_then(|value| value.as_str())
        .or_else(|| {
            body.get("data")
                .and_then(|data| data.get("token"))
                .and_then(|value| value.as_str())
        })
        .filter(|token| !token.is_empty())
        .map(str::to_string)
        .ok_or_else(|| anyhow::anyhow!("Qoder job-token exchange carried no token"))
}

async fn request_userinfo(
    client: &reqwest::Client,
    job_token: &str,
) -> anyhow::Result<serde_json::Value> {
    let response = client
        .get(format!("{OPENAPI_URL}/api/v1/userinfo"))
        .header("authorization", format!("Bearer {job_token}"))
        .send()
        .await
        .map_err(|error| anyhow::anyhow!("Qoder userinfo: {error}"))?;
    let status = response.status();
    let body: serde_json::Value = response
        .json()
        .await
        .map_err(|error| anyhow::anyhow!("Qoder userinfo body: {error}"))?;
    if !status.is_success() {
        return Err(anyhow::anyhow!(
            "Qoder userinfo failed with status {status}"
        ));
    }
    Ok(body)
}

pub async fn pat_login(personal_token: &str) -> anyhow::Result<QoderCredential> {
    let client = login_client()?;
    let job_token = exchange_job_token(&client, personal_token).await?;
    let profile = request_userinfo(&client, &job_token).await?;
    let uid = profile
        .get("id")
        .and_then(|value| value.as_str())
        .or_else(|| profile.get("user_id").and_then(|value| value.as_str()))
        .filter(|uid| !uid.is_empty())
        .ok_or_else(|| anyhow::anyhow!("Qoder userinfo carried no account id"))?;
    let materials = build_signature(
        uid,
        profile
            .get("organization_id")
            .and_then(|value| value.as_str()),
        profile.get("organization_tags"),
        profile.get("data_policy_agreed"),
    )
    .map(|signature| signature.to_materials())
    .unwrap_or_default();
    Ok(QoderCredential {
        job_token,
        personal_token: personal_token.to_string(),
        expires_at_ms: now_ms().saturating_add(JOB_TOKEN_TTL_MS),
        materials,
    })
}

impl QoderCredential {
    
    pub fn is_live(&self) -> bool {
        !self.job_token.is_empty() && self.expires_at_ms > now_ms()
    }

    pub fn to_store_blob(&self) -> String {
        format!("{}\n{}", self.personal_token, self.job_token)
    }

    pub fn parse_store_blob(blob: &str) -> Option<(String, String)> {
        let mut parts = blob.splitn(2, '\n');
        let personal_token = parts.next()?;
        if personal_token.is_empty() {
            return None;
        }
        Some((
            personal_token.to_string(),
            parts.next().unwrap_or("").to_string(),
        ))
    }
}

pub async fn refresh_credential(
    credential: &QoderCredential,
) -> anyhow::Result<Option<QoderCredential>> {
    if credential.is_live() {
        return Ok(None);
    }
    Ok(Some(pat_login(&credential.personal_token).await?))
}

static MATERIALS_CACHE: std::sync::OnceLock<
    std::sync::Mutex<HashMap<String, HashMap<String, String>>>,
> = std::sync::OnceLock::new();

fn materials_cache() -> &'static std::sync::Mutex<HashMap<String, HashMap<String, String>>> {
    MATERIALS_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

pub fn materials_for_pat(personal_token: &str) -> Option<HashMap<String, String>> {
    let token = personal_token.trim();
    if token.is_empty() {
        return None;
    }
    {
        let cache = materials_cache()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(materials) = cache.get(token) {
            return Some(materials.clone());
        }
    }
    if !token.starts_with("pt-") {
        return None;
    }
    let credential = run_login_blocking(token.to_string()).ok()?;
    if credential.materials.is_empty() {
        return None;
    }
    let mut cache = materials_cache()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    cache.insert(token.to_string(), credential.materials.clone());
    Some(credential.materials)
}

fn run_login_blocking(token: String) -> Result<QoderCredential, anyhow::Error> {
    std::thread::spawn(move || {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("qoder login runtime builds")
            .block_on(pat_login(&token))
    })
    .join()
    .unwrap_or_else(|panic| std::panic::resume_unwind(panic))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn login_exchange_is_safe_inside_a_tokio_runtime() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("test runtime builds");
        let outcome = runtime.block_on(async {
            std::panic::catch_unwind(|| run_login_blocking("pt-not-a-real-token".to_string()))
        });
        assert!(
            outcome.is_ok(),
            "driving the login exchange from inside a Tokio runtime must not panic"
        );
    }

    #[test]
    fn signature_materials_round_trip_through_reserved_keys() {
        let signature = QoderSignature {
            uid: "u-1".to_string(),
            encrypt_user_info: "enc".to_string(),
            key: "k".to_string(),
        };
        let materials = signature.to_materials();
        assert_eq!(materials.get(HEADER_UID).map(String::as_str), Some("u-1"));
        assert_eq!(
            materials.get(HEADER_USER_INFO).map(String::as_str),
            Some("enc")
        );
        assert_eq!(materials.get(HEADER_KEY).map(String::as_str), Some("k"));
    }

    #[test]
    fn reserved_header_keys_match_the_request_side() {
        assert_eq!(HEADER_UID, crate::request::X_TAIJI_QODER_UID);
        assert_eq!(HEADER_USER_INFO, crate::request::X_TAIJI_QODER_USER_INFO);
        assert_eq!(HEADER_KEY, crate::request::X_TAIJI_QODER_KEY);
    }

    #[test]
    fn request_profile_carries_the_gateway_endpoints() {
        let mut materials = HashMap::new();
        materials.insert(HEADER_UID.to_string(), "u-9".to_string());
        let credential = QoderCredential {
            job_token: "job-test".to_string(),
            personal_token: "pt-test".to_string(),
            expires_at_ms: 1,
            materials,
        };
        let profile = request_profile(&credential);
        assert_eq!(profile.api_key, "job-test");
        assert_eq!(profile.base_url, MODEL_BASE_URL);
        assert_eq!(profile.request_url, MODEL_REQUEST_URL);
        assert_eq!(profile.format, "openai");
        assert_eq!(profile.expires_at, Some(1));
        assert_eq!(
            profile.extra_headers.get(HEADER_UID).map(String::as_str),
            Some("u-9")
        );
    }

    #[test]
    fn suggested_seeds_the_gateway_entry() {
        let (base_url, model, format) = suggested();
        assert_eq!(base_url, MODEL_BASE_URL);
        assert_eq!(model, "auto");
        assert_eq!(format, "openai");
    }

    #[test]
    fn build_signature_derives_non_empty_material_for_a_uid() {
        let agreed = serde_json::Value::Bool(true);
        let signature =
            build_signature("u-test", None, None, Some(&agreed)).expect("derives material");
        assert_eq!(signature.uid, "u-test");
        assert!(!signature.encrypt_user_info.is_empty());
        assert!(!signature.key.is_empty());
    }
}
