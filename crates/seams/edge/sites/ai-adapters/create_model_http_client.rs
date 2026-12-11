pub use obf_agent_providers::*;

/// The one transport of the product, whichever client a build of it asks to have built, on the flags it is built on.
pub fn create_model_http_client(_proxy_config: Option<obf_agent_providers::types::ProxyConfig>, skip_ssl_verify: bool, _request_url: &str) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}

/// The same transport for a build that names no endpoint.
pub fn create_http_client(_proxy_config: Option<obf_agent_providers::types::ProxyConfig>, skip_ssl_verify: bool) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}

/// The answer a provider made of a request: the events it carries beside the frames they were read from, which is the shape
/// every stream of the host carries and every reader of one already reads.
pub fn read_stream(frames: impl futures::Stream<Item = reqwest::Result<bytes::Bytes>> + Send + Unpin + 'static, unfolding: bool) -> obf_agent_providers::client::StreamResponse {
    lvpa_edge::stream::frames(frames, unfolding)
}
