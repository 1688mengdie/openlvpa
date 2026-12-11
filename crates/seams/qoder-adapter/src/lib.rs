//! User-side Qoder adapter seam (OUTSIDE the upstream git tree).
//!
//! Purpose: sign Qoder CN gateway inference requests (COSY signature) and unfold
//! the gateway's per-chunk envelope, using the embedded Qoder CLI wasm. The seam
//! holds no credential store, and performs no network IO during signing — the
//! host supplies already-resolved signing materials and does the transport.
//!
//! The inference path never returns `Result`: every failure collapses to the
//! unsigned path, so a caller reads the outcome off one value.
//!
//! The credential lifecycle (`pat_login`/`refresh_credential`) deliberately does
//! NOT live here: it performs live HTTPS IO and owns a persisted secret, which is
//! the host's responsibility. `login` exists only to derive signing materials
//! from a wasm call and to render the host's endpoint profile.

mod affinity;
mod glue_spec;
mod login;
mod machine;
mod request;
mod response;
mod wasm;

/// The host facts the signing path reads, in the seam's own types.
///
/// The host compiles this crate as a separate workspace member, so it resolves
/// its own instances of the crates below. Anything named across the boundary in
/// a host config type would therefore be rejected at the call site as a
/// different type of the same name, and `reqwest::RequestBuilder` additionally
/// carries its own generic parameters, which cannot be forwarded through a seam
/// at all.
///
/// This struct is the replacement: the host copies the facts it owns into plain
/// values, so nothing in the signature depends on which build either side
/// happened to link.
#[derive(Debug, Clone, Default)]
pub struct QoderSigningInput {
    /// `AIConfig::model`, passed through to the wasm signer as the model key.
    pub model: String,
    /// `AIConfig::api_key`; a `pt-` value is exchanged for job-token materials.
    pub api_key: String,
    /// `AIConfig::custom_headers`, the channel carrying pre-resolved materials.
    pub custom_headers: Option<std::collections::HashMap<String, String>>,
    /// The request as the host would have sent it unsigned.
    pub request: QoderUnsignedRequest,
}

/// One outgoing request as the host built it, before anything of the gateway's
/// protocol is applied to it.
#[derive(Debug, Clone, Default)]
pub struct QoderUnsignedRequest {
    /// `AIConfig::request_url`, the address the request is addressed to.
    pub url: String,
    /// The serialized body.
    pub body: String,
}

/// The request the host sends in place of the one it built: the address, the
/// body and the extra headers the gateway's protocol states.
///
/// Whatever the seam leaves unchanged is the host's own value, so a caller reads
/// the outcome off this value instead of restating the rules.
#[derive(Debug, Clone)]
pub struct QoderOutgoing {
    pub url: String,
    pub body: String,
    pub headers: Vec<(String, String)>,
}

impl QoderSigningInput {
    /// Borrow these facts as the config the signing path already expects.
    ///
    /// `signed_request` only reads `custom_headers`, `api_key` and `model`, so a
    /// config carrying exactly those is indistinguishable to it. The local
    /// `AIConfig` below mirrors that minimal read surface rather than the
    /// host's full type, which keeps this crate free of any dependency on the
    /// host tree.
    fn as_config(&self) -> AIConfig {
        AIConfig {
            api_key: self.api_key.clone(),
            model: self.model.clone(),
            custom_headers: self.custom_headers.clone(),
        }
    }
}

/// The subset of the host's config this seam's signing path reads.
///
/// This is deliberately a local type, not the host's: naming the host's
/// `AIConfig` across the boundary would drag the host crate into this seam's
/// dependency graph, so this crate's build would resolve its own instance of
/// that crate and the two builds would disagree on a type of the same name.
/// Only the fields the signing path consults are carried.
struct AIConfig {
    /// The user's credential; a `pt-` value is exchanged for job-token materials.
    api_key: String,
    /// The model key handed to the wasm signer.
    model: String,
    /// The channel carrying pre-resolved signing materials.
    custom_headers: Option<std::collections::HashMap<String, String>>,
}

pub use response::{UnfoldedFrame, UnfoldedPayload, is_qoder_envelope, unfold_frame, unfolded_frame};

/// The request the host sends for a gateway inference call, carrying the COSY
/// signing of a Qoder CN request.
///
/// A request not addressed to the gateway leaves every field of the host's
/// request as the host built it, so the one call serves both paths.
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

/// Qoder CN gateway origin, used as the signing endpoint and as the model base.
const QODER_GATEWAY_HOST: &str = "https://gateway.qoder.com.cn";

/// Reserved `custom_headers` key carrying the Qoder `uid`. The host writes this
/// when it resolves a credential; the signature path reads it back.
const X_TAIJI_QODER_UID: &str = "x-taiji-qoder-uid";
/// Reserved `custom_headers` key carrying the wasm `encrypt_user_info`.
const X_TAIJI_QODER_USER_INFO: &str = "x-taiji-qoder-user-info";
/// Reserved `custom_headers` key carrying the wasm signing `key`.
const X_TAIJI_QODER_KEY: &str = "x-taiji-qoder-key";

/// True when `url` targets the Qoder CN gateway.
///
/// Mirrors the CodeBuddy seam's authority-level match: the gateway is identified
/// by its host component, never by a substring, so a look-alike URL such as
/// `https://evil.example/?u=gateway.qoder.com.cn` is not signed.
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

/// The COSY header family for a signed request, as name/value pairs.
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
    // The host hands in a bare request builder for Qoder, so the header map
    // starts empty and is filled exclusively from the wasm signature family.
    // `RequestBuilder::header` appends, so seeding from the host's default
    // policy would duplicate names such as `accept`, which the gateway answers
    // by routing to a fallback node that fails.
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
    // The gateway's SSE endpoint must be asked for an event stream explicitly;
    // the signature family carries it already, but a signer change that dropped
    // it would otherwise turn the response into a silent non-SSE 200.
    if !has_accept && let Ok(value) = reqwest::header::HeaderValue::from_str("text/event-stream") {
        headers.insert(reqwest::header::ACCEPT, value);
    }
    headers
}

/// The signing core: the signed URL plus the encrypted body when the request
/// targets the Qoder gateway, or `None` so the caller keeps its own URL and JSON
/// body unchanged.
///
/// Qoder CN signs its requests with an embedded wasm and ships an encrypted
/// body, so the seam returns the signed URL plus that payload in one value (or
/// `None`, leaving both URL and body untouched for every other provider).
///
/// Crate-private: the boundary type `AIConfig` is local to this crate.
fn qoder_body_override(
    config: &AIConfig,
    url: &str,
    body: &str,
) -> Option<(String, String)> {
    let signed = request::signed_request(config, url, body, &config.model)?;
    let encrypted = String::from_utf8(signed.body).ok()?;
    Some((signed.url, encrypted))
}

/// Signed request produced by the crate's own signing path
/// ([`request::signed_request`]).
///
/// Crate-private: the value is consumed inside this crate's own signing path,
/// never handed across the seam boundary.
pub(crate) struct QoderSignedRequest {
    pub(crate) url: String,
    pub(crate) headers: Vec<(&'static str, String)>,
    pub(crate) body: Vec<u8>,
}

pub fn qoder_stream_envelope(data: &str) -> Option<UnfoldedFrame> {
    is_qoder_envelope(data).then(|| unfold_frame(data))?
}