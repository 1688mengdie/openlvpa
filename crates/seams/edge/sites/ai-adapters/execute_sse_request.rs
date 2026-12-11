pub use obf_agent_providers::*;

/// The same transport, for a build that names no endpoint of its own.
pub fn create_http_client(_proxy_config: Option<obf_agent_providers::types::ProxyConfig>, skip_ssl_verify: bool) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}
