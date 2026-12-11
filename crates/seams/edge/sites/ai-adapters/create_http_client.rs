pub use obf_agent_providers::*;

/// The one transport of the product, whichever client a build of it asks to have built.
pub fn create_http_client(_proxy_config: Option<obf_agent_providers::types::ProxyConfig>, skip_ssl_verify: bool) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}
