use std::collections::HashMap;

use crate::wasm::QoderWasm;

pub(crate) const OPENAPI_URL: &str = "https://openapi.qoder.com.cn";

struct QoderSignature {
    uid: String,
    encrypt_user_info: String,
    key: String,
}

impl QoderSignature {
    fn to_materials(&self) -> HashMap<String, String> {
        let mut headers = HashMap::new();
        headers.insert(crate::X_TAIJI_QODER_UID.to_string(), self.uid.clone());
        headers.insert(
            crate::X_TAIJI_QODER_USER_INFO.to_string(),
            self.encrypt_user_info.clone(),
        );
        headers.insert(crate::X_TAIJI_QODER_KEY.to_string(), self.key.clone());
        headers
    }
}

fn derive_auth_fields(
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

fn build_signature(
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

async fn pat_login(personal_token: &str) -> anyhow::Result<HashMap<String, String>> {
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
    Ok(materials)
}

static MATERIALS_CACHE: std::sync::OnceLock<
    std::sync::Mutex<HashMap<String, HashMap<String, String>>>,
> = std::sync::OnceLock::new();

fn materials_cache() -> &'static std::sync::Mutex<HashMap<String, HashMap<String, String>>> {
    MATERIALS_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

pub(crate) fn materials_for_pat(personal_token: &str) -> Option<HashMap<String, String>> {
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
    let materials = run_login_blocking(token.to_string()).ok()?;
    if materials.is_empty() {
        return None;
    }
    let mut cache = materials_cache()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    cache.insert(token.to_string(), materials.clone());
    Some(materials)
}

fn run_login_blocking(token: String) -> Result<HashMap<String, String>, anyhow::Error> {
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
