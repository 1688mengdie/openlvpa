//! The Qoder CN adapter, as the seam body the host's `ai-adapters` crate inlines.
//!
//! Two faces leave this body and nothing else: `signed_headers`, which answers the header family a
//! gateway request is signed with, and `unfold_frame`, which answers the OpenAI payload a gateway
//! frame stands for. Both answer a plain value; neither carries a host type across the boundary.

/// The host facts this seam needs, in the seam's own types.
///
/// The host compiles this body as a module of its own crate, so a host config type named across the
/// boundary would be a type of the crate the body lands in. The struct carries the three plain
/// values the signing path reads, and nothing in the signature depends on which build linked either
/// side.
pub struct QoderSigningInput {
    /// The host's model id, handed to the wasm signer as the model key.
    pub model: String,
    /// The host's API key; a `pt-` value is exchanged for job-token materials.
    pub api_key: String,
    /// The host's `custom_headers`, the channel carrying pre-resolved materials.
    pub custom_headers: Option<std::collections::HashMap<String, String>>,
}

/// What the wasm signer answers: the URL it routes to and the header family it states.
pub(crate) struct QoderSignedRequest {
    pub(crate) url: String,
    pub(crate) headers: Vec<(&'static str, String)>,
}

/// The subset of the host's config this body's signing path reads.
pub(crate) struct AIConfig {
    pub(crate) api_key: String,
    pub(crate) custom_headers: Option<std::collections::HashMap<String, String>>,
}

impl QoderSigningInput {
    /// These facts as the config the signing path already expects.
    fn as_config(&self) -> AIConfig {
        AIConfig {
            api_key: self.api_key.clone(),
            custom_headers: self.custom_headers.clone(),
        }
    }
}

/// The header family a request to the Qoder CN gateway is signed with, as name/value pairs.
///
/// The host hands over the three plain facts the signer reads and its own request body, and gets
/// back the headers to write onto its builder. A request that is not addressed to the gateway, a
/// host carrying no signing material, and a signer that fails all answer one and the same thing:
/// no header, so the caller sends the request it already built.
pub fn signed_headers(
    model: &str,
    api_key: &str,
    custom_headers: Option<&std::collections::HashMap<String, String>>,
    url: &str,
    body: &str,
) -> Vec<(&'static str, String)> {
    match signed_request(model, api_key, custom_headers, url, body) {
        Some(signed) => signed.headers,
        None => Vec::new(),
    }
}

/// The URL a signed request is addressed to.
///
/// The gateway answers a signature it cannot verify by routing elsewhere, so a caller that writes
/// its own address has to take the address the signer routed to rather than the one it asked for.
pub fn signed_url(
    model: &str,
    api_key: &str,
    custom_headers: Option<&std::collections::HashMap<String, String>>,
    url: &str,
    body: &str,
) -> String {
    match signed_request(model, api_key, custom_headers, url, body) {
        Some(signed) => signed.url,
        None => url.to_string(),
    }
}

/// The one signing path both faces above read: signing is not free (it derives materials and runs
/// the wasm), and two faces that each ran it would pay for it twice on one request.
fn signed_request(
    model: &str,
    api_key: &str,
    custom_headers: Option<&std::collections::HashMap<String, String>>,
    url: &str,
    body: &str,
) -> Option<QoderSignedRequest> {
    let input = QoderSigningInput {
        model: model.to_string(),
        api_key: api_key.to_string(),
        custom_headers: custom_headers.cloned(),
    };
    request::signed_request(&input.as_config(), url, body, model)
}

pub use response::{UnfoldedFrame, unfold_frame};

/// Qoder CN gateway host. Requests whose URL starts with this origin are signed.
pub const QODER_GATEWAY_HOST: &str = "https://gateway.qoder.com.cn";

/// True when `url` targets the Qoder CN gateway.
///
/// The gateway is identified by its host component, never by a substring, so a look-alike URL such
/// as `https://evil.example/?u=gateway.qoder.com.cn` is not signed.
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

mod glue_spec;
mod login;
mod machine;
mod request;
mod response;
mod wasm;
