pub use obf_agent_providers::*;

/// The one transport of the product, on the flags a build of it states of it.
pub(crate) fn create_transport_client(proxy_config: Option<obf_agent_providers::types::ProxyConfig>, skip_ssl_verify: bool) -> reqwest::Client {
    create_http_client(proxy_config, skip_ssl_verify)
}
