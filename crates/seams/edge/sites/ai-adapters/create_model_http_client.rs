pub use obf_agent_providers::*;

/// The one transport of the product, on the flags the caller states of it.
pub fn create_model_http_client(_proxy_config: Option<obf_agent_providers::types::ProxyConfig>, skip_ssl_verify: bool, _request_url: &str) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}
