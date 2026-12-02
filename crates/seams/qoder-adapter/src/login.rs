//! Qoder signing-material derivation (the seam's material face).
//!
//! The PAT -> job-token exchange and the userinfo lookup are live HTTPS calls that produce a
//! credential the host persists, and the host owns both. What stays here is the one part only the
//! seam can do: driving the embedded wasm to turn a resolved `uid` into the
//! `{encrypt_user_info, key}` pair the COSY signature needs, and exchanging a personal access token
//! for the job token that pair is derived from.

use std::collections::HashMap;

use super::wasm::QoderWasm;

/// Reserved channel keys the request path reads the materials from.
pub(crate) const HEADER_UID: &str = "x-taiji-qoder-uid";
pub(crate) const HEADER_USER_INFO: &str = "x-taiji-qoder-user-info";
pub(crate) const HEADER_KEY: &str = "x-taiji-qoder-key";

/// The three signing materials the signature path consumes.
struct QoderSignature {
    uid: String,
    encrypt_user_info: String,
    key: String,
}

impl QoderSignature {
    /// Renders the triple as the reserved `custom_headers` map the host stores on
    /// the credential and writes onto `AIConfig::custom_headers`.
    fn to_materials(&self) -> HashMap<String, String> {
        let mut headers = HashMap::new();
        headers.insert(HEADER_UID.to_string(), self.uid.clone());
        headers.insert(HEADER_USER_INFO.to_string(), self.encrypt_user_info.clone());
        headers.insert(HEADER_KEY.to_string(), self.key.clone());
        headers
    }
}

/// Derives the `{encrypt_user_info, key}` pair from a resolved `uid` and the
/// account attributes the profile carries.
///
/// Returns `None` when the wasm runtime is unavailable or the call fails, so the
/// host can fall back to an unsigned request.
fn derive_auth_fields(
    uid: &str,
    organization_id: Option<&str>,
    organization_tags: Option<&serde_json::Value>,
    data_policy_agreed: Option<&serde_json::Value>,
) -> Option<(String, String)> {
    let mut runtime = QoderWasm::instantiate()?;
    // The wasm reads these three fields verbatim; `null` and `false` are not
    // interchangeable inputs to it. Passing a synthesised `false` for an account
    // whose profile simply omits `data_policy_agreed` derives a different
    // `encrypt_user_info`/`key` pair than the client does, so the omitted field
    // must stay `null`.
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

/// Builds the full signing-material triple for a resolved `uid`.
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

/// The one thing the host stores for this family: the reserved `custom_headers` map the signature
/// path reads the signing materials back from.
struct QoderCredential {
    /// Signing materials as the reserved `custom_headers` map, ready to store.
    materials: HashMap<String, String>,
}

/// Qoder CN OpenAPI origin (PAT -> job-token exchange, userinfo).
pub(crate) const OPENAPI_URL: &str = "https://openapi.qoder.com.cn";

/// Builds the HTTP client used for the login exchange.
///
/// Features are disabled so the client inherits the caller's TLS setup rather
/// than pulling a second backend into the dependency graph.
fn login_client() -> reqwest::Result<reqwest::Client> {
    // The workspace uses provider-neutral rustls; install the ring provider once
    // before the first client is built. Repeated calls keep the first provider.
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::builder().build()
}

/// Exchanges a personal token for a job token.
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
    // The exchange answers the job token under `token`; a nested `data.token`
    // shape is accepted as well so a gateway change does not silently yield an
    // empty credential.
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

/// Reads the account profile behind a job token.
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

/// Completes a login from a personal access token: exchange the PAT for a job
/// token, read the account profile, then derive the wasm signing materials.
async fn pat_login(personal_token: &str) -> anyhow::Result<QoderCredential> {
    let client = login_client()?;
    let job_token = exchange_job_token(&client, personal_token).await?;
    let profile = request_userinfo(&client, &job_token).await?;    let uid = profile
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
    Ok(QoderCredential { materials })
}

/// Process-wide cache of derived signing materials, keyed by personal token.
///
/// The signature path is synchronous (it runs inside the adapter's request
/// builder), so the PAT exchange cannot await there. A successful exchange is
/// therefore cached for the process lifetime: the cost is paid once on the first
/// signed request, and every later request becomes a map lookup.
static MATERIALS_CACHE: std::sync::OnceLock<
    std::sync::Mutex<HashMap<String, HashMap<String, String>>>,
> = std::sync::OnceLock::new();

fn materials_cache() -> &'static std::sync::Mutex<HashMap<String, HashMap<String, String>>> {
    MATERIALS_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

/// Derives (and caches) the signing materials for a personal access token,
/// blocking until the exchange completes.
///
/// Returns `None` when the token is not a PAT-shaped value, the exchange fails,
/// or the wasm cannot derive the materials — the caller then falls back to the
/// unsigned path rather than sending a request the gateway will reject.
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

/// Drives a login exchange to completion on a private runtime owned by a fresh
/// OS thread.
///
/// The caller is typically a Tokio worker driving an async request builder, so
/// constructing a runtime and calling `block_on` on that same thread panics
/// ("Cannot start a runtime from within a runtime"). Handing the exchange to a
/// dedicated thread keeps the two runtimes strictly disjoint.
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
